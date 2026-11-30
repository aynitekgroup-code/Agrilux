-- Histórico propio de posiciones Hunter (muestreo cada ~2 minutos).
--
-- Por qué existe: `agrotrack_hunter_estado_vivo` solo guarda la ÚLTIMA posición
-- de cada equipo, así que el reporte diario tenía que pedir a Hunter el día
-- completo y quedaba sujeto a la disponibilidad del proveedor. Esta tabla
-- acumula cada lectura para que el día tenga cobertura continua aunque el
-- portal falle, se caiga la sesión o el reporte se pida después.
--
-- No sustituye la consulta a Hunter: la complementa. Tampoco liquida horas.
-- Requiere public.onboarding_es_miembro(uuid). Ejecutar entero en SQL Editor.
begin;

create table if not exists public.agrotrack_hunter_posiciones (
  empresa_id uuid not null,
  equipo_id text not null check (length(equipo_id) between 1 and 128),
  -- Identificador del punto según Hunter (la fecha/hora del reporte). Es único
  -- por equipo: dos lecturas del mismo instante no se guardan dos veces.
  punto_id text not null check (length(punto_id) between 1 and 64),
  unidad text,
  fecha timestamptz not null,
  latitud double precision check (latitud between -90 and 90),
  longitud double precision check (longitud between -180 and 180),
  velocidad_kmh numeric check (velocidad_kmh >= 0),
  ignicion boolean,
  direccion text,
  grupo_id text,
  registrado_en timestamptz not null default now(),
  primary key (empresa_id, equipo_id, punto_id),
  check ((latitud is null) = (longitud is null))
);

-- El reporte diario lee un día completo de una empresa (y a veces de un equipo).
create index if not exists agrotrack_hunter_posiciones_dia
  on public.agrotrack_hunter_posiciones (empresa_id, fecha desc);
create index if not exists agrotrack_hunter_posiciones_equipo
  on public.agrotrack_hunter_posiciones (empresa_id, equipo_id, fecha);

alter table public.agrotrack_hunter_posiciones enable row level security;
do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public'
      and tablename = 'agrotrack_hunter_posiciones'
      and policyname = 'hunter_posiciones_lectura_miembros'
  ) then
    create policy hunter_posiciones_lectura_miembros on public.agrotrack_hunter_posiciones
      for select to authenticated using (public.onboarding_es_miembro(empresa_id));
  end if;
end $$;
grant select on public.agrotrack_hunter_posiciones to authenticated;

-- Solo el backend de confianza con service_role podrá ejecutar esta función.
-- Inserta sin sobrescribir: una lectura repetida no duplica el punto.
create or replace function public.agrotrack_hunter_guardar_posiciones(p_empresa_id uuid, p_unidades jsonb)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare v_filas integer;
begin
  if p_empresa_id is null or jsonb_typeof(p_unidades) is distinct from 'array' then
    raise exception 'Empresa o lista de posiciones inválida';
  end if;
  if jsonb_array_length(p_unidades) > 1000 then
    raise exception 'Máximo 1000 posiciones por lote';
  end if;
  insert into public.agrotrack_hunter_posiciones as actual
    (empresa_id, equipo_id, punto_id, unidad, fecha, latitud, longitud,
     velocidad_kmh, ignicion, direccion, grupo_id)
  select p_empresa_id, x.equipo_id, x.punto_id, x.unidad, x.fecha, x.latitud,
    x.longitud, x.velocidad_kmh, x.ignicion, x.direccion, x.grupo_id
  from jsonb_to_recordset(p_unidades) as x(
    equipo_id text, punto_id text, unidad text, fecha timestamptz,
    latitud double precision, longitud double precision,
    velocidad_kmh numeric, ignicion boolean, direccion text, grupo_id text
  )
  on conflict (empresa_id, equipo_id, punto_id) do nothing;
  get diagnostics v_filas = row_count;
  return v_filas;
end $$;
revoke all on function public.agrotrack_hunter_guardar_posiciones(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.agrotrack_hunter_guardar_posiciones(uuid, jsonb) to service_role;

-- Retención (opcional): el histórico crece ~30 puntos por equipo y día.
--   delete from public.agrotrack_hunter_posiciones
--   where empresa_id = '...' and fecha < now() - interval '90 days';

commit;