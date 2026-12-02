-- ============================================================================
-- Agrilux · Visitas de paso: no contar el tránsito como visita al lote
-- 02/12/2026 · Idempotente · NO toca geometrías ni borra datos
--
-- Contexto (revisión con Carlos del 01/12/2026): el recorte de geocercas se
-- revirtió porque la franja quitada era área de trabajo. Los caminos son fijos
-- (~20 m) y los campos cambian; por eso el ruido de "visitas" no se corrige en
-- el polígono sino en el motor de visitas.
--
-- Qué hace:
--   1) agrotrack_visitas_geocerca_calc calcula, por visita, la velocidad
--      promedio/máxima de las posiciones DENTRO del polígono.
--   2) Marca de_paso = velocidad promedio >= 20 km/h y >= 70 % de la visita
--      en movimiento (>5 km/h). Con noviembre: 48,9 % de las visitas y solo
--      9,4 % de las horas; las visitas largas de trabajo casi nunca promedian
--      20 km/h (4,8 %).
--   3) Las filas se siguen guardando; los reportes las excluyen por defecto
--      (p_incluir_paso = true las muestra para auditar).
--
-- Requisitos: agrotrack-geocercas-reportes.sql, agrotrack-visitas-diarias.sql,
--             agrotrack-reporte-lotes-permanencias.sql y
--             agrotrack-visitas-rango-exacto.sql ya desplegados.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1) Columnas nuevas en la tabla de visitas guardadas
-- ----------------------------------------------------------------------------
alter table if exists public.agrotrack_visitas_dia
  add column if not exists velocidad_promedio_kmh numeric,
  add column if not exists velocidad_max_kmh      numeric,
  add column if not exists puntos_velocidad       integer,
  add column if not exists de_paso                boolean not null default false;

create index if not exists agrotrack_visitas_dia_paso_idx
  on public.agrotrack_visitas_dia (empresa_id, dia) where de_paso;

-- ----------------------------------------------------------------------------
-- 2) Motor de visitas (agrotrack-geocercas-reportes.sql §4)
-- ----------------------------------------------------------------------------

drop function if exists public.agrotrack_visitas_geocerca_calc(uuid, timestamptz, timestamptz, text, text);

