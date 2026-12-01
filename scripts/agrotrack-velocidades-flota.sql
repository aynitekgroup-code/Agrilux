-- Velocidades por unidad (Zonar) para el reporte "Velocidades · Zonar".
--
-- Espejo de Hunter (Velocidades · Hunter 360), con la MISMA regla de excesos
-- que hunterVelocidadesCore.js: tramos de puntos consecutivos con
-- velocidad > umbral (estrictamente mayor), promedio solo sobre velocidad > 0.
--
-- POR QUÉ SE AGREGA EN SQL: una placa llega a 2 485 puntos/día y PostgREST
-- devuelve máximo 1 000 filas; trayendo puntos crudos se perdería justamente
-- la velocidad máxima. Además work_mem del proyecto es 2,1 MB: los CTE se
-- estrechan a (id, placa, fecha, velocidad, dia) para que no desborden los
-- sorts (medido: con `direccion` incluido, 7 días de una placa pasaban de
-- 1,2 s a 5,3 s por volcado a disco).
--
-- SE LLAMA UNA VEZ POR DÍA desde el cliente (rango de hasta 7 días): leer los
-- 298 k puntos de una semana de golpe tarda ~8 s y el statement_timeout de
-- Supabase corta a 8 s; un día son ~45 k puntos y responde en ~1 s.
--
-- Una fila por (placa, día) con:
--   * velocidad_max y velocidad_promedio_movimiento (velocidad > 0);
--   * eventos = tramos consecutivos sobre el umbral;
--   * segundos_sobre_umbral = suma de (fin - inicio) de cada tramo;
--   * lat/lon/dirección del punto máximo del día;
--   * detalle jsonb: un objeto por tramo (inicio, fin, máxima, segundos,
--     puntos y lat/lon/dirección de la cima) para la tabla desplegable.
--
-- La geocerca del máximo se resuelve en el cliente con listarGeocercas +
-- punto en polígono, el MISMO criterio que usa Hunter.
--
-- Sin puntos para una unidad/día la función no devuelve fila: la UI la
-- muestra como "Sin dato" (nunca como 0 km/h ni como "0 eventos").
-- Requiere public.onboarding_es_miembro (misma regla que la RLS).

drop function if exists public.agrotrack_velocidades_flota(uuid, text, timestamptz, timestamptz, numeric);

