-- Balance de maquinaria para pagos: 24 h = ENCENDIDO + APAGADO + SIN SEÑAL.
--
-- Regla única (Zonar y Hunter):
--   * ENCENDIDO = tramos con motor encendido (incluye detenido, ralentí y viaje).
--   * APAGADO   = tramos con motor apagado + huecos largos entre DOS puntos
--                 apagados + bordes del día si el primer/último punto es apagado
--                 (hipótesis de continuidad, marcada aparte).
--   * SIN SEÑAL = tiempo transcurrido - clasificado. Se calcula por diferencia
--                 y se acota para que la suma dé EXACTAMENTE el transcurrido.
--
-- No inventa posiciones ni prorratea: si no hay dato, es "sin señal".
-- Requiere public.onboarding_es_miembro(uuid). Ejecutar en SQL Editor.

-- ---------------------------------------------------------------------------
-- 1) ZONAR (public.agrotrack_posiciones)
-- ---------------------------------------------------------------------------
drop function if exists public.agrotrack_balance_maquinaria_flota(uuid, timestamptz, timestamptz, text, integer);

create or replace function public.agrotrack_balance_maquinaria_flota(
  p_empresa_id uuid,
  p_desde      timestamptz,
  p_hasta      timestamptz,
  p_placa      text    default null,
  p_umbral_seg integer default 1800
)
returns table (
  placa text, unidad text, puntos bigint,
  encendido_seg bigint, apagado_seg bigint, apagado_hipotesis_seg bigint,
  sin_senal_seg bigint, total_seg bigint, cobertura_pct numeric, huecos jsonb
)
language sql
stable
security definer
set search_path = public, pg_catalog, pg_temp
as $$
  with params as (
    select p_desde as ini, least(p_hasta, now()) as fin,
           greatest(coalesce(p_umbral_seg, 600), 60) as umbral
  ),
  rango as (
    select ini, fin, umbral,
           greatest(0, floor(extract(epoch from (fin - ini)))::bigint) as total
    from params
  ),
  base as (
    select x.placa, max(x.unidad) as unidad
    from (
      select v.placa, coalesce(v.modelo, v.tipo, v.placa) as unidad
      from public.agrotrack_vehiculos v
      where (select public.onboarding_es_miembro(p_empresa_id))
        and v.empresa_id = p_empresa_id
        and (p_placa is null or v.placa = p_placa)
      union
      select p.placa, p.unidad
      from public.agrotrack_posiciones p, rango r
      where p.empresa_id = p_empresa_id
        and p.fecha >= r.ini - make_interval(mins => 30)
        and p.fecha <= r.fin
        and (p_placa is null or p.placa = p_placa)
    ) x
    group by x.placa
  ),
  pos as (
    select p.placa, p.fecha, p.evento, p.id,
           lag(p.fecha) over (partition by p.placa order by p.fecha, p.id) as prev
    from public.agrotrack_posiciones p, rango r
    where p.empresa_id = p_empresa_id
      and p.fecha >= r.ini - make_interval(mins => 30)
      and p.fecha <= r.fin
      and (p_placa is null or p.placa = p_placa)
  ),
  marcado as (
    select pos.*, r.ini, r.fin, r.umbral,
           (lower(coalesce(pos.evento, '')) like '%apagad%'
             or lower(coalesce(pos.evento, '')) like '%estacionad%') as apagado
    from pos cross join rango r
  ),
  con_prev as (
    select m.*,
           lag(m.apagado) over (partition by m.placa order by m.fecha, m.id) as prev_apagado
    from marcado m
  ),
  tramos as (
    select
      c.placa, c.fecha, c.prev, c.ini, c.fin, c.umbral, c.apagado, c.prev_apagado,
      case
        when c.prev is null then null
        when extract(epoch from (c.fecha - c.prev)) > c.umbral then null
        else greatest(0, floor(extract(epoch from (
          least(c.fecha, c.fin) - greatest(c.prev, c.ini)
        )))::bigint)
      end as dt,
      (c.prev is not null
        and extract(epoch from (c.fecha - c.prev)) > c.umbral
        and c.apagado and c.prev_apagado) as hipotesis_apagado
    from con_prev c
  ),
  agg as (
    select
      t.placa,
      count(*) as puntos,
      min(t.fecha) as primera,
      max(t.fecha) as ultima,
      coalesce(sum(t.dt) filter (where not t.apagado), 0)::bigint as encendido,
      coalesce(sum(t.dt) filter (where t.apagado), 0)::bigint as apagado_real,
      coalesce(sum(
        case when t.hipotesis_apagado then
          greatest(0, floor(extract(epoch from (least(t.fecha, t.fin) - greatest(t.prev, t.ini))))::bigint)
        else 0 end
      ), 0)::bigint as apagado_huecos
    from tramos t
    group by t.placa
  ),
  extremos as (
    select distinct on (c.placa) c.placa, c.apagado as primer_apagado
    from con_prev c order by c.placa, c.fecha
  ),
  extremos_fin as (
    select distinct on (c.placa) c.placa, c.apagado as ultimo_apagado
    from con_prev c order by c.placa, c.fecha desc
  ),
  huecos as (
    select t.placa,
           jsonb_agg(
             jsonb_build_object(
               'desde', greatest(t.prev, t.ini),
               'hasta', least(t.fecha, t.fin),
               'segundos', greatest(0, floor(extract(epoch from (
                 least(t.fecha, t.fin) - greatest(t.prev, t.ini)
               )))::bigint),
               'hipotesis_apagado', t.hipotesis_apagado
             )
             order by t.fecha
           ) filter (
             where t.prev is not null
               and extract(epoch from (t.fecha - t.prev)) > t.umbral
           ) as huecos
    from tramos t
    group by t.placa
  ),
  clasificado as (
    select
      b.placa, r.total,
      coalesce(a.encendido, 0)::bigint as enc,
      coalesce(a.apagado_real, 0)::bigint as apag_real,
      coalesce(a.apagado_huecos, 0)::bigint as apag_huecos,
      case when e.primer_apagado then greatest(0, floor(extract(epoch from (a.primera - r.ini)))::bigint) else 0 end
        + case when ef.ultimo_apagado then greatest(0, floor(extract(epoch from (r.fin - a.ultima)))::bigint) else 0 end as apag_bordes
    from base b
    cross join rango r
    left join agg a on a.placa = b.placa
    left join extremos e on e.placa = b.placa
    left join extremos_fin ef on ef.placa = b.placa
  )
  select
    c.placa,
    coalesce(b.unidad, c.placa) as unidad,
    coalesce(a.puntos, 0) as puntos,
    c.enc as encendido_seg,
    least(greatest(c.total - c.enc, 0), c.apag_real + c.apag_huecos + c.apag_bordes) as apagado_seg,
    least(greatest(c.total - c.enc, 0), c.apag_real + c.apag_huecos + c.apag_bordes) - c.apag_real as apagado_hipotesis_seg,
    c.total - c.enc - least(greatest(c.total - c.enc, 0), c.apag_real + c.apag_huecos + c.apag_bordes) as sin_senal_seg,
    c.total as total_seg,
    case when c.total > 0
      then round(100.0 * (c.enc + least(greatest(c.total - c.enc, 0), c.apag_real + c.apag_huecos + c.apag_bordes)) / c.total, 1)
      else 0 end as cobertura_pct,
    coalesce(h.huecos, '[]'::jsonb) as huecos
  from clasificado c
  left join base b on b.placa = c.placa
  left join agg a on a.placa = c.placa
  left join huecos h on h.placa = c.placa
  order by c.placa;