create function public.agrotrack_visitas_geocerca_calc(
  p_empresa_id uuid,
  p_desde      timestamptz default null,
  p_hasta      timestamptz default null,
  p_placa      text        default null,
  p_geocerca   text        default null
)
returns table (
  placa             text,
  geocerca          text,
  entrada           timestamptz,
  salida            timestamptz,
  duracion_segundos     integer,
  apagado_segundos      integer,
  ralenti_segundos      integer,
  viaje_segundos        integer,
  sin_reporte_segundos  integer,
  abierta               boolean,
  -- 02/12/2026: velocidad y clasificación de "visita de paso" (ver §4.c).
  -- El polígono NO se toca: los lotes mantienen toda su área de trabajo.
  velocidad_promedio_kmh numeric,
  velocidad_max_kmh      numeric,
  puntos_velocidad       integer,
  de_paso                boolean
)
language sql
stable
as $$
-- 18/11/2026: se consulta la geometría INDEXADA directamente (GIST en
  -- agrotrack_posiciones.geom y agrotrack_geocercas_subdiv.geom) en vez de
  -- reconstruir ST_MakePoint y volver a convertir el GeoJSON en cada llamada.
  -- Con ~1.100 puntos/día una placa tardaba 19 s y superaba el límite de 8 s
  -- de Supabase. El lateral con GIST devuelve solo los fragmentos que
  -- contienen cada punto; se agrupa por geocerca para no duplicar visitas en
  -- las fronteras internas de ST_Subdivide.
  with puntos as materialized (
    select p.id, p.placa, p.fecha, p.secuencia, p.latitud, p.longitud,
           p.velocidad, p.evento, p.geom
    from public.agrotrack_posiciones p
    where p.empresa_id = p_empresa_id
      and (p_placa is null or p.placa = p_placa)
      and p.fecha >= coalesce(p_desde, '-infinity'::timestamptz)
      and p.fecha <= coalesce(p_hasta, 'infinity'::timestamptz)
      and p.geom is not null
  ),
  -- Última posición de cada placa ANTES de abrir el rango: de ahí sale si ya
  -- estaba dentro (entrada continuada) y con qué estado de motor abría.
  antes as materialized (
    select distinct on (p.placa)
      p.placa, p.fecha, p.latitud, p.longitud, p.velocidad, p.evento, p.geom
    from public.agrotrack_posiciones p
    where p.empresa_id = p_empresa_id
      and (p_placa is null or p.placa = p_placa)
      and p_desde is not null
      and p.fecha < p_desde
      and p.geom is not null
    order by p.placa, p.fecha desc, coalesce(p.secuencia, 0) desc, p.id desc
  ),
  dentro_antes as materialized (
    select
      a.placa,
      s.geocerca_id,
      s.nombre,
      -- Estado del último punto DENTRO con el que se abre el rango (mismo
      -- criterio de encendido/viaje que el resto del archivo).
      (not (lower(coalesce(a.evento, '')) like '%estacionad%'
         or lower(coalesce(a.evento, '')) like '%apagad%'))          as encendido_base,
      (not (lower(coalesce(a.evento, '')) like '%estacionad%'
         or lower(coalesce(a.evento, '')) like '%apagad%'))
        and coalesce(a.velocidad, 0) > 5                            as viaje_base
    from antes a
    join lateral (
      select s.geocerca_id, btrim(s.nombre) as nombre
      from public.agrotrack_geocercas_subdiv s
      where s.empresa_id = p_empresa_id
        and s.activa is true
        and s.incluir_reportes
        and (p_geocerca is null
          or lower(btrim(s.nombre)) = lower(btrim(p_geocerca)))
        and extensions.ST_Contains(s.geom, a.geom)
      group by s.geocerca_id, btrim(s.nombre)
    ) s on true
  ),
  dentro as materialized (
    select
      d.geocerca_id, d.nombre, p.id as punto_id, p.placa, p.fecha,
      p.secuencia, p.velocidad, p.evento
    from puntos p
    join lateral (
      select s.geocerca_id, btrim(s.nombre) as nombre
      from public.agrotrack_geocercas_subdiv s
      where s.empresa_id = p_empresa_id
        and s.activa is true
        and s.incluir_reportes
        and (p_geocerca is null
          or lower(btrim(s.nombre)) = lower(btrim(p_geocerca)))
        and extensions.ST_Contains(s.geom, p.geom)
      group by s.geocerca_id, btrim(s.nombre)
    ) d on true
  ),
  -- Pares (placa, polígono) del reporte: con posiciones dentro del rango o
  -- que ya estaban dentro al abrirlo.
  claves as (
    select distinct d.placa, d.geocerca_id, d.nombre from dentro d
    union
    select da.placa, da.geocerca_id, da.nombre from dentro_antes da
  ),
  pares as (
    select
      c.placa,
      c.geocerca_id,
      c.nombre,
      (da.placa is not null)                          as dentro_inicio,
      da.encendido_base,
      da.viaje_base,
      -- Arranque de la serie de estados: en la entrada real o, si la unidad
      -- ya estaba dentro, en el propio p_desde.
      case
        when da.placa is not null then p_desde
        else dmin.primera_dentro
      end                                             as inicio_serie
    from claves c
    left join dentro_antes da
      on da.placa = c.placa and da.geocerca_id = c.geocerca_id
    left join (
      select placa, geocerca_id, min(fecha) as primera_dentro
      from dentro
      group by placa, geocerca_id
    ) dmin
      on dmin.placa = c.placa and dmin.geocerca_id = c.geocerca_id
  ),
  -- Secuencia COMPLETA de posiciones de la placa desde la entrada (las de
  -- FUERA también hacen falta: son las que permiten ver cuándo salió).
  serie as (
    select
      p.geocerca_id, p.nombre as geocerca, p.placa,
      p.dentro_inicio, p.encendido_base, p.viaje_base, p.inicio_serie,
      pu.id as punto_id, pu.fecha, coalesce(pu.secuencia, 0) as secuencia,
      pu.velocidad, pu.evento,
      (dn.punto_id is not null)                       as dentro,
      (not (lower(coalesce(pu.evento, '')) like '%estacionad%'
         or lower(coalesce(pu.evento, '')) like '%apagad%')) as encendido,
      (not (lower(coalesce(pu.evento, '')) like '%estacionad%'
         or lower(coalesce(pu.evento, '')) like '%apagad%'))
        and coalesce(pu.velocidad, 0) > 5             as es_viaje
    from pares p
    join puntos pu
      on pu.placa = p.placa
     and pu.fecha >= p.inicio_serie
    left join dentro dn
      on dn.punto_id = pu.id and dn.geocerca_id = p.geocerca_id
  ),
  con_prev as (
    select
      s.*,
      lag(s.fecha)     over w as prev_fecha,
      lag(s.dentro)    over w as prev_dentro,
      lag(s.secuencia) over w as prev_sec,
      lag(s.encendido) over w as prev_encendido,
      lag(s.es_viaje)  over w as prev_es_viaje,
      -- El sucesor decide si la visita se cierra o sigue abierta.
      lead(s.fecha)    over w as sig_fecha,
      lead(s.dentro)   over w as sig_dentro
    from serie s
    window w as (
      partition by s.geocerca_id, s.placa
      order by s.fecha, s.secuencia, s.punto_id
    )
  ),
  marcas as (
    select
      c.*,
      case
        when c.prev_fecha is null then null
        else extract(epoch from (c.fecha - c.prev_fecha))
      end as dt_crudo,
      (c.prev_fecha is not null
        and c.prev_fecha = c.fecha
        and c.secuencia = c.prev_sec)                as es_duplicado,
      -- Hueco > 10 min desde un punto DENTRO hacia FUERA: ahí se cierra la
      -- visita (no hay evidencia de que siguió dentro). Si el siguiente punto
      -- sigue DENTRO de la misma geocerca, la visita continúa y el hueco se
      -- registra como "sin reporte" (obs. 1/12/2026 del Ing. Carlos: el hueco
      -- 01:45→05:38 sin datos no debe perderse ni inventar un estado).
      (c.dentro
        and c.sig_fecha is not null
        and not coalesce(c.sig_dentro, false)
        and extract(epoch from (c.sig_fecha - c.fecha)) > 600) as cierra_hueco,
      -- Cada transición hacia dentro abre una visita. Un hueco > 10 min ya
      -- DENTRO de la misma geocerca no abre visita nueva: se continúa la misma
      -- (antes lo hacía y salían dos visitas con las horas del hueco perdidas).
      sum(case
            when c.dentro and c.prev_dentro is distinct from true
            then 1 else 0
          end)
        over (partition by c.geocerca_id, c.placa
              order by c.fecha, c.secuencia, c.punto_id
              rows unbounded preceding)              as visita_n
    from con_prev c
  ),
  filas as (
    select
      m.*,
      -- Segundos que aporta el tramo que termina en esta fila.
      case
        when m.prev_fecha is null then
          -- Primera fila de la serie: la continuación desde p_desde solo
          -- conserva el estado base si el primer reporte llega en ≤10 min;
          -- si tarda más, ese tiempo queda como "sin reporte" (no hay datos).
          case when m.dentro_inicio
                and extract(epoch from (m.fecha - m.inicio_serie)) <= 600
               then extract(epoch from (m.fecha - m.inicio_serie))
               else 0::double precision end
        when m.es_duplicado then 0::double precision
        when coalesce(m.dt_crudo, 0) > 600 then 0::double precision
        else m.dt_crudo
      end as seg,
      -- Segundos SIN posiciones reportadas dentro de la visita: el hueco > 10
      -- min entre dos puntos dentro de la misma geocerca (antes la visita se
      -- cerraba y estas horas no aparecían en NINGUNA columna de la tabla).
      -- Solo los tramos que terminan en un punto DENTRO: el hueco que va
      -- hacia un punto fuera queda fuera de la visita (la salida se cierra en
      -- el último punto dentro), para no sumar más allá de la duración.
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
      -- Cierre "en curso": el último punto dentro lleva el tiempo hasta
      -- p_hasta solo si son ≤10 min (mismo criterio que cualquier tramo).
      case
        when m.sig_fecha is null and m.dentro and m.visita_n > 0
         and p_hasta is not null
         and extract(epoch from (p_hasta - m.fecha)) <= 600
        then greatest(extract(epoch from (p_hasta - m.fecha)), 0)
        else 0::double precision
      end as seg_abierto,
      -- Lo que falte hasta el cierre del día es "sin reporte": antes este
      -- tiempo se atribuía al estado del último punto y una visita abierta
      -- acumulaba hasta 18 h de "apagado"/"viajando" sin una sola posición.
      case
        when m.sig_fecha is null and m.dentro and m.visita_n > 0
         and p_hasta is not null
         and extract(epoch from (p_hasta - m.fecha)) > 600
        then greatest(extract(epoch from (p_hasta - m.fecha)), 0)
        else 0::double precision
      end as seg_abierto_sin,
      -- ¿Este tramo pertenece a la visita?
      --   * punto dentro con el anterior también dentro (o estado inicial
      --     dentro al abrir el rango);
      --   * el punto fuera que cierra la visita (hasta ahí estuvo dentro);
      --   * la primera fila fuera de una visita continuada sin puntos dentro.
      case
        when m.visita_n > 0
         and ((m.dentro and coalesce(m.prev_dentro, m.dentro_inicio))
              or m.prev_dentro = true) then true
        when m.visita_n = 0 and m.dentro_inicio
         and m.prev_fecha is null and not m.dentro then true
        else false
      end as pertenece,
      -- Estado del tramo = estado del ÚLTIMO punto dentro conocido (si el
      -- tramo cierra en un punto fuera, manda el anterior, que estaba dentro;
      -- si no hay puntos dentro en el rango, el estado con el que abría).
      -- 14/11/2026: el tramo toma el estado del punto donde EMPIEZA (como
      -- Zonar y como agrotrack_actividad_flota); la cola "en curso" hasta
      -- p_hasta usa el estado del último punto (ver seg_abierto abajo).
      case
        when m.prev_fecha is null then coalesce(m.encendido_base, m.encendido)
        when m.prev_dentro then coalesce(m.prev_encendido, m.encendido)
        else coalesce(m.encendido_base, m.encendido)
      end as tramo_encendido,
      case
        when m.prev_fecha is null then coalesce(m.viaje_base, m.es_viaje)
        when m.prev_dentro then coalesce(m.prev_es_viaje, m.es_viaje)
        else coalesce(m.viaje_base, m.es_viaje)
      end as tramo_viaje
    from marcas m
  ),
  visitas as (
    select
      f.geocerca_id,
      f.geocerca,
      f.placa,
      f.visita_n,
      -- ENTRADA: primera posición dentro, o p_desde si ya estaba dentro.
      case
        when bool_or(f.prev_fecha is null and f.dentro_inicio)
          then min(f.inicio_serie)
        else min(f.fecha) filter (where f.dentro)
      end as entrada,
      -- SALIDA: primer punto fuera con continuidad; si no, el último punto
      -- dentro cuando hubo un hueco; si no, sigue "en curso" hasta p_hasta.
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
        when not f.tramo_encendido and f.pertenece then f.seg else 0 end), 0)
      + coalesce(sum(case when not f.encendido then f.seg_abierto else 0 end), 0)
                                                            as apagado_segundos,
      coalesce(sum(case
        when f.tramo_encendido and not f.tramo_viaje and f.pertenece then f.seg else 0 end), 0)
      + coalesce(sum(case when f.encendido and not f.es_viaje then f.seg_abierto else 0 end), 0)
                                                            as ralenti_segundos,
      coalesce(sum(case
        when f.tramo_viaje and f.pertenece then f.seg else 0 end), 0)
      + coalesce(sum(case when f.es_viaje then f.seg_abierto else 0 end), 0)
                                                            as viaje_segundos,
      -- Tiempo de la visita sin posiciones reportadas (huecos > 10 min dentro
      -- del polígono y la cola de una visita abierta). Nunca es actividad
      -- medida: apagado + ralentí + viajando + sin reporte = duración.
      coalesce(sum(case when f.pertenece then f.seg_sin else 0 end), 0)
      + coalesce(sum(f.seg_abierto_sin), 0)
                                                            as sin_reporte_segundos,
      -- 02/12/2026: velocidad de las posiciones DENTRO del polígono durante la
      -- visita. Sirve para separar el trabajo del simple tránsito sin cambiar
      -- la geometría del lote (pedido de Carlos: los caminos ya están
      -- definidos y el área recortada es área que las máquinas trabajan).
      round(avg(f.velocidad) filter (
        where f.dentro and not f.es_duplicado and f.velocidad is not null), 1)
                                                            as velocidad_promedio_kmh,
      max(f.velocidad) filter (where f.dentro and not f.es_duplicado)
                                                            as velocidad_max_kmh,
      count(*) filter (
        where f.dentro and not f.es_duplicado and f.velocidad is not null)
                                                            as puntos_velocidad
    from filas f
    where f.visita_n > 0
      and (f.dentro or f.prev_dentro = true)   -- cierra la visita recién abierta
       or (f.visita_n = 0 and f.dentro_inicio
           and f.prev_fecha is null and not f.dentro)
    group by f.geocerca_id, f.geocerca, f.placa, f.visita_n
  ),
  emitidas as (
    select
      v.placa, v.geocerca, v.entrada, v.salida,
      case when v.salida is not null
           then extract(epoch from (v.salida - v.entrada))::integer
      end as duracion_segundos,
      coalesce(v.apagado_segundos, 0)::integer  as apagado_segundos,
      coalesce(v.ralenti_segundos, 0)::integer  as ralenti_segundos,
      coalesce(v.viaje_segundos, 0)::integer    as viaje_segundos,
      coalesce(v.sin_reporte_segundos, 0)::integer as sin_reporte_segundos,
      v.abierta,
      v.velocidad_promedio_kmh,
      v.velocidad_max_kmh,
      v.puntos_velocidad,
      -- 02/12/2026 — "visita de paso": la unidad atravesó el polígono sin
      -- trabajar. Criterio: velocidad promedio >= 20 km/h y al menos 70 % de
      -- la visita en movimiento (>5 km/h). Medido con noviembre: marca el
      -- 48,9 % de las visitas pero solo el 9,4 % de las horas; las visitas
      -- largas de trabajo casi nunca promedian 20 km/h (4,8 %).
      -- Es una COLUMNA, no un borrado: la fila sigue guardada y se puede
      -- auditar o volver a incluir.
      (coalesce(v.velocidad_promedio_kmh, 0) >= 20
        and coalesce(v.viaje_segundos, 0) >= 0.7 * greatest(
              coalesce(extract(epoch from (v.salida - v.entrada)), 0), 0)
      ) as de_paso
    from visitas v
    -- Aquí NO se emite nada más: una unidad que ya estaba dentro al abrir
    -- p_desde pero no reportó NADA en el rango no genera visita. Sin
    -- posiciones en el rango no hay evidencia de que siguió en el polígono
    -- (un rastreador apagado dentro de un lote la inventaría todos los
    -- días); sí la genera en cuanto reporta aunque sea una vez, y ahí la
    -- entrada se recorta en p_desde (continuación) como en el resto.
  )
  select
    e.placa                as placa,
    e.geocerca             as geocerca,
    e.entrada              as entrada,
    e.salida               as salida,
    e.duracion_segundos    as duracion_segundos,
    e.apagado_segundos     as apagado_segundos,
    e.ralenti_segundos     as ralenti_segundos,
    e.viaje_segundos       as viaje_segundos,
    e.sin_reporte_segundos as sin_reporte_segundos,
    e.abierta              as abierta,
    e.velocidad_promedio_kmh as velocidad_promedio_kmh,
    e.velocidad_max_kmh      as velocidad_max_kmh,
    e.puntos_velocidad       as puntos_velocidad,
    e.de_paso                as de_paso
  from emitidas e
  -- Pedido: orden de salida por la fecha/hora de entrada.
  order by e.entrada asc nulls last, e.geocerca, e.placa;
