-- ============================================================================
-- Auditoría de cálculo GPS vs resumen oficial de HUNTER 360
-- ============================================================================
-- Ejecutar completo en el SQL Editor de Supabase. Es repetible e idempotente:
-- solo LEE agrotrack_hunter_posiciones, agrotrack_hunter_reportes y
-- agrotrack_hunter_estado_vivo. No escribe datos ni toca RLS.
--
-- Devuelve una fila por unidad para un día cerrado (hora Perú):
--   * of_stop / of_idle / of_drive  = resumen original de Hunter:
--         Idle  = ralentí
--         Drive = movimiento
--         Stop  = detenido − ralentí  (= «estacionado» del resumen)
--     Solo se marcan válidos los resúmenes de día completo que cumplen
--     detenido + movimiento = total y detenido >= ralentí.
--   * calc_stop / calc_idle / calc_drive = cálculo desde posiciones:
--         ignicion = false              -> Stop
--         ignicion = true  y vel <= 5   -> Idle
--         ignicion = true  y vel > 5    -> Drive
--         ignicion = null               -> sin estado (no se atribuye)
--     El tramo se atribuye al estado del punto FINAL (igual que lotes).
--     Los tramos de más de 600 s se descartan y se informan como huecos.
--   * observado_seg, huecos_seg, huecos_largos, puntos, cobertura_pct.
--
-- La unidad es el equipo_id de Hunter: no existe mapeo a placa de Zonar.
-- No es un cierre oficial ni horas pagables. Los huecos no se reparten.
-- ============================================================================

-- Convierte "20h 35m 2s" (formato del resumen Hunter) a segundos.
-- Devuelve null si el texto es null; 0 si no trae cifras.
create or replace function public.agrotrack_hunter_hms(p_texto text)
returns bigint
language sql
immutable
as $$
  select case
    when p_texto is null then null
    else coalesce(substring(p_texto from '(\d+)\s*h')::int, 0) * 3600
       + coalesce(substring(p_texto from '(\d+)\s*m')::int, 0) * 60
       + coalesce(substring(p_texto from '(\d+)\s*s')::int, 0)
  end;
$$;

drop function if exists public.agrotrack_hunter_auditoria_flota(uuid, date, text);

