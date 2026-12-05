-- Sentinel AI MVP. Ejecutar mediante migraciones; no contiene credenciales.
create extension if not exists pgcrypto with schema extensions;

create or replace function public.sentinel_acceso(p_empresa uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.onboarding_es_miembro(p_empresa)
    and not exists (
      select 1 from public.empresa_miembros m join public.empresas e on e.id = m.empresa_id
      where m.user_id::text = auth.uid()::text and m.activo = true
        and lower(trim(e.nombre)) = 'pomalca'
    )
    and exists (select 1 from public.empresas e where e.id = p_empresa and lower(trim(e.nombre)) <> 'pomalca');
$$;
revoke all on function public.sentinel_acceso(uuid) from public, anon;
grant execute on function public.sentinel_acceso(uuid) to authenticated;

create table public.sentinel_dispositivos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id),
  identificador text not null check (length(identificador) between 1 and 80),
  nombre text not null check (length(nombre) between 1 and 120),
  sector text not null, variedad text not null, plantas integer not null check (plantas >= 0),
  fecha_instalacion date not null, simulado boolean not null default false,
  token_hash text, reglas jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (empresa_id, identificador),
  unique (id, empresa_id),
  check ((simulado and token_hash is null) or (not simulado and token_hash is not null)),
  check (jsonb_typeof(reglas) = 'object'
    and (not reglas ? 'temperatura_alta' or jsonb_typeof(reglas->'temperatura_alta') = 'number')
    and (not reglas ? 'temperatura_baja' or jsonb_typeof(reglas->'temperatura_baja') = 'number')
    and (not reglas ? 'humedad_suelo_baja' or jsonb_typeof(reglas->'humedad_suelo_baja') = 'number')
    and (not reglas ? 'humedad_alta' or jsonb_typeof(reglas->'humedad_alta') = 'number'))
);
create table public.sentinel_mediciones (
  id bigint generated always as identity primary key,
  dispositivo_id uuid not null, empresa_id uuid not null,
  fecha timestamptz not null, secuencia text not null check(length(secuencia) between 1 and 100),
  temperatura_aire numeric check(temperatura_aire between -40 and 85),
  humedad_relativa numeric check(humedad_relativa between 0 and 100),
  humedad_suelo numeric check(humedad_suelo between 0 and 100),
  suelo_tipo text check(suelo_tipo in ('relativa', 'volumetrica_calibrada')),
  temperatura_suelo numeric check(temperatura_suelo between -55 and 125),
  foliar_mojado boolean, bateria_v numeric check(bateria_v between 0 and 30),
  created_at timestamptz not null default now(),
  foreign key (dispositivo_id, empresa_id) references public.sentinel_dispositivos(id, empresa_id),
  unique(dispositivo_id,secuencia),
  check (humedad_suelo is null or suelo_tipo is not null)
);
create index on public.sentinel_mediciones(dispositivo_id, fecha desc);
create table public.sentinel_alertas (
  id bigint generated always as identity primary key, empresa_id uuid not null,
  dispositivo_id uuid not null, fecha timestamptz not null default now(),
  estado text not null check(estado in ('vigilancia','inspeccion_recomendada')),
  mensaje text not null, origen text not null default 'reglas',
  foreign key(dispositivo_id,empresa_id) references public.sentinel_dispositivos(id,empresa_id)
);
create table public.sentinel_observaciones (
  id uuid primary key default gen_random_uuid(), empresa_id uuid not null,
  dispositivo_id uuid not null, fecha date not null, sintomas boolean not null,
  observaciones text not null default '', fotos text[] not null default '{}',
  created_at timestamptz not null default now(),
  foreign key(dispositivo_id,empresa_id) references public.sentinel_dispositivos(id,empresa_id)
);

-- Alertas preventivas automáticas en la misma transacción de la medición real.
-- Se registra una alerta por lectura que supera reglas; no es diagnóstico.
create or replace function public.sentinel_alertar_medicion()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare r jsonb; motivos text[] := '{}'; altas integer; nivel text;
begin
  select reglas into r from public.sentinel_dispositivos where id = new.dispositivo_id and empresa_id = new.empresa_id and not simulado;
  if r is null or new.fecha < now() - interval '30 minutes' then return new; end if;
  if new.temperatura_aire >= coalesce((r->>'temperatura_alta')::numeric,35) then
    motivos := array_append(motivos,'Temperatura ambiental sobre el umbral configurado.');
  end if;
  if new.temperatura_aire <= coalesce((r->>'temperatura_baja')::numeric,5) then
    motivos := array_append(motivos,'Temperatura ambiental bajo el umbral configurado.');
  end if;
  if new.humedad_suelo <= coalesce((r->>'humedad_suelo_baja')::numeric,20) then
    motivos := array_append(motivos,'Humedad del suelo bajo el umbral; verificar calibración y riego.');
  end if;
  if new.humedad_relativa >= coalesce((r->>'humedad_alta')::numeric,90) then
    select count(*) into altas from (
      select humedad_relativa, fecha, lag(fecha,1,new.fecha) over (order by fecha desc, id desc) as posterior from (
      select id, humedad_relativa, fecha from public.sentinel_mediciones
      where dispositivo_id = new.dispositivo_id and fecha < new.fecha
        and fecha >= new.fecha - interval '30 minutes'
      order by fecha desc, id desc limit 2
      ) recientes
    ) p where p.humedad_relativa >= coalesce((r->>'humedad_alta')::numeric,90)
      and p.posterior - p.fecha <= interval '15 minutes';
    if altas = 2 then motivos := array_append(motivos,'Humedad relativa elevada en tres lecturas recientes.'); end if;
  end if;
  if cardinality(motivos) > 0 then
    nivel := case when cardinality(motivos) >= 2 then 'inspeccion_recomendada' else 'vigilancia' end;
    insert into public.sentinel_alertas(empresa_id,dispositivo_id,fecha,estado,mensaje,origen)
    values(new.empresa_id,new.dispositivo_id,new.fecha,nivel,array_to_string(motivos,' '),'reglas');
  end if;
  return new;