$$;


revoke all on function public.agrotrack_visitas_geocerca_calc(uuid, timestamptz, timestamptz, text, text) from public, anon, authenticated;
grant execute on function public.agrotrack_visitas_geocerca_calc(uuid, timestamptz, timestamptz, text, text) to service_role;

drop function if exists public.agrotrack_visitas_geocerca_flota(uuid, timestamptz, timestamptz, text, text);

create function public.agrotrack_visitas_geocerca_flota(
  p_empresa_id uuid,
  p_desde      timestamptz default null,
  p_hasta      timestamptz default null,
  p_placa      text        default null,
  p_geocerca   text        default null
)
returns table (
  placa               text,
  geocerca            text,
  entrada             timestamptz,
  salida              timestamptz,
  duracion_segundos   integer,
  apagado_segundos    integer,
  ralenti_segundos    integer,
  viaje_segundos      integer,
  sin_reporte_segundos integer,
  abierta             boolean,
  velocidad_promedio_kmh numeric,
  velocidad_max_kmh      numeric,
  puntos_velocidad       integer,
  de_paso                boolean
)
language sql
stable
security definer
set search_path = public, extensions, pg_catalog, pg_temp
as $$
  select c.*
  from public.agrotrack_visitas_geocerca_calc(p_empresa_id, p_desde, p_hasta, p_placa, p_geocerca) c
  where (select public.onboarding_es_miembro(p_empresa_id));
