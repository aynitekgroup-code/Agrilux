-- Partes de campo: única fuente de horas pagables de maquinaria.
-- Aplicar individualmente tras revisar roles de Pomalca. No crea pagos.
begin;

create table if not exists public.partes_maquinaria (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  fuente text not null check (fuente in ('zonar', 'hunter')),
  equipo_id text not null check (length(trim(equipo_id)) between 1 and 128),
  dia date not null,
  desde timestamptz not null,
  hasta timestamptz not null,
  area text not null check (length(trim(area)) between 1 and 200),
  folio text not null check (length(trim(folio)) between 1 and 100),
  actividad text not null check (length(trim(actividad)) between 1 and 500),
  horas_declaradas_seg integer not null check (horas_declaradas_seg between 1 and 86400),
  horas_aprobadas_seg integer check (horas_aprobadas_seg between 0 and 86400),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobado', 'rechazado')),
  motivo_revision text,
  presentado_por uuid not null,
  presentado_en timestamptz not null default now(),
  revisado_por uuid,
  revisado_en timestamptz,
  constraint partes_maquinaria_turno check (hasta > desde and hasta <= desde + interval '24 hours'),
  constraint partes_maquinaria_revision check (
    (estado = 'pendiente' and revisado_por is null and revisado_en is null and horas_aprobadas_seg is null)
    or (estado = 'rechazado' and revisado_por is not null and revisado_en is not null and horas_aprobadas_seg is null)
    or (estado = 'aprobado' and revisado_por is not null and revisado_en is not null and horas_aprobadas_seg is not null)
  ),
  constraint partes_maquinaria_revisor_distinto check (revisado_por is null or revisado_por <> presentado_por)
);
create unique index if not exists partes_maquinaria_turno_unico
  on public.partes_maquinaria (empresa_id, fuente, equipo_id, desde, hasta)
  where estado <> 'rechazado';
create index if not exists partes_maquinaria_consulta
  on public.partes_maquinaria (empresa_id, dia, fuente, equipo_id);

create table if not exists public.partes_maquinaria_auditoria (
  id bigint generated always as identity primary key,
  parte_id uuid not null references public.partes_maquinaria(id),
  accion text not null check (accion in ('presentado', 'aprobado', 'rechazado')),
  actor_id uuid not null,
  ocurrido_en timestamptz not null default now(),
  detalles jsonb not null default '{}'::jsonb
);
create index if not exists partes_maquinaria_auditoria_parte
  on public.partes_maquinaria_auditoria (parte_id, ocurrido_en);

alter table public.partes_maquinaria enable row level security;
alter table public.partes_maquinaria_auditoria enable row level security;
drop policy if exists partes_maquinaria_lectura on public.partes_maquinaria;
create policy partes_maquinaria_lectura on public.partes_maquinaria for select
  to authenticated using (public.onboarding_es_miembro(empresa_id));
drop policy if exists partes_maquinaria_auditoria_lectura on public.partes_maquinaria_auditoria;
create policy partes_maquinaria_auditoria_lectura on public.partes_maquinaria_auditoria
  for select to authenticated using (
    exists (select 1 from public.partes_maquinaria p
      where p.id = parte_id and public.onboarding_es_miembro(p.empresa_id))
  );
revoke all on public.partes_maquinaria, public.partes_maquinaria_auditoria from public, anon, authenticated;
grant select on public.partes_maquinaria, public.partes_maquinaria_auditoria to authenticated;
grant all on public.partes_maquinaria, public.partes_maquinaria_auditoria to service_role;
grant usage, select on sequence public.partes_maquinaria_auditoria_id_seq to service_role;

