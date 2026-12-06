-- ============================================================================
-- Reportes de geocercas para HUNTER 360 (paridad con Zonar)
-- ============================================================================
-- Ejecutar completo en el SQL Editor de Supabase. Es repetible e idempotente:
-- no crea ni modifica datos, no toca RLS y NO escribe en
-- agrotrack_hunter_posiciones (solo se LEE). Requiere que ya existan:
--   * public.agrotrack_hunter_posiciones   (scripts/agrotrack-hunter-posiciones.sql)
--   * public.agrotrack_geocercas_subdiv    (scripts/agrotrack-geometria-reportes.sql)
--   * public.agrotrack_geocercas
--   * public.onboarding_es_miembro(uuid)
--
-- Las RPC devuelven las MISMAS columnas que sus equivalentes de Zonar, para
-- que las tarjetas de Geocercas se rendericen con el mismo componente:
--   1) agrotrack_hunter_eventos_geocerca_flota
--        -> agrotrack_eventos_geocerca_flota (6 columnas)
--   2) agrotrack_hunter_lotes_flota
--        -> agrotrack_lotes_flota (16 columnas) + sin_reporte_segundos
--   3) agrotrack_hunter_visitas_geocerca_flota
--        -> agrotrack_visitas_dia_flota (16 columnas)
--
-- DIFERENCIAS DELIBERADAS (no se inventan datos):
--   * Hunter no entrega eventos "Entrada/Salida de geocerca": la entrada y la
--     salida se DEDUCEN del cruce punto-dentro-de-polígono (misma regla de
--     continuidad que el resto: tramos <= 10 min y salto < 5 km).
--   * El estado de cada punto sale de `ignicion` + `velocidad_kmh`:
--         ignicion = false              -> apagado
--         ignicion = true  y vel <= 5   -> ralentí
--         ignicion = true  y vel > 5    -> viajando
--         ignicion = null               -> sin reporte (NO se atribuye a apagado)
--     Por eso lotes y visitas traen `sin_reporte_segundos` también para los
--     tramos con estado desconocido (en Zonar ese tiempo solo aparece cuando
--     hay un hueco de posiciones).
--   * `agrotrack_hunter_posiciones` no tiene columna `geom`: el punto se arma
--     con st_setsrid(st_makepoint(longitud, latitud), 4326) en cada fila y se
--     apoya en el índice GIST de agrotrack_geocercas_subdiv.
--   * La unidad es el `equipo_id` de Hunter: no existe mapeo a placa de Zonar.
--   * La columna `equipos` (solo en eventos) es TÉCNICA: la usa la web para
--     unir trozos de día sin inflar `unidades` (distinct entre días). La
--     tarjeta recibe las mismas 6 columnas de Zonar.
--
-- Rendimiento: cada RPC está pensada para un rango de UN día (o pocos). La web
-- las llama día por día (consultaHunter chunk) para respetar el
-- statement_timeout de 8 s de Supabase; nunca se calcula un mes de golpe.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1) Entradas y salidas de geocerca (deducidas del cruce de polígonos).
--
--    Se asigna a cada posición UNA geocerca por prioridad (igual que el estado
--    de unidades Hunter): lote/campo = 0, oficina = 1, distrito = 2. Así una
--    oficina dentro de un distrito no duplica el evento.
--
--    Continuidad al abrir el rango: si la unidad ya estaba dentro de una
--    geocerca antes de p_desde y dentro del rango la abandona, se cuenta una
--    ENTRADA CONTINUADA en p_desde (mismo criterio que Zonar, para que
--    entradas y salidas cuadren al cortar por día). Si permanece dentro todo
--    el rango no se inventa una entrada nueva.
-- ---------------------------------------------------------------------------
drop function if exists public.agrotrack_hunter_eventos_geocerca_flota(uuid, timestamptz, timestamptz, text, integer, text[]);