$$;

revoke all on function public.agrotrack_balance_maquinaria_flota(uuid, timestamptz, timestamptz, text, integer) from public, anon, authenticated;
grant execute on function public.agrotrack_balance_maquinaria_flota(uuid, timestamptz, timestamptz, text, integer) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2) HUNTER (public.agrotrack_hunter_posiciones)
-- ---------------------------------------------------------------------------
drop function if exists public.agrotrack_balance_maquinaria_hunter(uuid, timestamptz, timestamptz, text, integer);

create or replace function public.agrotrack_balance_maquinaria_hunter(
  p_empresa_id uuid,
  p_desde      timestamptz,
  p_hasta      timestamptz,
  p_equipo     text    default null,
  p_umbral_seg integer default 1800
)
returns table (
  placa text, unidad text, puntos bigint,
  encendido_seg bigint, apagado_seg bigint, apagado_hipotesis_seg bigint,
  sin_senal_seg bigint, total_seg bigint, cobertura_pct numeric, huecos jsonb
)
language sql
stable
security definer
set search_path = public, pg_catalog, pg_temp
as $$
  with params as (
    select p_desde as ini, least(p_hasta, now()) as fin,
           greatest(coalesce(p_umbral_seg, 600), 60) as umbral
  ),
  rango as (
    select ini, fin, umbral,
           greatest(0, floor(extract(epoch from (fin - ini)))::bigint) as total
    from params
  ),
  base as (
    select v.equipo_id as placa, v.unidad
    from public.agrotrack_hunter_estado_vivo v
    where (select public.onboarding_es_miembro(p_empresa_id))
      and v.empresa_id = p_empresa_id
      and (p_equipo is null or v.equipo_id = p_equipo)
  ),
  pos as (
    select p.equipo_id as placa, p.fecha, p.ignicion,
           lag(p.fecha) over (partition by p.equipo_id order by p.fecha) as prev
    from public.agrotrack_hunter_posiciones p, rango r
    where p.empresa_id = p_empresa_id
      and p.fecha >= r.ini - make_interval(mins => 30)
      and p.fecha <= r.fin
      and (p_equipo is null or p.equipo_id = p_equipo)
  ),
  marcado as (
    select pos.*, r.ini, r.fin, r.umbral,
           (pos.ignicion is false) as apagado
    from pos cross join rango r
  ),
  con_prev as (
    select m.*,
           lag(m.apagado) over (partition by m.placa order by m.fecha) as prev_apagado
    from marcado m
  ),
  tramos as (
    select
      c.placa, c.fecha, c.prev, c.ini, c.fin, c.umbral, c.apagado, c.prev_apagado,
      case
        when c.prev is null then null
        when extract(epoch from (c.fecha - c.prev)) > c.umbral then null
        else greatest(0, floor(extract(epoch from (
          least(c.fecha, c.fin) - greatest(c.prev, c.ini)
        )))::bigint)
      end as dt,
      (c.prev is not null
        and extract(epoch from (c.fecha - c.prev)) > c.umbral
        and c.apagado and c.prev_apagado) as hipotesis_apagado
    from con_prev c
  ),
  agg as (
    select
      t.placa,
      count(*) as puntos,
      min(t.fecha) as primera,
      max(t.fecha) as ultima,
      coalesce(sum(t.dt) filter (where not t.apagado), 0)::bigint as encendido,
      coalesce(sum(t.dt) filter (where t.apagado), 0)::bigint as apagado_real,
      coalesce(sum(
        case when t.hipotesis_apagado then
          greatest(0, floor(extract(epoch from (least(t.fecha, t.fin) - greatest(t.prev, t.ini))))::bigint)
        else 0 end
      ), 0)::bigint as apagado_huecos
    from tramos t
    group by t.placa
  ),
  extremos as (
    select distinct on (c.placa) c.placa, c.apagado as primer_apagado
    from con_prev c order by c.placa, c.fecha
  ),
  extremos_fin as (
    select distinct on (c.placa) c.placa, c.apagado as ultimo_apagado
    from con_prev c order by c.placa, c.fecha desc
  ),
  huecos as (
    select t.placa,
           jsonb_agg(
             jsonb_build_object(
               'desde', greatest(t.prev, t.ini),
               'hasta', least(t.fecha, t.fin),
               'segundos', greatest(0, floor(extract(epoch from (
                 least(t.fecha, t.fin) - greatest(t.prev, t.ini)
               )))::bigint),
               'hipotesis_apagado', t.hipotesis_apagado
             )
             order by t.fecha
           ) filter (where t.prev is not null and extract(epoch from (t.fecha - t.prev)) > t.umbral) as huecos
    from tramos t
    group by t.placa
  ),
  clasificado as (
    select
      b.placa, r.total,
      coalesce(a.encendido, 0)::bigint as enc,
      coalesce(a.apagado_real, 0)::bigint as apag_real,
      coalesce(a.apagado_huecos, 0)::bigint as apag_huecos,
      case when e.primer_apagado then greatest(0, floor(extract(epoch from (a.primera - r.ini)))::bigint) else 0 end
        + case when ef.ultimo_apagado then greatest(0, floor(extract(epoch from (r.fin - a.ultima)))::bigint) else 0 end as apag_bordes
    from base b
    cross join rango r
    left join agg a on a.placa = b.placa
    left join extremos e on e.placa = b.placa
    left join extremos_fin ef on ef.placa = b.placa
  )
  select
    c.placa,
    coalesce(b.unidad, c.placa) as unidad,
    coalesce(a.puntos, 0) as puntos,
    c.enc as encendido_seg,
    least(greatest(c.total - c.enc, 0), c.apag_real + c.apag_huecos + c.apag_bordes) as apagado_seg,
    least(greatest(c.total - c.enc, 0), c.apag_real + c.apag_huecos + c.apag_bordes) - c.apag_real as apagado_hipotesis_seg,
    c.total - c.enc - least(greatest(c.total - c.enc, 0), c.apag_real + c.apag_huecos + c.apag_bordes) as sin_senal_seg,
    c.total as total_seg,
    case when c.total > 0
      then round(100.0 * (c.enc + least(greatest(c.total - c.enc, 0), c.apag_real + c.apag_huecos + c.apag_bordes)) / c.total, 1)
      else 0 end as cobertura_pct,
    coalesce(h.huecos, '[]'::jsonb) as huecos
  from clasificado c
  left join base b on b.placa = c.placa
  left join agg a on a.placa = c.placa
  left join huecos h on h.placa = c.placa
  order by c.placa;
$$;

revoke all on function public.agrotrack_balance_maquinaria_hunter(uuid, timestamptz, timestamptz, text, integer) from public, anon, authenticated;
grant execute on function public.agrotrack_balance_maquinaria_hunter(uuid, timestamptz, timestamptz, text, integer) to authenticated, service_role;

notify pgrst, 'reload schema';