create function public.agrotrack_hunter_auditoria_flota(
  p_empresa_id uuid,
  p_dia        date,
  p_equipo     text default null
)
returns table (
  equipo_id text,
  unidad text,
  area text,
  of_stop bigint,
  of_idle bigint,
  of_drive bigint,
  of_total bigint,
  calc_stop bigint,
  calc_idle bigint,
  calc_drive bigint,
  observado_seg bigint,
  huecos_seg bigint,
  huecos_largos bigint,
  puntos bigint,
  cobertura_pct numeric,
  tiene_resumen boolean,
  resumen_valido boolean
)
language sql
stable
security definer
set search_path = public, extensions, pg_catalog, pg_temp
as $$
  with rango as (
    select (p_dia::timestamp at time zone 'America/Lima') as desde,
           ((p_dia + 1)::timestamp at time zone 'America/Lima') as hasta
  ),
  ofi as (
    select r.equipo_id::text as equipo_id,
      public.agrotrack_hunter_hms(r.resumen->>'detenido')   as detenido,
      public.agrotrack_hunter_hms(r.resumen->>'ralenti')    as ralenti,
      public.agrotrack_hunter_hms(r.resumen->>'movimiento') as movimiento,
      public.agrotrack_hunter_hms(r.resumen->>'total')      as total
    from public.agrotrack_hunter_reportes r
    cross join rango g
    where (select public.onboarding_es_miembro(p_empresa_id))
      and r.empresa_id = p_empresa_id
      and r.desde = g.desde
      and r.hasta = g.hasta - interval '1 second'
      and (p_equipo is null or r.equipo_id::text = p_equipo)
  ),
  pos as (
    select p.equipo_id::text as equipo_id, p.fecha, p.punto_id,
           p.ignicion, p.velocidad_kmh,
           lag(p.fecha) over (
             partition by p.equipo_id order by p.fecha, p.punto_id
           ) as prev
    from public.agrotrack_hunter_posiciones p
    cross join rango g
    where (select public.onboarding_es_miembro(p_empresa_id))
      and p.empresa_id = p_empresa_id
      and p.fecha >= g.desde
      and p.fecha < g.hasta
      and (p_equipo is null or p.equipo_id::text = p_equipo)
  ),
  pts as (
    select equipo_id, count(*)::bigint as puntos
    from pos
    group by equipo_id
  ),
  tramos as (
    select equipo_id,
           extract(epoch from (fecha - prev)) as dur,
           ignicion, velocidad_kmh
    from pos
    where prev is not null
  ),
  calc as (
    select equipo_id,
      sum(case when dur <= 600 then dur else 0 end)::bigint as observado,
      sum(case when dur > 600 then dur else 0 end)::bigint as huecos,
      count(*) filter (where dur > 600)::bigint as huecos_largos,
      sum(case when dur <= 600 and ignicion is false
               then dur else 0 end)::bigint as stop,
      sum(case when dur <= 600 and ignicion is true
                and coalesce(velocidad_kmh, 0) <= 5
               then dur else 0 end)::bigint as idle,
      sum(case when dur <= 600 and ignicion is true
                and coalesce(velocidad_kmh, 0) > 5
               then dur else 0 end)::bigint as drive
    from tramos
    group by equipo_id
  ),
  areas as (
    select distinct on (equipo_id) equipo_id::text as equipo_id, area
    from public.agrotrack_hunter_areas
    where empresa_id = p_empresa_id
    order by equipo_id, area
  ),
  unidades as (
    select equipo_id from ofi
    union
    select equipo_id from pts
    union
    select v.equipo_id::text
    from public.agrotrack_hunter_estado_vivo v
    where v.empresa_id = p_empresa_id
      and (p_equipo is null or v.equipo_id::text = p_equipo)
  ),
  base as (
    select u.equipo_id,
           o.detenido, o.ralenti, o.movimiento, o.total,
           c.stop, c.idle, c.drive, c.observado, c.huecos, c.huecos_largos,
           p.puntos
    from unidades u
    left join ofi  o on o.equipo_id = u.equipo_id
    left join calc c on c.equipo_id = u.equipo_id
    left join pts  p on p.equipo_id = u.equipo_id
  )
  select b.equipo_id,
    v.unidad,
    a.area,
    (b.detenido - b.ralenti)::bigint as of_stop,
    b.ralenti::bigint                 as of_idle,
    b.movimiento::bigint              as of_drive,
    b.total::bigint                   as of_total,
    coalesce(b.stop, 0)::bigint       as calc_stop,
    coalesce(b.idle, 0)::bigint       as calc_idle,
    coalesce(b.drive, 0)::bigint      as calc_drive,
    coalesce(b.observado, 0)::bigint  as observado_seg,
    coalesce(b.huecos, 0)::bigint     as huecos_seg,
    coalesce(b.huecos_largos, 0)::bigint as huecos_largos,
    coalesce(b.puntos, 0)::bigint     as puntos,
    round(100.0 * coalesce(b.observado, 0) / 86399, 1) as cobertura_pct,
    (b.detenido is not null) as tiene_resumen,
    (b.detenido is not null
      and b.ralenti is not null
      and b.movimiento is not null
      and b.total is not null
      and abs(b.total - 86399) <= 2
      and abs(b.detenido + b.movimiento - b.total) <= 2
      and b.detenido >= b.ralenti) as resumen_valido
  from base b
  left join public.agrotrack_hunter_estado_vivo v
    on v.empresa_id = p_empresa_id and v.equipo_id::text = b.equipo_id
  left join areas a on a.equipo_id = b.equipo_id
  order by coalesce(v.unidad, b.equipo_id), b.equipo_id;
$$;

grant execute on function public.agrotrack_hunter_hms(text) to authenticated;
grant execute on function public.agrotrack_hunter_auditoria_flota(uuid, date, text)
  to authenticated;