create or replace function public.presentar_parte_maquinaria(
  p_empresa_id uuid, p_fuente text, p_equipo_id text, p_dia date,
  p_desde timestamptz, p_hasta timestamptz, p_area text, p_folio text,
  p_actividad text, p_horas_declaradas_seg integer
)
returns uuid language plpgsql security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare v_id uuid;
begin
  if auth.uid() is null or not public.onboarding_es_miembro(p_empresa_id) then
    raise exception 'Sin acceso a la empresa' using errcode = '42501';
  end if;
  if p_fuente is null or p_fuente not in ('zonar', 'hunter') or p_equipo_id is null
    or length(trim(p_equipo_id)) not between 1 and 128
    or p_desde is null or p_hasta is null or p_dia is null
    or p_hasta <= p_desde or p_hasta > p_desde + interval '24 hours'
    or p_hasta > now()
    or (p_desde at time zone 'America/Lima')::date <> p_dia
    or p_dia > (now() at time zone 'America/Lima')::date
    or p_area is null or length(trim(p_area)) not between 1 and 200
    or p_folio is null or length(trim(p_folio)) not between 1 and 100
    or p_actividad is null or length(trim(p_actividad)) not between 1 and 500
    or p_horas_declaradas_seg is null or p_horas_declaradas_seg < 1
    or p_horas_declaradas_seg > least(86400, extract(epoch from (p_hasta - p_desde))) then
    raise exception 'Parte inválido';
  end if;
  -- Serializa presentaciones del mismo equipo para rechazar turnos solapados.
  perform pg_advisory_xact_lock(hashtext(p_empresa_id::text || p_fuente || trim(p_equipo_id)));
  if exists (
    select 1 from public.partes_maquinaria p
    where p.empresa_id = p_empresa_id and p.fuente = p_fuente
      and p.equipo_id = trim(p_equipo_id) and p.estado <> 'rechazado'
      and tstzrange(p.desde, p.hasta, '[)') && tstzrange(p_desde, p_hasta, '[)')
  ) then raise exception 'Existe un parte con turno solapado'; end if;
  insert into public.partes_maquinaria
    (empresa_id, fuente, equipo_id, dia, desde, hasta, area, folio,
     actividad, horas_declaradas_seg, presentado_por)
  values (p_empresa_id, p_fuente, trim(p_equipo_id), p_dia, p_desde, p_hasta,
    trim(p_area), trim(p_folio), trim(p_actividad), p_horas_declaradas_seg, auth.uid())
  returning id into v_id;
  insert into public.partes_maquinaria_auditoria (parte_id, accion, actor_id, detalles)
  values (v_id, 'presentado', auth.uid(), jsonb_build_object('horas_declaradas_seg', p_horas_declaradas_seg));
  return v_id;
end $$;

create or replace function public.revisar_parte_maquinaria(
  p_parte_id uuid, p_aprobar boolean, p_horas_aprobadas_seg integer, p_motivo text
)
returns void language plpgsql security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare v_parte public.partes_maquinaria%rowtype;
begin
  select * into v_parte from public.partes_maquinaria where id = p_parte_id for update;
  if not found or auth.uid() is null
    or not public.onboarding_es_admin(v_parte.empresa_id) then
    raise exception 'Sin permiso para aprobar' using errcode = '42501';
  end if;
  if v_parte.estado <> 'pendiente' or v_parte.presentado_por = auth.uid() then
    raise exception 'Parte ya revisado o aprobación propia no permitida';
  end if;
  if p_motivo is null or length(trim(p_motivo)) not between 5 and 1000
    or (p_aprobar and (p_horas_aprobadas_seg is null or p_horas_aprobadas_seg < 0
      or p_horas_aprobadas_seg > least(86400, extract(epoch from (v_parte.hasta - v_parte.desde)))))
    or (not p_aprobar and p_horas_aprobadas_seg is not null)
    or p_aprobar is null then
    raise exception 'Revisión inválida: explica la decisión y valida las horas';
  end if;
  update public.partes_maquinaria
  set estado = case when p_aprobar then 'aprobado' else 'rechazado' end,
      horas_aprobadas_seg = case when p_aprobar then p_horas_aprobadas_seg else null end,
      motivo_revision = trim(p_motivo), revisado_por = auth.uid(), revisado_en = now()
  where id = p_parte_id;
  insert into public.partes_maquinaria_auditoria (parte_id, accion, actor_id, detalles)
  values (p_parte_id, case when p_aprobar then 'aprobado' else 'rechazado' end,
    auth.uid(), jsonb_build_object('horas_aprobadas_seg', p_horas_aprobadas_seg, 'motivo', trim(p_motivo)));
end $$;

revoke all on function public.presentar_parte_maquinaria(
  uuid, text, text, date, timestamptz, timestamptz, text, text, text, integer
) from public, anon, authenticated;
revoke all on function public.revisar_parte_maquinaria(
  uuid, boolean, integer, text
) from public, anon, authenticated;
grant execute on function public.presentar_parte_maquinaria(
  uuid, text, text, date, timestamptz, timestamptz, text, text, text, integer
) to authenticated;
grant execute on function public.revisar_parte_maquinaria(
  uuid, boolean, integer, text
) to authenticated;
notify pgrst, 'reload schema';
commit;