create function public.agrotrack_hunter_eventos_geocerca_flota(
  p_empresa_id uuid,
  p_desde      timestamptz default null,
  p_hasta      timestamptz default null,
  p_agrupar    text        default 'geocerca',
  p_limite     integer     default 500,
  p_placas     text[]      default null
)
returns table (
  grupo_tipo text, grupo text, entradas bigint, salidas bigint,
  unidades bigint, ultima_entrada timestamptz, equipos text[]
)
language sql
stable
security definer
set search_path = public, extensions, pg_catalog, pg_temp
as $$
  with puntos as materialized (
    select p.equipo_id, p.fecha, p.punto_id, p.longitud, p.latitud
    from public.agrotrack_hunter_posiciones p
    where (select public.onboarding_es_miembro(p_empresa_id))
      and p.empresa_id = p_empresa_id
      and (p_placas is null or p.equipo_id = any (p_placas))
      and p.fecha >= coalesce(p_desde, '-infinity'::timestamptz)
      and p.fecha <= coalesce(p_hasta, 'infinity'::timestamptz)
      and p.latitud is not null and p.longitud is not null
  ),
  dentro as materialized (
    select p.equipo_id, p.fecha, p.punto_id, g.nombre as geocerca
    from puntos p
    left join lateral (
      select btrim(gg.nombre) as nombre
      from public.agrotrack_geocercas_subdiv s
      join public.agrotrack_geocercas gg on gg.id = s.geocerca_id
      where s.empresa_id = p_empresa_id
        and s.activa is true
        and s.incluir_reportes
        and s.geom && st_setsrid(st_makepoint(p.longitud, p.latitud), 4326)
        and st_covers(s.geom, st_setsrid(st_makepoint(p.longitud, p.latitud), 4326))
      order by case when coalesce(gg.tipo, '') = 'distrito' then 2
                    when coalesce(gg.tipo, '') = 'oficina' then 1 else 0 end,
               btrim(gg.nombre)
      limit 1
    ) g on true
  ),
  -- Última posición de cada unidad ANTES de abrir el rango: de ahí sale la
  -- entrada continuada. Solo para unidades que sí reportan dentro del rango.
  antes as materialized (
    select distinct on (p.equipo_id) p.equipo_id, p.longitud, p.latitud
    from public.agrotrack_hunter_posiciones p
    where (select public.onboarding_es_miembro(p_empresa_id))
      and p.empresa_id = p_empresa_id
      and p_desde is not null
      and (p_placas is null or p.equipo_id = any (p_placas))
      and p.fecha < p_desde
      and p.latitud is not null and p.longitud is not null
      and exists (select 1 from puntos pu where pu.equipo_id = p.equipo_id)
    order by p.equipo_id, p.fecha desc, p.punto_id desc
  ),
  antes_geo as materialized (
    select a.equipo_id, g.nombre as geocerca
    from antes a
    left join lateral (
      select btrim(gg.nombre) as nombre
      from public.agrotrack_geocercas_subdiv s
      join public.agrotrack_geocercas gg on gg.id = s.geocerca_id
      where s.empresa_id = p_empresa_id
        and s.activa is true
        and s.incluir_reportes
        and s.geom && st_setsrid(st_makepoint(a.longitud, a.latitud), 4326)
        and st_covers(s.geom, st_setsrid(st_makepoint(a.longitud, a.latitud), 4326))
      order by case when coalesce(gg.tipo, '') = 'distrito' then 2
                    when coalesce(gg.tipo, '') = 'oficina' then 1 else 0 end,
               btrim(gg.nombre)
      limit 1
    ) g on true
  ),
  -- Punto virtual en p_desde con la geocerca con la que abría la unidad.
  secuencia as (
    select a.equipo_id, p_desde as fecha, a.geocerca, true as es_virtual, null::text as punto_id
    from antes_geo a
    where p_desde is not null and a.geocerca is not null
    union all
    select d.equipo_id, d.fecha, d.geocerca, false, d.punto_id
    from dentro d
  ),
  con_prev as (
    select s.*,
           lag(s.geocerca) over w as prev_geo
    from secuencia s
    window w as (
      partition by s.equipo_id
      order by s.fecha, s.es_virtual desc, s.punto_id nulls first
    )
  ),
  transiciones as (
    select c.equipo_id, c.fecha, c.es_virtual,
           c.geocerca as geo_entrada, c.prev_geo as geo_salida,
           (c.geocerca is not null and c.prev_geo is distinct from c.geocerca) as es_entrada,
           (c.prev_geo is not null and c.prev_geo is distinct from c.geocerca) as es_salida
    from con_prev c
  ),
  salidas as (
    select distinct t.equipo_id, t.geo_salida as geocerca
    from transiciones t
    where t.es_salida
  ),
  -- La entrada continuada solo se cuenta si la unidad efectivamente salió de
  -- esa geocerca dentro del rango; si siguió dentro, no hay evento nuevo.
  eventos as (
    select t.fecha, t.equipo_id, t.geo_entrada, t.geo_salida, t.es_entrada, t.es_salida
    from transiciones t
    where (t.es_entrada or t.es_salida)
      and not (
        t.es_virtual
        and not exists (
          select 1 from salidas s
          where s.equipo_id = t.equipo_id and s.geocerca = t.geo_entrada
        )
      )
  ),
  filas as (
    select e.fecha, e.equipo_id, e.geo_entrada as geocerca, true as es_entrada, false as es_salida
    from eventos e where e.es_entrada
    union all
    select e.fecha, e.equipo_id, e.geo_salida, false, true
    from eventos e where e.es_salida
  )
  select
    case when p_agrupar in ('dia', 'mes') then p_agrupar else 'geocerca' end as grupo_tipo,
    case
      when p_agrupar = 'dia' then to_char(f.fecha at time zone 'America/Lima', 'YYYY-MM-DD')
      when p_agrupar = 'mes' then to_char(f.fecha at time zone 'America/Lima', 'YYYY-MM')
      else f.geocerca
    end as grupo,
    count(*) filter (where f.es_entrada) as entradas,
    count(*) filter (where f.es_salida) as salidas,
    count(distinct f.equipo_id) filter (where f.es_entrada) as unidades,
    max(f.fecha) filter (where f.es_entrada) as ultima_entrada,
    array_agg(distinct f.equipo_id) filter (where f.es_entrada) as equipos
  from filas f
  group by 2
  order by max(f.fecha) desc nulls last, count(*) desc, grupo
  limit greatest(coalesce(p_limite, 500), 1);