$$;

grant execute on function public.agrotrack_visitas_geocerca_flota(uuid, timestamptz, timestamptz, text, text)
  to anon, authenticated, service_role;


-- ----------------------------------------------------------------------------
-- 3) Cálculo diario y lecturas (agrotrack-visitas-diarias.sql)
-- ----------------------------------------------------------------------------

drop function if exists public.agrotrack_visitas_dia_calcular_interno(uuid, date, text);

create function public.agrotrack_visitas_dia_calcular_interno(
  p_empresa_id uuid,
  p_dia        date,
  p_placa      text default null
)
returns integer
language plpgsql
security definer
set search_path = public, extensions, pg_catalog, pg_temp
as $$
declare
  v_desde timestamptz := (p_dia::timestamp) at time zone 'America/Lima';
  v_hasta timestamptz := ((p_dia + 1)::timestamp) at time zone 'America/Lima' - interval '1 second';
  v_n     integer := 0;
begin
  if p_empresa_id is null or p_dia is null then
    raise exception 'agrotrack_visitas_dia: empresa y día son obligatorios';
  end if;

  delete from public.agrotrack_visitas_dia v
   where v.empresa_id = p_empresa_id
     and v.dia = p_dia
     and (p_placa is null or v.placa = p_placa);

  insert into public.agrotrack_visitas_dia
    (empresa_id, dia, placa, geocerca, entrada, salida, duracion_segundos,
     apagado_segundos, ralenti_segundos, viaje_segundos, sin_reporte_segundos,
     abierta, continua_dia_anterior, velocidad_promedio_kmh, velocidad_max_kmh,
     puntos_velocidad, de_paso)
  select
    p_empresa_id, p_dia, c.placa, c.geocerca, c.entrada, c.salida,
    c.duracion_segundos,
    coalesce(c.apagado_segundos, 0), coalesce(c.ralenti_segundos, 0), coalesce(c.viaje_segundos, 0),
    coalesce(c.sin_reporte_segundos, 0),
    coalesce(c.abierta, false),
    (c.entrada = v_desde),
    c.velocidad_promedio_kmh, c.velocidad_max_kmh, c.puntos_velocidad,
    coalesce(c.de_paso, false)
  from public.agrotrack_visitas_geocerca_calc(p_empresa_id, v_desde, v_hasta, p_placa, null) c
  where c.entrada is not null
    and c.placa is not null
    and c.geocerca is not null;
  get diagnostics v_n = row_count;

  -- Estado por placa: TODAS las que reportaron ese día (aunque no hayan
  -- entrado a ninguna geocerca) quedan marcadas como calculadas.
  delete from public.agrotrack_visitas_dia_estado e
   where e.empresa_id = p_empresa_id
     and e.dia = p_dia
     and (p_placa is null or e.placa = p_placa);

  insert into public.agrotrack_visitas_dia_estado
    (empresa_id, dia, placa, posiciones, ultima_carga, visitas, calculado_en)
  select
    p_empresa_id, p_dia, p.placa, count(*)::integer, max(p.created_at),
    (select count(*) from public.agrotrack_visitas_dia v
      where v.empresa_id = p_empresa_id and v.dia = p_dia and v.placa = p.placa)::integer,
    now()
  from public.agrotrack_posiciones p
  where p.empresa_id = p_empresa_id
    and p.fecha >= v_desde
    and p.fecha <= v_hasta
    and (p_placa is null or p.placa = p_placa)
  group by p.placa;

  return v_n;