create or replace function public.agrotrack_velocidades_flota(
  p_empresa_id uuid,
  p_placa      text        default null,
  p_desde      timestamptz default null,
  p_hasta      timestamptz default null,
  p_umbral     numeric     default 30
)
returns table (
  placa                         text,
  dia                           date,
  velocidad_max                 numeric,
  velocidad_promedio_movimiento numeric,
  eventos                       integer,
  segundos_sobre_umbral         numeric,
  latitud_max                   double precision,
  longitud_max                  double precision,
  direccion_max                 text,
  detalle                       jsonb
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with base as (
    select
      p.id, p.placa, p.fecha, p.velocidad, p.secuencia,
      (p.fecha at time zone 'America/Lima')::date as dia
    from public.agrotrack_posiciones p
    -- Misma regla que la RLS, evaluada UNA sola vez: un no-miembro ve 0 filas.
    where (select public.onboarding_es_miembro(p_empresa_id))
      and p.empresa_id = p_empresa_id
      and (p_placa is null or p.placa = p_placa)
      and p.fecha >= coalesce(p_desde, '-infinity'::timestamptz)
      and p.fecha <= coalesce(p_hasta, 'infinity'::timestamptz)
      and p.velocidad is not null
  ),
  sin_duplicados as (
    -- Mismo criterio que agrotrack_recorrido_flota: un punto repetido
    -- (fecha + secuencia) cuenta una sola vez (el id más bajo).
    select d.id, d.placa, d.fecha, d.velocidad, d.dia
    from (
      select b.*, row_number() over (
        partition by b.fecha, coalesce(b.secuencia, 0)
        order by b.id
      ) as orden
      from base b
    ) d
    where d.orden = 1
  ),
  -- Máximo del día + promedio en movimiento + id del punto máximo, en UNA sola
  -- pasada (evita una ventana extra sobre toda la tabla).
  resumen as (
    select
      s.placa,
      s.dia,
      max(s.velocidad) as velocidad_max,
      avg(s.velocidad) filter (where s.velocidad > 0) as velocidad_promedio_movimiento,
      (array_agg(s.id order by s.velocidad desc, s.fecha))[1] as id_max
    from sin_duplicados s
    group by s.placa, s.dia
  ),
  -- Islas de puntos consecutivos POR ENCIMA del umbral (mismo criterio que
  -- eventosExceso en hunterVelocidadesCore: v > umbral, por unidad y día).
  marcado as (
    select
      s.placa, s.dia, s.fecha, s.velocidad, s.id,
      sum(case when s.velocidad > coalesce(p_umbral, 30) then 0 else 1 end)
        over (partition by s.placa, s.dia order by s.fecha) as grupo
    from sin_duplicados s
  ),
  eventos_crudos as (
    select
      m.placa, m.dia, m.grupo,
      min(m.fecha) as inicio,
      max(m.fecha) as fin,
      max(m.velocidad) as velocidad_max,
      count(*)::integer as puntos,
      (array_agg(m.id order by m.velocidad desc, m.fecha))[1] as id_cima
    from marcado m
    where m.velocidad > coalesce(p_umbral, 30)
    group by m.placa, m.dia, m.grupo
  ),
  eventos as (
    -- La dirección/coords de cada tramo se recuperan por id (pkey): no se
    -- arrastran textos largos por los CTE grandes.
    select
      e.placa,
      e.dia,
      count(*)::integer as n_eventos,
      sum(greatest(0, extract(epoch from (e.fin - e.inicio))))::numeric as segundos_sobre_umbral,
      jsonb_agg(jsonb_build_object(
        'inicio',        e.inicio,
        'fin',           e.fin,
        'velocidad_max', e.velocidad_max,
        'segundos',      greatest(0, extract(epoch from (e.fin - e.inicio))),
        'puntos',        e.puntos,
        'latitud',       p.latitud,
        'longitud',      p.longitud,
        'direccion',     coalesce(p.direccion, '')
      ) order by e.inicio) as eventos_json
    from eventos_crudos e
    left join public.agrotrack_posiciones p on p.id = e.id_cima
    group by e.placa, e.dia
  )
  select
    r.placa,
    r.dia,
    r.velocidad_max,
    r.velocidad_promedio_movimiento,
    coalesce(v.n_eventos, 0) as eventos,
    coalesce(v.segundos_sobre_umbral, 0) as segundos_sobre_umbral,
    pm.latitud   as latitud_max,
    pm.longitud  as longitud_max,
    coalesce(pm.direccion, '') as direccion_max,
    coalesce(v.eventos_json, '[]'::jsonb) as detalle
  from resumen r
  left join eventos v on v.placa = r.placa and v.dia = r.dia
  left join public.agrotrack_posiciones pm on pm.id = r.id_max
  order by r.placa, r.dia;
$$;

grant execute on function public.agrotrack_velocidades_flota(uuid, text, timestamptz, timestamptz, numeric)
  to anon, authenticated, service_role;

-- Comprobación (opcional): una fila por placa/día del rango.
-- select placa, dia, round(velocidad_max, 1) as vmax, eventos,
--        round(segundos_sobre_umbral, 0) as seg_sobre, jsonb_array_length(detalle)
--   from public.agrotrack_velocidades_flota(
--     '<empresa_id>', null,
--     '2026-11-30T00:00:00-05:00', '2026-11-30T23:59:59.999-05:00', 30)
--   order by velocidad_max desc nulls last limit 10;