$$;

revoke all on function public.agrotrack_hunter_eventos_geocerca_flota(uuid, timestamptz, timestamptz, text, integer, text[]) from public, anon;
grant execute on function public.agrotrack_hunter_eventos_geocerca_flota(uuid, timestamptz, timestamptz, text, integer, text[])
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2) Tiempo dentro de cada lote (todas las geocercas que contienen el punto).
--
--    Misma base de cálculo que agrotrack_lotes_flota: se suman los tramos
--    <= 10 min entre posiciones consecutivas DENTRO de la geocerca; el salto
--    >= 5 km no suma km. El estado del tramo es el del punto final (criterio
--    único de la flota). Se agrega `sin_reporte_segundos` porque Hunter puede
--    reportar posición sin ignición: ese tiempo no se reparte entre
--    apagado/ralentí/viajando (apagado + ralentí + viajando + sin reporte =
--    permanencia).
-- ---------------------------------------------------------------------------
drop function if exists public.agrotrack_hunter_lotes_flota(uuid, timestamptz, timestamptz, text, text[], time, time, integer);

create function public.agrotrack_hunter_lotes_flota(
  p_empresa_id  uuid,
  p_desde       timestamptz default null,
  p_hasta       timestamptz default null,
  p_placa       text        default null,
  p_placas      text[]      default null,
  p_hora_desde  time        default null,
  p_hora_hasta  time        default null,
  p_limite      integer     default 200
)
returns table (
  geocerca_id          uuid,
  lote                 text,
  division             text,
  anexo                text,
  area_ha              numeric,
  unidades             bigint,
  visitas              bigint,
  permanencia_segundos bigint,
  apagado_segundos     bigint,
  ralenti_segundos     bigint,
  viaje_segundos       bigint,
  sin_reporte_segundos bigint,
  km_recorridos        numeric,
  puntos               bigint,
  vel_max_kmh          numeric,
  primera_visita       timestamptz,
  ultima_visita        timestamptz
)
language sql
stable
security definer
set search_path = public, extensions, pg_catalog, pg_temp
as $$
  with puntos as materialized (
    select p.equipo_id, p.fecha, p.punto_id, p.latitud, p.longitud,
           p.velocidad_kmh, p.ignicion
    from public.agrotrack_hunter_posiciones p
    where (select public.onboarding_es_miembro(p_empresa_id))
      and p.empresa_id = p_empresa_id
      and p.fecha >= coalesce(p_desde, '-infinity'::timestamptz)
      and p.fecha <= coalesce(p_hasta, 'infinity'::timestamptz)
      and (p_placa is null or p.equipo_id = p_placa)
      and (p_placas is null or p.equipo_id = any (p_placas))
      and (p_hora_desde is null
        or (p.fecha at time zone 'America/Lima')::time >= p_hora_desde)
      and (p_hora_hasta is null
        or (p.fecha at time zone 'America/Lima')::time <= p_hora_hasta)
      and p.latitud is not null and p.longitud is not null
  ),
  dentro as materialized (
    select d.geocerca_id, d.nombre, d.division, d.anexo, d.area_declarada,
           p.equipo_id, p.fecha, p.punto_id, p.latitud, p.longitud,
           p.velocidad_kmh, p.ignicion
    from puntos p
    join lateral (
      select s.geocerca_id, btrim(g.nombre) as nombre,
             g.division, g.anexo, g.area_declarada
      from public.agrotrack_geocercas_subdiv s
      join public.agrotrack_geocercas g on g.id = s.geocerca_id
      where s.empresa_id = p_empresa_id
        and s.activa is true
        and s.incluir_reportes
        and s.geom && st_setsrid(st_makepoint(p.longitud, p.latitud), 4326)
        and st_covers(s.geom, st_setsrid(st_makepoint(p.longitud, p.latitud), 4326))
      group by s.geocerca_id, btrim(g.nombre), g.division, g.anexo, g.area_declarada
    ) d on true
  ),
  con_prev as (
    select d.*,
      lag(d.fecha) over w   as prev_fecha,
      lag(d.latitud) over w as prev_lat,
      lag(d.longitud) over w as prev_lon
    from dentro d
    window w as (partition by d.geocerca_id, d.equipo_id order by d.fecha, d.punto_id)
  ),
  tramos as (
    select c.*,
      -- Reporte repetido con la misma marca de tiempo: no cuenta dos veces.
      (c.prev_fecha is not null and c.prev_fecha = c.fecha) as es_duplicado,
      case
        when c.prev_fecha is null then null
        when c.prev_fecha = c.fecha then null
        when extract(epoch from (c.fecha - c.prev_fecha)) > 600 then null
        else extract(epoch from (c.fecha - c.prev_fecha))
      end as dt_segundos,
      case
        when c.prev_fecha is null or c.prev_lat is null then null
        when c.prev_fecha = c.fecha then null
        when extract(epoch from (c.fecha - c.prev_fecha)) > 600 then null
        -- Haversine inlineado (igual que la flota de Zonar).
        else 2.0 * 6371.0 * asin(least(1.0, sqrt(
          power(sin(radians(c.latitud - c.prev_lat) / 2.0), 2) +
          cos(radians(c.prev_lat)) * cos(radians(c.latitud)) *
          power(sin(radians(c.longitud - c.prev_lon) / 2.0), 2)
        )))
      end as dist_km,
      -- Estado del punto final del tramo (mismo criterio único de la flota).
      (c.ignicion is false)                                     as es_apagado,
      (c.ignicion is true and coalesce(c.velocidad_kmh, 0) <= 5) as es_ralenti,
      (c.ignicion is true and coalesce(c.velocidad_kmh, 0) > 5)  as es_viaje,
      (c.ignicion is null)                                       as es_sin_reporte
    from con_prev c
  )
  select
    t.geocerca_id,
    t.nombre,
    t.division,
    t.anexo,
    t.area_declarada,
    count(distinct t.equipo_id) as unidades,
    count(*) filter (where not t.es_duplicado and t.dt_segundos is null) as visitas,
    coalesce(sum(case when t.es_duplicado then 0 else coalesce(t.dt_segundos, 0) end), 0)::bigint
      as permanencia_segundos,
    coalesce((sum(case when t.es_duplicado then 0 else coalesce(t.dt_segundos, 0) end)
              filter (where t.es_apagado))::bigint, 0) as apagado_segundos,
    coalesce((sum(case when t.es_duplicado then 0 else coalesce(t.dt_segundos, 0) end)
              filter (where t.es_ralenti))::bigint, 0) as ralenti_segundos,
    coalesce((sum(case when t.es_duplicado then 0 else coalesce(t.dt_segundos, 0) end)
              filter (where t.es_viaje))::bigint, 0) as viaje_segundos,
    coalesce((sum(case when t.es_duplicado then 0 else coalesce(t.dt_segundos, 0) end)
              filter (where t.es_sin_reporte))::bigint, 0) as sin_reporte_segundos,
    coalesce(round(sum(
      case
        when t.es_duplicado or t.dist_km is null then 0::double precision
        when t.dist_km >= 5 then 0::double precision
        else t.dist_km
      end
    )::numeric, 2), 0) as km_recorridos,
    count(*) filter (where not t.es_duplicado) as puntos,
    max(t.velocidad_kmh) filter (where not t.es_duplicado) as vel_max_kmh,
    min(t.fecha) filter (where not t.es_duplicado) as primera_visita,
    max(t.fecha) filter (where not t.es_duplicado) as ultima_visita
  from tramos t
  group by t.geocerca_id, t.nombre, t.division, t.anexo, t.area_declarada
  having count(*) filter (where not t.es_duplicado) > 0
  order by permanencia_segundos desc, km_recorridos desc, t.nombre
  limit greatest(coalesce(p_limite, 200), 1);