end;
$$;

revoke all on function public.agrotrack_visitas_dia_calcular_interno(uuid, date, text) from public, anon, authenticated;
grant execute on function public.agrotrack_visitas_dia_calcular_interno(uuid, date, text) to service_role;

drop function if exists public.agrotrack_visitas_dia_flota(uuid, date, date, text, text, integer, integer);
drop function if exists public.agrotrack_visitas_dia_flota(uuid, date, date, text, text, integer, integer, boolean);

create function public.agrotrack_visitas_dia_flota(
  p_empresa_id uuid,
  p_desde_dia  date,
  p_hasta_dia  date,
  p_placa      text    default null,
  p_geocerca   text    default null,
  p_offset     integer default 0,
  p_limite     integer default 1000,
  -- 02/12/2026: por defecto NO se muestran las visitas de paso (tránsito).
  -- Se guardan igual en la tabla; con true se incluyen para auditar.
  p_incluir_paso boolean default false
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
set search_path = public, pg_catalog, pg_temp
as $$
  -- 18/11/2026: antes se escaneaban TODAS las posiciones del rango con
  -- DISTINCT ON para sacar la descripción de cada placa (~72 buffers por
  -- fila devuelta, 4-7 s por página). Ahora solo se buscan las ~40 placas
  -- que tienen visitas, por índice (empresa_id, placa, fecha), y las
  -- geocercas se convierten una sola vez en vez de con un JOIN LATERAL por
  -- fila. Misma salida, lectura en milisegundos.
  with placas as (
    select distinct v.placa
    from public.agrotrack_visitas_dia v
    where v.empresa_id = p_empresa_id
      and v.dia between p_desde_dia and p_hasta_dia
      and (p_placa is null or v.placa = p_placa)
  ),
  unidades as (
    select pl.placa, u.unidad
    from placas pl
    left join lateral (
      select p.unidad from public.agrotrack_posiciones p
      where p.empresa_id = p_empresa_id
        and p.placa = pl.placa
        and p.fecha >= (p_desde_dia::timestamp) at time zone 'America/Lima'
        and p.fecha <  ((p_hasta_dia + 1)::timestamp) at time zone 'America/Lima'
      order by p.fecha desc
      limit 1
    ) u on true
  ),
  geos as (
    select distinct on (btrim(g.nombre)) btrim(g.nombre) as nombre, g.division
    from public.agrotrack_geocercas_reportes g
    where g.empresa_id = p_empresa_id
    order by btrim(g.nombre), g.activa desc, g.id
  )
  select v.dia, v.placa, coalesce(u.unidad, v.placa), v.geocerca, g.division,
         v.entrada, v.salida, v.duracion_segundos, v.apagado_segundos,
         v.ralenti_segundos, v.viaje_segundos, v.sin_reporte_segundos,
         v.abierta, v.continua_dia_anterior,
         v.velocidad_promedio_kmh, v.de_paso
  from public.agrotrack_visitas_dia v
  left join unidades u on u.placa = v.placa
  left join geos g on btrim(v.geocerca) = g.nombre
  where (select public.onboarding_es_miembro(p_empresa_id))
    and v.empresa_id = p_empresa_id
    and v.dia between p_desde_dia and p_hasta_dia
    and (p_placa is null or v.placa = p_placa)
    and (p_geocerca is null or lower(btrim(v.geocerca)) = lower(btrim(p_geocerca)))
    and (coalesce(p_incluir_paso, false) or not v.de_paso)
  order by v.dia, v.entrada, v.placa, v.geocerca
  offset greatest(coalesce(p_offset, 0), 0)
  limit least(greatest(coalesce(p_limite, 1000), 1), 1000);
$$;

grant execute on function public.agrotrack_visitas_dia_flota(uuid, date, date, text, text, integer, integer, boolean)
  to authenticated, service_role;

drop function if exists public.agrotrack_tabla_geocercas_dia(uuid, date, date, text, text, integer, integer);
drop function if exists public.agrotrack_tabla_geocercas_dia(uuid, date, date, text, text, integer, integer, boolean);

create function public.agrotrack_tabla_geocercas_dia(
  p_empresa_id uuid,
  p_desde_dia  date,
  p_hasta_dia  date,
  p_placa      text    default null,
  p_geocerca   text    default null,
  p_offset     integer default 0,
  p_limite     integer default 1000,
  p_incluir_paso boolean default false
)
returns table (
  placa               text,
  geocerca            text,
  visitas             bigint,
  duracion_segundos   bigint,
  apagado_segundos    bigint,
  ralenti_segundos    bigint,
  viaje_segundos      bigint,
  sin_reporte_segundos bigint,
  primera_entrada     timestamptz,
  ultima_salida       timestamptz
)
language sql
stable
security definer
set search_path = public, pg_catalog, pg_temp
as $$
  select v.placa, v.geocerca,
         -- una visita partida por la medianoche cuenta una sola vez
         count(*) filter (where not v.continua_dia_anterior),
         coalesce(sum(v.duracion_segundos), 0)::bigint,
         coalesce(sum(v.apagado_segundos), 0)::bigint,
         coalesce(sum(v.ralenti_segundos), 0)::bigint,
         coalesce(sum(v.viaje_segundos), 0)::bigint,
         coalesce(sum(v.sin_reporte_segundos), 0)::bigint,
         min(v.entrada), max(v.salida)
  from public.agrotrack_visitas_dia v
  where (select public.onboarding_es_miembro(p_empresa_id))
    and v.empresa_id = p_empresa_id
    and v.dia between p_desde_dia and p_hasta_dia
    and (p_placa is null or v.placa = p_placa)
    and (p_geocerca is null or lower(btrim(v.geocerca)) = lower(btrim(p_geocerca)))
    and (coalesce(p_incluir_paso, false) or not v.de_paso)
  group by v.placa, v.geocerca
  order by v.placa, v.geocerca
  offset greatest(coalesce(p_offset, 0), 0)
  limit least(greatest(coalesce(p_limite, 1000), 1), 1000);
$$;

grant execute on function public.agrotrack_tabla_geocercas_dia(uuid, date, date, text, text, integer, integer, boolean)
  to authenticated, service_role;

drop function if exists public.agrotrack_lotes_desde_visitas(uuid, timestamptz, timestamptz, text, text[], integer);

create function public.agrotrack_lotes_desde_visitas(
  p_empresa_id uuid,
  p_desde      timestamptz,
  p_hasta      timestamptz,
  p_placa      text    default null,
  p_placas     text[]  default null,
  p_limite     integer default 200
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
  km_recorridos        numeric,
  puntos               bigint,
  vel_max_kmh          numeric,
  primera_visita       timestamptz,
  ultima_visita        timestamptz
)
language sql
stable
security definer
set search_path = public, pg_catalog, pg_temp
as $$
  with v as (
    select
      x.placa, x.geocerca, x.continua_dia_anterior, x.entrada,
      greatest(x.entrada, p_desde)                         as ini,
      least(coalesce(x.salida, x.entrada), p_hasta, now())        as fin,
      greatest(coalesce(x.duracion_segundos, 0), 1)        as dur,
      x.apagado_segundos, x.ralenti_segundos, x.viaje_segundos
    from public.agrotrack_visitas_dia x
    where (select public.onboarding_es_miembro(p_empresa_id))
      and x.empresa_id = p_empresa_id
      and x.dia between (p_desde at time zone 'America/Lima')::date
                    and (p_hasta at time zone 'America/Lima')::date
      and x.entrada <= p_hasta
      and coalesce(x.salida, x.entrada) >= p_desde
      and (p_placa  is null or x.placa = p_placa)
      and (p_placas is null or x.placa = any (p_placas))
      -- 02/12/2026: el tiempo de simple tránsito por el polígono no es tiempo
      -- trabajado en el lote (se sigue guardando, solo no se suma aquí).
      and not x.de_paso
  ),
  r as (
    select v.*,
           greatest(0, extract(epoch from (v.fin - v.ini)))::double precision as seg,
           least(1.0, greatest(0, extract(epoch from (v.fin - v.ini))) / v.dur) as f
    from v
  ),
  agg as (
    select
      r.geocerca,
      count(distinct r.placa)                                   as unidades,
      -- la parte "venía del día anterior" no es una visita nueva, salvo
      -- que sea la primera del rango pedido
      count(*) filter (where not r.continua_dia_anterior or r.entrada <= p_desde) as visitas,
      round(sum(r.seg))::bigint                                 as permanencia,
      round(sum(r.apagado_segundos * r.f))::bigint              as apagado,
      round(sum(r.ralenti_segundos * r.f))::bigint              as ralenti,
      round(sum(r.viaje_segundos   * r.f))::bigint              as viaje,
      min(r.ini)                                                as primera,
      max(r.fin)                                                as ultima
    from r
    where r.seg > 0
    group by r.geocerca
  )
  select
    g.id, a.geocerca, g.division, g.anexo, g.area_declarada,
    a.unidades, a.visitas, a.permanencia, a.apagado, a.ralenti, a.viaje,
    null::numeric, null::bigint, null::numeric, a.primera, a.ultima
  from agg a
  left join lateral (
    select g.id, g.division, g.anexo, g.area_declarada
    from public.agrotrack_geocercas g
    where g.empresa_id = p_empresa_id and btrim(g.nombre) = btrim(a.geocerca)
    order by g.activa desc
    limit 1
  ) g on true
  order by a.permanencia desc, a.geocerca
  limit greatest(coalesce(p_limite, 200), 1);
$$;

grant execute on function public.agrotrack_lotes_desde_visitas(uuid, timestamptz, timestamptz, text, text[], integer)
  to authenticated, service_role;


-- Vista de respaldo: se añaden visitas_paso / horas_paso al final.

create or replace view public.agrotrack_v_horas_maquina_dia
with (security_invoker = true) as
select
  v.empresa_id,
  v.dia,
  v.placa,
  v.geocerca,
  count(*) filter (where not v.continua_dia_anterior)      as visitas,
  round(sum(coalesce(v.duracion_segundos, 0)) / 3600.0, 2) as horas_total,
  round(sum(v.apagado_segundos) / 3600.0, 2)               as horas_apagado,
  round(sum(v.ralenti_segundos) / 3600.0, 2)               as horas_ralenti,
  round(sum(v.viaje_segundos) / 3600.0, 2)                 as horas_viajando,
  round(sum(v.sin_reporte_segundos) / 3600.0, 2)           as horas_sin_reporte,
  -- 02/12/2026: desglose de las visitas de paso (tránsito). La vista es el
  -- respaldo CRUDO: no filtra, solo deja ver cuánto del total es tránsito.
  -- (Columnas al final: CREATE OR REPLACE VIEW solo permite añadir al final.)
  count(*) filter (where not v.continua_dia_anterior and v.de_paso) as visitas_paso,
  round(sum(case when v.de_paso then coalesce(v.duracion_segundos, 0) else 0 end) / 3600.0, 2) as horas_paso
from public.agrotrack_visitas_dia v
group by v.empresa_id, v.dia, v.placa, v.geocerca;

grant select on public.agrotrack_v_horas_maquina_dia to authenticated;


-- ----------------------------------------------------------------------------
-- 4) Detalle de permanencias para Excel (agrotrack-reporte-lotes-permanencias.sql)
-- ----------------------------------------------------------------------------