end $$;
revoke all on function public.sentinel_alertar_medicion() from public, anon, authenticated;
create trigger sentinel_alertar_medicion after insert on public.sentinel_mediciones
for each row execute function public.sentinel_alertar_medicion();
alter table public.sentinel_dispositivos enable row level security;
alter table public.sentinel_mediciones enable row level security;
alter table public.sentinel_alertas enable row level security;
alter table public.sentinel_observaciones enable row level security;
create policy sentinel_dispositivos_select on public.sentinel_dispositivos for select to authenticated using (public.sentinel_acceso(empresa_id));
create policy sentinel_dispositivos_update on public.sentinel_dispositivos for update to authenticated using (public.sentinel_acceso(empresa_id)) with check (public.sentinel_acceso(empresa_id));
create policy sentinel_mediciones_select on public.sentinel_mediciones for select to authenticated using (public.sentinel_acceso(empresa_id));
create policy sentinel_alertas_select on public.sentinel_alertas for select to authenticated using (public.sentinel_acceso(empresa_id));
create policy sentinel_alertas_insert on public.sentinel_alertas for insert to authenticated with check (public.sentinel_acceso(empresa_id));
create policy sentinel_observaciones_select on public.sentinel_observaciones for select to authenticated using (public.sentinel_acceso(empresa_id));
create policy sentinel_observaciones_insert on public.sentinel_observaciones for insert to authenticated with check (public.sentinel_acceso(empresa_id));
revoke all on public.sentinel_dispositivos from public, anon, authenticated;
revoke all on public.sentinel_mediciones, public.sentinel_alertas, public.sentinel_observaciones from public, anon, authenticated;
grant select(id,empresa_id,identificador,nombre,sector,variedad,plantas,fecha_instalacion,simulado,reglas,created_at),
  update(nombre,sector,variedad,plantas,fecha_instalacion,reglas) on public.sentinel_dispositivos to authenticated;
grant select on public.sentinel_mediciones to authenticated;
grant select, insert on public.sentinel_alertas, public.sentinel_observaciones to authenticated;
grant usage, select on sequence public.sentinel_alertas_id_seq to authenticated;
grant select on public.sentinel_dispositivos to service_role;
grant insert on public.sentinel_mediciones to service_role;
grant usage, select on sequence public.sentinel_mediciones_id_seq to service_role;

-- El token se entrega una sola vez, solo al crear la estación.
create or replace function public.sentinel_registrar(p_empresa uuid,p_identificador text,p_nombre text,p_sector text,p_variedad text,p_plantas integer,p_fecha date,p_simulado boolean)
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_token text; v_id uuid;
begin
  if not public.sentinel_acceso(p_empresa) then raise exception 'Acceso denegado'; end if;
  if not p_simulado then v_token := encode(extensions.gen_random_bytes(32),'hex'); end if;
  insert into public.sentinel_dispositivos(empresa_id,identificador,nombre,sector,variedad,plantas,fecha_instalacion,simulado,token_hash)
  values(p_empresa,trim(p_identificador),trim(p_nombre),trim(p_sector),trim(p_variedad),p_plantas,p_fecha,p_simulado,
    case when v_token is null then null else encode(extensions.digest(v_token,'sha256'),'hex') end)
  returning id into v_id;
  return jsonb_build_object('id',v_id,'token',v_token);
end $$;
revoke all on function public.sentinel_registrar(uuid,text,text,text,text,integer,date,boolean) from public, anon;
grant execute on function public.sentinel_registrar(uuid,text,text,text,text,integer,date,boolean) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('sentinel-fotos','sentinel-fotos',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy sentinel_fotos_select on storage.objects for select to authenticated
  using (bucket_id='sentinel-fotos' and public.sentinel_acceso((storage.foldername(name))[1]::uuid));
create policy sentinel_fotos_insert on storage.objects for insert to authenticated
  with check (bucket_id='sentinel-fotos' and public.sentinel_acceso((storage.foldername(name))[1]::uuid));