$$;

revoke all on function public.agrotrack_hunter_lotes_flota(uuid, timestamptz, timestamptz, text, text[], time, time, integer) from public, anon;
grant execute on function public.agrotrack_hunter_lotes_flota(uuid, timestamptz, timestamptz, text, text[], time, time, integer)
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3) Visitas por geocerca (una fila por visita y por día de Perú).
--
--    Adaptación directa de agrotrack_visitas_geocerca_calc: misma lógica de
--    entrada/salida, huecos > 10 min, "abierta", "de paso" y velocidad. Se
--    recorta al rango pedido y se marca `continua_dia_anterior` cuando la
--    entrada cae exactamente en p_desde. La web llama día por día, así que
--    una visita que cruza la medianoche queda partida igual que la tabla
--    diaria de Zonar (día 1 abierta al corte, día 2 continuada).
--
--    `placa` = equipo_id de Hunter. `unidad` = descripción de la unidad.
-- ---------------------------------------------------------------------------
drop function if exists public.agrotrack_hunter_visitas_geocerca_flota(uuid, timestamptz, timestamptz, text, text, integer, integer, boolean);

create function public.agrotrack_hunter_visitas_geocerca_flota(
  p_empresa_id uuid,
  p_desde      timestamptz default null,
  p_hasta      timestamptz default null,
  p_placa      text        default null,
  p_geocerca   text        default null,
  p_offset     integer     default 0,
  p_limite     integer     default 1000,
  p_incluir_paso boolean   default false
)
returns table (
  dia                   date,
  placa                 text,
  unidad                text,
  geocerca              text,
  division              text,
  entrada               timestamptz,
  salida                timestamptz,
  duracion_segundos     integer,
  apagado_segundos      integer,
  ralenti_segundos      integer,
  viaje_segundos        integer,
  sin_reporte_segundos  integer,
  abierta               boolean,
  continua_dia_anterior boolean,
  velocidad_promedio_kmh numeric,
  de_paso                boolean
)
language sql
stable
security definer
set search_path = public, extensions, pg_catalog, pg_temp
as $$
  with puntos as materialized (
    select p.equipo_id, p.fecha, p.punto_id, p.latitud, p.longitud,
           p.velocidad_kmh, p.ignicion, p.unidad
    from public.agrotrack_hunter_posiciones p
    where (select public.onboarding_es_miembro(p_empresa_id))
      and p.empresa_id = p_empresa_id
      and (p_placa is null or p.equipo_id = p_placa)
      and p.fecha >= coalesce(p_desde, '-infinity'::timestamptz)
      and p.fecha <= coalesce(p_hasta, 'infinity'::timestamptz)
      and p.latitud is not null and p.longitud is not null
  ),
  -- Última posición de cada unidad ANTES de abrir el rango: de ahí sale si ya
  -- estaba dentro (entrada continuada) y con qué estado abría.
  antes as materialized (
    select distinct on (p.equipo_id)
      p.equipo_id, p.fecha, p.latitud, p.longitud, p.velocidad_kmh, p.ignicion
    from public.agrotrack_hunter_posiciones p
    where (select public.onboarding_es_miembro(p_empresa_id))
      and p.empresa_id = p_empresa_id
      and (p_placa is null or p.equipo_id = p_placa)
      and p_desde is not null
      and p.fecha < p_desde
      and p.latitud is not null and p.longitud is not null
    order by p.equipo_id, p.fecha desc, p.punto_id desc
  ),
  dentro_antes as materialized (
    select
      a.equipo_id,
      d.geocerca_id,
      d.nombre,
      d.division,
      (a.ignicion is false)                                      as apagado_base,
      (a.ignicion is true and coalesce(a.velocidad_kmh, 0) <= 5)  as ralenti_base,
      (a.ignicion is true and coalesce(a.velocidad_kmh, 0) > 5)   as viaje_base,
      (a.ignicion is null)                                        as sin_reporte_base
    from antes a
    join lateral (
      select s.geocerca_id, btrim(g.nombre) as nombre, g.division
      from public.agrotrack_geocercas_subdiv s
      join public.agrotrack_geocercas g on g.id = s.geocerca_id
      where s.empresa_id = p_empresa_id
        and s.activa is true
        and s.incluir_reportes
        and (p_geocerca is null
          or lower(btrim(g.nombre)) = lower(btrim(p_geocerca)))
        and s.geom && st_setsrid(st_makepoint(a.longitud, a.latitud), 4326)
        and st_covers(s.geom, st_setsrid(st_makepoint(a.longitud, a.latitud), 4326))
      group by s.geocerca_id, btrim(g.nombre), g.division
    ) d on true
  ),
  dentro as materialized (
    select
      d.geocerca_id, d.nombre, d.division,
      p.equipo_id, p.punto_id, p.fecha, p.velocidad_kmh, p.ignicion
    from puntos p
    join lateral (
      select s.geocerca_id, btrim(g.nombre) as nombre, g.division
      from public.agrotrack_geocercas_subdiv s
      join public.agrotrack_geocercas g on g.id = s.geocerca_id
      where s.empresa_id = p_empresa_id
        and s.activa is true
        and s.incluir_reportes
        and (p_geocerca is null
          or lower(btrim(g.nombre)) = lower(btrim(p_geocerca)))
        and s.geom && st_setsrid(st_makepoint(p.longitud, p.latitud), 4326)
        and st_covers(s.geom, st_setsrid(st_makepoint(p.longitud, p.latitud), 4326))
      group by s.geocerca_id, btrim(g.nombre), g.division
    ) d on true
  ),
  claves as (
    select distinct d.equipo_id, d.geocerca_id, d.nombre, d.division from dentro d
    union
    select distinct da.equipo_id, da.geocerca_id, da.nombre, da.division from dentro_antes da
  ),
  pares as (
    select
      c.equipo_id,
      c.geocerca_id,
      c.nombre,
      c.division,
      (da.equipo_id is not null)                    as dentro_inicio,
      da.apagado_base,
      da.ralenti_base,
      da.viaje_base,
      da.sin_reporte_base,
      case
        when da.equipo_id is not null then p_desde
        else dmin.primera_dentro
      end                                           as inicio_serie
    from claves c
    left join dentro_antes da
      on da.equipo_id = c.equipo_id and da.geocerca_id = c.geocerca_id
    left join (
      select equipo_id, geocerca_id, min(fecha) as primera_dentro
      from dentro
      group by equipo_id, geocerca_id
    ) dmin
      on dmin.equipo_id = c.equipo_id and dmin.geocerca_id = c.geocerca_id
  ),
  -- Secuencia COMPLETA de posiciones de la unidad desde la entrada: también
  -- las de FUERA, que son las que permiten ver cuándo salió.
  serie as (
    select
      p.equipo_id, p.geocerca_id, p.nombre as geocerca, p.division,
      p.dentro_inicio, p.apagado_base, p.ralenti_base, p.viaje_base,
      p.sin_reporte_base, p.inicio_serie,
      pu.punto_id, pu.fecha, pu.velocidad_kmh, pu.ignicion,
      (dn.punto_id is not null)                       as dentro,
      (pu.ignicion is false)                          as apagado_pt,
      (pu.ignicion is true and coalesce(pu.velocidad_kmh, 0) <= 5) as ralenti_pt,
      (pu.ignicion is true and coalesce(pu.velocidad_kmh, 0) > 5)  as viaje_pt,
      (pu.ignicion is null)                           as sin_reporte_pt
    from pares p
    join puntos pu
      on pu.equipo_id = p.equipo_id
     and pu.fecha >= p.inicio_serie
    left join dentro dn
      on dn.equipo_id = pu.equipo_id
     and dn.punto_id = pu.punto_id
     and dn.geocerca_id = p.geocerca_id
  ),
  con_prev as (
    select
      s.*,
      lag(s.fecha)     over w as prev_fecha,
      lag(s.dentro)    over w as prev_dentro,
      lag(s.apagado_pt) over w as prev_apagado,
      lag(s.ralenti_pt) over w as prev_ralenti,
      lag(s.viaje_pt)   over w as prev_viaje,
      lag(s.sin_reporte_pt) over w as prev_sin_reporte,
      lead(s.fecha)    over w as sig_fecha,
      lead(s.dentro)   over w as sig_dentro
    from serie s
    window w as (
      partition by s.geocerca_id, s.equipo_id
      order by s.fecha, s.punto_id
    )
  ),
  marcas as (
    select
      c.*,
      case when c.prev_fecha is null then null
           else extract(epoch from (c.fecha - c.prev_fecha)) end as dt_crudo,
      (c.prev_fecha is not null and c.prev_fecha = c.fecha) as es_duplicado,
      -- Hueco > 10 min desde un punto DENTRO hacia FUERA: cierra la visita.
      (c.dentro and c.sig_fecha is not null and not coalesce(c.sig_dentro, false)
        and extract(epoch from (c.sig_fecha - c.fecha)) > 600) as cierra_hueco,
      sum(case when c.dentro and c.prev_dentro is distinct from true then 1 else 0 end)
        over (partition by c.geocerca_id, c.equipo_id
              order by c.fecha, c.punto_id
              rows unbounded preceding) as visita_n
    from con_prev c
  ),
  filas as (
    select
      m.*,
      -- Segundos que aporta el tramo que termina en esta fila.
      case
        when m.prev_fecha is null then
          case when m.dentro_inicio
                and extract(epoch from (m.fecha - m.inicio_serie)) <= 600
               then extract(epoch from (m.fecha - m.inicio_serie))
               else 0::double precision end
        when m.es_duplicado then 0::double precision
        when coalesce(m.dt_crudo, 0) > 600 then 0::double precision
        else m.dt_crudo
      end as seg,
      -- Segundos SIN posiciones dentro de la visita (hueco > 10 min).
      case
        when m.prev_fecha is null then
          case when m.dentro_inicio
                and extract(epoch from (m.fecha - m.inicio_serie)) > 600
               then extract(epoch from (m.fecha - m.inicio_serie))
               else 0::double precision end
        when m.es_duplicado then 0::double precision
        when m.dentro and coalesce(m.dt_crudo, 0) > 600 then m.dt_crudo
        else 0::double precision
      end as seg_sin,
      case
        when m.sig_fecha is null and m.dentro and m.visita_n > 0
         and p_hasta is not null
         and extract(epoch from (p_hasta - m.fecha)) <= 600
        then greatest(extract(epoch from (p_hasta - m.fecha)), 0)
        else 0::double precision
      end as seg_abierto,
      case
        when m.sig_fecha is null and m.dentro and m.visita_n > 0
         and p_hasta is not null
         and extract(epoch from (p_hasta - m.fecha)) > 600
        then greatest(extract(epoch from (p_hasta - m.fecha)), 0)
        else 0::double precision
      end as seg_abierto_sin,
      case
        when m.visita_n > 0
         and ((m.dentro and coalesce(m.prev_dentro, m.dentro_inicio))
              or m.prev_dentro = true) then true
        when m.visita_n = 0 and m.dentro_inicio
         and m.prev_fecha is null and not m.dentro then true
        else false
      end as pertenece,
      -- Estado del tramo = estado del punto donde EMPIEZA (como Zonar); la
      -- cola "en curso" hasta p_hasta usa el estado del último punto.
      case
        when m.prev_fecha is null then coalesce(m.apagado_base, m.apagado_pt)
        when m.prev_dentro then coalesce(m.prev_apagado, m.apagado_pt)
        else coalesce(m.apagado_base, m.apagado_pt)
      end as tramo_apagado,
      case
        when m.prev_fecha is null then coalesce(m.ralenti_base, m.ralenti_pt)
        when m.prev_dentro then coalesce(m.prev_ralenti, m.ralenti_pt)
        else coalesce(m.ralenti_base, m.ralenti_pt)
      end as tramo_ralenti,
      case
        when m.prev_fecha is null then coalesce(m.viaje_base, m.viaje_pt)
        when m.prev_dentro then coalesce(m.prev_viaje, m.viaje_pt)
        else coalesce(m.viaje_base, m.viaje_pt)
      end as tramo_viaje,
      case
        when m.prev_fecha is null then coalesce(m.sin_reporte_base, m.sin_reporte_pt)
        when m.prev_dentro then coalesce(m.prev_sin_reporte, m.sin_reporte_pt)
        else coalesce(m.sin_reporte_base, m.sin_reporte_pt)
      end as tramo_sin_reporte
    from marcas m
  ),
  visitas as (
    select
      f.geocerca_id,
      f.geocerca,
      f.division,
      f.equipo_id,
      f.visita_n,
      case
        when bool_or(f.prev_fecha is null and f.dentro_inicio)
          then min(f.inicio_serie)
        else min(f.fecha) filter (where f.dentro)
      end as entrada,
      case
        when min(f.visita_n) = 0 then max(f.fecha)
        else coalesce(
          min(f.fecha) filter (
            where not f.dentro and f.prev_dentro and coalesce(f.dt_crudo, 0) <= 600),
          max(f.fecha) filter (where f.cierra_hueco),
          p_hasta
        )
      end as salida,
      (min(f.visita_n) > 0
        and min(f.fecha) filter (
              where not f.dentro and f.prev_dentro and coalesce(f.dt_crudo, 0) <= 600
            ) is null
        and max(f.fecha) filter (where f.cierra_hueco) is null) as abierta,
      coalesce(sum(case
        when f.tramo_apagado and f.pertenece then f.seg else 0 end), 0)
      + coalesce(sum(case when f.apagado_pt then f.seg_abierto else 0 end), 0)
        as apagado_segundos,
      coalesce(sum(case
        when f.tramo_ralenti and f.pertenece then f.seg else 0 end), 0)
      + coalesce(sum(case when f.ralenti_pt then f.seg_abierto else 0 end), 0)
        as ralenti_segundos,
      coalesce(sum(case
        when f.tramo_viaje and f.pertenece then f.seg else 0 end), 0)
      + coalesce(sum(case when f.viaje_pt then f.seg_abierto else 0 end), 0)
        as viaje_segundos,
      -- Sin reporte = huecos dentro de la visita + tramos con estado
      -- desconocido + cola abierta sin estado. Nunca se suma como apagado.
      coalesce(sum(case when f.pertenece then f.seg_sin else 0 end), 0)
      + coalesce(sum(f.seg_abierto_sin), 0)
      + coalesce(sum(case
          when f.tramo_sin_reporte and f.pertenece then f.seg else 0 end), 0)
      + coalesce(sum(case when f.sin_reporte_pt then f.seg_abierto else 0 end), 0)
        as sin_reporte_segundos,
      round(avg(f.velocidad_kmh) filter (
        where f.dentro and not f.es_duplicado and f.velocidad_kmh is not null), 1)
        as velocidad_promedio_kmh,
      max(f.velocidad_kmh) filter (where f.dentro and not f.es_duplicado)
        as velocidad_max_kmh,
      count(*) filter (
        where f.dentro and not f.es_duplicado and f.velocidad_kmh is not null)
        as puntos_velocidad
    from filas f
    where (f.visita_n > 0 and (f.dentro or f.prev_dentro = true))
       or (f.visita_n = 0 and f.dentro_inicio
           and f.prev_fecha is null and not f.dentro)
    group by f.geocerca_id, f.geocerca, f.division, f.equipo_id, f.visita_n
  ),
  emitidas as (
    select
      v.equipo_id, v.geocerca, v.division, v.entrada, v.salida,
      case when v.salida is not null
           then extract(epoch from (v.salida - v.entrada))::integer
      end as duracion_segundos,
      coalesce(v.apagado_segundos, 0)::integer  as apagado_segundos,
      coalesce(v.ralenti_segundos, 0)::integer  as ralenti_segundos,
      coalesce(v.viaje_segundos, 0)::integer    as viaje_segundos,
      coalesce(v.sin_reporte_segundos, 0)::integer as sin_reporte_segundos,
      v.abierta,
      v.velocidad_promedio_kmh,
      (coalesce(v.velocidad_promedio_kmh, 0) >= 20
        and coalesce(v.viaje_segundos, 0) >= 0.7 * greatest(
              coalesce(extract(epoch from (v.salida - v.entrada)), 0), 0)
      ) as de_paso
    from visitas v
  ),
  unidades as (
    select distinct on (p.equipo_id) p.equipo_id, p.unidad
    from puntos p
    order by p.equipo_id, p.fecha desc, p.punto_id desc
  )
  select
    (e.entrada at time zone 'America/Lima')::date as dia,
    e.equipo_id                                    as placa,
    coalesce(u.unidad, e.equipo_id)                as unidad,
    e.geocerca,
    e.division,
    e.entrada,
    e.salida,
    e.duracion_segundos,
    e.apagado_segundos,
    e.ralenti_segundos,
    e.viaje_segundos,
    e.sin_reporte_segundos,
    e.abierta,
    (p_desde is not null and e.entrada = p_desde)  as continua_dia_anterior,
    e.velocidad_promedio_kmh,
    e.de_paso
  from emitidas e
  left join unidades u on u.equipo_id = e.equipo_id
  where (coalesce(p_incluir_paso, false) or not e.de_paso)
  order by e.entrada asc nulls last, e.geocerca, e.equipo_id
  offset greatest(coalesce(p_offset, 0), 0)
  limit least(greatest(coalesce(p_limite, 1000), 1), 1000);
$$;

revoke all on function public.agrotrack_hunter_visitas_geocerca_flota(uuid, timestamptz, timestamptz, text, text, integer, integer, boolean) from public, anon;
grant execute on function public.agrotrack_hunter_visitas_geocerca_flota(uuid, timestamptz, timestamptz, text, text, integer, integer, boolean)
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4) Periodo real con posiciones Hunter (para precargar el selector de fecha
--    de las tarjetas de geocercas; Zonar usa agrotrack_periodo_flota).
-- ---------------------------------------------------------------------------
drop function if exists public.agrotrack_hunter_periodo(uuid);

create function public.agrotrack_hunter_periodo(p_empresa_id uuid)
returns table (desde timestamptz, hasta timestamptz)
language sql
stable
security definer
set search_path = public, extensions, pg_catalog, pg_temp
as $$
  select min(p.fecha) as desde, max(p.fecha) as hasta
  from public.agrotrack_hunter_posiciones p
  where (select public.onboarding_es_miembro(p_empresa_id))
    and p.empresa_id = p_empresa_id;
$$;

revoke all on function public.agrotrack_hunter_periodo(uuid) from public, anon;
grant execute on function public.agrotrack_hunter_periodo(uuid)
  to anon, authenticated, service_role;