drop function if exists public.agrotrack_permanencias_lote_excel(uuid, timestamptz, timestamptz, text, text[], integer, integer);

create function public.agrotrack_permanencias_lote_excel(
  p_empresa_id uuid,
  p_desde      timestamptz,
  p_hasta      timestamptz,
  p_placa      text    default null,
  p_placas     text[]  default null,
  p_offset     integer default 0,
  p_limite     integer default 1000
)
returns table (
  fecha_entrada          text,
  hora_entrada           text,
  grupo                  text,
  area_cod               text,
  placa                  text,
  nombre                 text,
  division               text,
  duracion_horas_decimal numeric
)
language sql
stable
security definer
set search_path = public, pg_catalog, pg_temp
as $$
  with recortadas as (
    select
      upper(btrim(v.placa))                              as placa,
      btrim(v.geocerca)                                  as nombre,
      greatest(v.entrada, p_desde)                       as ini,
      least(coalesce(v.salida, v.entrada), p_hasta)      as fin
    from public.agrotrack_visitas_dia v
    where (select public.onboarding_es_miembro(p_empresa_id))
      and v.empresa_id = p_empresa_id
      and v.dia between (p_desde at time zone 'America/Lima')::date
                    and (p_hasta at time zone 'America/Lima')::date
      and v.entrada <= p_hasta
      and coalesce(v.salida, v.entrada) >= p_desde
      -- 02/12/2026: las visitas de paso (tránsito) no son permanencia de
      -- trabajo en el lote; se excluyen del detalle sin borrarlas.
      and not v.de_paso
      and (p_placa is null or upper(btrim(v.placa)) = upper(btrim(p_placa)))
      and (
        p_placas is null
        or upper(btrim(v.placa)) = any (
          select upper(btrim(x)) from unnest(p_placas) as x
        )
      )
  ),
  permanencias as (
    select r.*,
           greatest(0, extract(epoch from (r.fin - r.ini)))::numeric as segundos
    from recortadas r
    where r.fin > r.ini
  ),
  placas as (
    select distinct p.placa from permanencias p
  ),
  grupos as (
    select upper(btrim(g.placa)) as placa,
           coalesce(nullif(btrim(g.grupo), ''), 'Sin grupo') as grupo
    from public.agrotrack_grupos_unidades g
    where g.empresa_id = p_empresa_id
  ),
  unidades as (
    select pl.placa,
           coalesce(
             nullif(btrim(v.area), ''),
             nullif(btrim(split_part(pos.unidad, '/', 2)), ''),
             'Sin área'
           ) as area_cod
    from placas pl
    left join public.agrotrack_vehiculos v
      on v.empresa_id = p_empresa_id
     and upper(btrim(v.placa)) = pl.placa
    left join lateral (
      select p.unidad
      from public.agrotrack_posiciones p
      where p.empresa_id = p_empresa_id
        -- pl.placa ya viene normalizada desde agrotrack_visitas_dia; comparar
        -- directo mantiene el índice (empresa_id, placa, fecha).
        and p.placa = pl.placa
        and p.fecha >= p_desde
        and p.fecha <= p_hasta
      order by p.fecha desc
      limit 1
    ) pos on true
  ),
  geos as (
    select distinct on (btrim(g.nombre))
           btrim(g.nombre) as nombre,
           public.agrotrack_normalizar_division(g.division, g.nombre) as division
    from public.agrotrack_geocercas g
    where g.empresa_id = p_empresa_id
    order by btrim(g.nombre), g.activa desc, g.id
  )
  select
    to_char(p.ini at time zone 'America/Lima', 'YYYY-MM-DD') as fecha_entrada,
    to_char(p.ini at time zone 'America/Lima', 'HH24:MI')    as hora_entrada,
    coalesce(g.grupo, 'Sin grupo')                           as grupo,
    coalesce(u.area_cod, 'Sin área')                         as area_cod,
    p.placa                                                  as placa,
    coalesce(nullif(btrim(geo.nombre), ''), p.nombre)        as nombre,
    coalesce(
      nullif(btrim(geo.division), ''),
      public.agrotrack_normalizar_division(null, p.nombre),
      'Sin nombre'
    )                                                        as division,
    round(p.segundos / 3600.0, 2)                            as duracion_horas_decimal
  from permanencias p
  left join geos geo     on geo.nombre = p.nombre
  left join grupos g     on g.placa = p.placa
  left join unidades u   on u.placa = p.placa
  order by fecha_entrada, hora_entrada, placa, nombre
  offset greatest(coalesce(p_offset, 0), 0)
  limit least(greatest(coalesce(p_limite, 1000), 1), 1000);
$$;

grant execute on function public.agrotrack_permanencias_lote_excel(uuid, timestamptz, timestamptz, text, text[], integer, integer)
  to authenticated, service_role;


-- ----------------------------------------------------------------------------
-- 5) Detalle de visitas por rango con hora (agrotrack-visitas-rango-exacto.sql)
-- ----------------------------------------------------------------------------

-- Ejecutar MANUALMENTE en SQL Editor. Idempotente, sin cambios de RLS.
-- Requiere agrotrack-visitas-diarias.sql y el índice empresa/placa/fecha.
-- Los días completos se leen de su respaldo; solo se recalculan visitas
-- cortadas por el horario. No se reconstruyen polígonos ni se prorratean
-- estados: se suman los tramos GPS reales dentro de cada visita guardada.
-- (DROP previo: al ampliar las columnas de salida, CREATE OR REPLACE no
--  puede cambiar el tipo de retorno de una función existente.)
drop function if exists public.agrotrack_visitas_rango_flota(uuid, timestamptz, timestamptz, text, text, integer, integer);

create or replace function public.agrotrack_visitas_rango_flota(
  p_empresa_id uuid,
  p_desde timestamptz,
  p_hasta timestamptz,
  p_placa text default null,
  p_geocerca text default null,
  p_offset integer default 0,
  p_limite integer default 1000
)
returns table (
  dia date, placa text, unidad text, geocerca text, division text,
  entrada timestamptz, salida timestamptz, duracion_segundos integer,
  apagado_segundos integer, ralenti_segundos integer, viaje_segundos integer,
  sin_reporte_segundos integer,
  abierta boolean, continua_dia_anterior boolean
)
language sql stable security definer
set search_path = public, pg_catalog, pg_temp
as $$
  with visitas as materialized (
    select v.*,
      greatest(v.entrada, p_desde) as inicio,
      least(coalesce(v.salida, v.entrada + v.duracion_segundos * interval '1 second'), p_hasta, now()) as fin
    from public.agrotrack_visitas_dia v
    where (select public.onboarding_es_miembro(p_empresa_id))
      and p_hasta > p_desde
      and v.empresa_id = p_empresa_id
      and v.dia between (p_desde at time zone 'America/Lima')::date
                    and (p_hasta at time zone 'America/Lima')::date
      and (p_placa is null or v.placa = p_placa)
      and (p_geocerca is null or lower(btrim(v.geocerca)) = lower(btrim(p_geocerca)))
      -- 02/12/2026: el detalle de visitas no muestra las de paso (tránsito).
      and not v.de_paso
      and v.entrada < p_hasta
      and coalesce(v.salida, v.entrada + v.duracion_segundos * interval '1 second') > p_desde
    order by v.dia, v.entrada, v.placa, v.geocerca
    offset greatest(coalesce(p_offset, 0), 0)
    limit least(greatest(coalesce(p_limite, 1000), 1), 1000)
  ), recortes as materialized (
    select v.*, (v.inicio > v.entrada or v.fin < coalesce(v.salida,
      v.entrada + v.duracion_segundos * interval '1 second')) as recortada
    from visitas v
  ), placas as (select distinct r.placa from recortes r),
  unidades as materialized (
    select pl.placa, u.unidad from placas pl
    left join lateral (
      select p.unidad from public.agrotrack_posiciones p
      where p.empresa_id = p_empresa_id and p.placa = pl.placa
      order by p.fecha desc limit 1
    ) u on true
  ), geos as materialized (
    -- Solo atributos. La vista no necesita serializar su geometría GeoJSON.
    select distinct on (btrim(g.nombre)) btrim(g.nombre) as nombre, g.division
    from public.agrotrack_geocercas_reportes g
    where g.empresa_id = p_empresa_id
    order by btrim(g.nombre), g.activa desc, g.id
  ), calculadas as (
    select r.*, s.apagado, s.ralenti, s.viaje, s.sin_reporte
    from recortes r
    left join lateral (
      with puntos as (
        -- Un punto anterior da el estado con el que abre el corte.
        (select p.id, p.fecha, p.evento, p.velocidad
         from public.agrotrack_posiciones p
         where r.recortada and p.empresa_id = p_empresa_id and p.placa = r.placa
           and p.fecha >= r.inicio - interval '10 minutes' and p.fecha < r.inicio
         order by p.fecha desc, coalesce(p.secuencia, 0) desc, p.id desc limit 1)
        union all
        select p.id, p.fecha, p.evento, p.velocidad
        from public.agrotrack_posiciones p
        where r.recortada and p.empresa_id = p_empresa_id and p.placa = r.placa
          and p.fecha >= r.inicio and p.fecha < r.fin
      ), serie as (
        select p.*, lead(p.fecha, 1, r.fin) over (order by p.fecha, p.id) as siguiente
        from puntos p
      ), tramos as (
        select
          p.fecha,
          case when siguiente - fecha <= interval '10 minutes'
            then greatest(extract(epoch from (least(siguiente, r.fin) - greatest(fecha, r.inicio))), 0)
            else 0 end as segundos,
          -- Tramo > 10 min sin reportes: no tiene estado medido, va a
          -- "sin reporte" (antes se descartaba y no aparecía en ninguna
          -- columna; ver obs. 1/12/2026 del Ing. Carlos).
          case when siguiente - fecha > interval '10 minutes'
            then greatest(extract(epoch from (least(siguiente, r.fin) - greatest(fecha, r.inicio))), 0)
            else 0 end as sin_reporte,
          not (lower(coalesce(evento, '')) like '%estacionad%'
            or lower(coalesce(evento, '')) like '%apagad%') as encendido,
          coalesce(velocidad, 0) > 5 as viajando
        from serie p
      )
      select
        coalesce(sum(segundos) filter (where not encendido), 0)::integer as apagado,
        coalesce(sum(segundos) filter (where encendido and not viajando), 0)::integer as ralenti,
        coalesce(sum(segundos) filter (where encendido and viajando), 0)::integer as viaje,
        -- + el tramo desde el inicio del corte hasta el primer punto (o el
        -- corte completo si no hubo ningún punto: la visita guardada ya
        -- decía que la unidad estaba dentro).
        coalesce(sum(sin_reporte), 0)::integer
          + greatest(extract(epoch from (coalesce(min(fecha), r.fin) - r.inicio)), 0)::integer
            as sin_reporte
      from tramos
    ) s on r.recortada
  )
  select r.dia, r.placa, coalesce(u.unidad, r.placa), r.geocerca, g.division,
    r.inicio, r.fin,
    case when r.recortada
         then r.apagado + r.ralenti + r.viaje + r.sin_reporte
         else r.duracion_segundos end,
    case when r.recortada then r.apagado else r.apagado_segundos end,
    case when r.recortada then r.ralenti else r.ralenti_segundos end,
    case when r.recortada then r.viaje else r.viaje_segundos end,
    case when r.recortada then r.sin_reporte else r.sin_reporte_segundos end,
    r.abierta or r.fin < r.salida,
    r.continua_dia_anterior or r.inicio > r.entrada
  from calculadas r
  left join unidades u on u.placa = r.placa
  left join geos g on g.nombre = btrim(r.geocerca)
  order by r.dia, r.entrada, r.placa, r.geocerca;
$$;

revoke all on function public.agrotrack_visitas_rango_flota(uuid,timestamptz,timestamptz,text,text,integer,integer) from public;
grant execute on function public.agrotrack_visitas_rango_flota(uuid,timestamptz,timestamptz,text,text,integer,integer) to authenticated, service_role;
notify pgrst, 'reload schema';
