-- Reportes de geocercas + estado de unidades (FASE 3.5 / 3.6): los cuatro
-- reportes pedidos por Ing. Carlos Perez que necesitan PostGIS.
-- Ejecutar completo en el SQL Editor de Supabase. Es repetible e idempotente:
-- no borra ni modifica datos, ni toca RLS, ni a agrotrack_posiciones,
-- ni a agrotrack_geocercas (solo se LEE).
--
-- IMPORTANTE (18/11/2026): la sección de agrotrack_estado_unidades_flota de
-- este archivo es la versión original (41 placas y DISTINCT ON de 290 000
-- posiciones, >8 s). Después de ejecutar este script, EJECUTAR
-- scripts/agrotrack-flota-unidades.sql: deja las 44 unidades de la maestra y
-- la última posición se busca por placa con índice (~0,5 s).
--
-- IMPORTANTE 2 (18/11/2026): este script REQUIERE que exista y esté poblada
-- public.agrotrack_posiciones.geom y public.agrotrack_geocercas_subdiv
-- (índices GIST). Por tanto, EJECUTAR ANTES:
--   scripts/agrotrack-geometria-reportes.sql
-- Sin él, la función agrotrack_visitas_geocerca_calc sigue usando el índice
-- GIST solo para los polígonos y devuelve resultados lentos o errores
-- (obsolescencia de ST_MakePoint). Es repetible e idempotente.
--
-- REQUIERE POSTGIS (sección 0). Si la sección 0 falla con "permission denied
-- to create extension", ejecutar primero y sola la línea:
--   create extension if not exists postgis with schema public;
--
-- Los cuatro reportes:
--   1) agrotrack_eventos_geocerca_flota : entradas / salidas por geocerca de los
--      eventos de Zonar ("Entrada a Geocerca" / "Salida de Geocerca", con
--      pt_referencia = nombre del dispositivo). Agrupable por geocerca, por día
--      o por mes.
--   2) agrotrack_lotes_flota            : tiempo dentro de cada lote importado
--      (agrotrack_geocercas) calculado punto-dentro-de-polígono con PostGIS
--      sobre las posiciones GPS del periodo. Entran TODAS las geocercas
--      activas, incluidas oficinas y distritos (decisión 13/11/2026, igual
--      que en Zonar: su reporte "Geocercas entradas-salidas" también lista
--      distritos). Nota: un distrito contiene varios lotes, así que el mismo
--      tiempo puede contarse en el distrito y en el lote (Zonar lo hace igual).
--   3) agrotrack_estado_unidades_flota  : estado de unidades (reporte 34 de
--      Zonar): la última posición de cada placa en el rango (fecha, evento,
--      dirección, velocidad, coordenadas) MÁS la geocerca actual: el polígono
--      PostGIS que contiene esa posición (la columna extra que pidió el
--      Ing. Carlos Perez). Igual que en (2), todas las geocercas activas.
--   4) agrotrack_limite_velocidad_flota : "Geocercas: límite de velocidad":
--      episodios de exceso del velocidad_max_kmh de la geocerca (PostGIS),
--      con velocidad del carro, límite, exceso y duración.
--
-- Mismo criterio que los reportes de actividad (FASE 3), para que las cifras
-- sean comparables:
--   * tramos <= 10 minutos entre puntos consecutivos (si no, no hay continuidad);
--   * haversine entre puntos consecutivos, saltos >= 5 km descartados;
--   * puntos repetidos (misma fecha + secuencia) no cuentan dos veces;
--   * día y mes en hora de Perú (America/Lima, UTC-5 sin DST).
--
-- Por qué se calcula en SQL: PostgREST devuelve máximo 1000 filas por consulta
-- y el cruce son 103.628 posiciones x 129 polígonos. Nada de eso se baja al
-- navegador.
--
-- Rendimiento (preparado para el statement timeout de 8 s de Supabase):
--   * el bbox de cada lote sale de geometria->'bbox' (verificado: coincide
--     exacto con el mínimo/máximo de sus coordenadas) y se usa como prefilter
--     de comparaciones de punto flotante ANTES de llamar a PostGIS, así
--     ST_Contains solo se evalúa en los pares que ya pasaron el bbox;
--   * el polígono se convierte UNA sola vez por lote (CTE materializada), no
--     una vez por fila;
--   * siempre conviene mandar p_desde / p_hasta (índice
--     agrotrack_posiciones_empresa_fecha_idx). Con rangos nulos se barre todo
--     el histórico.
--
-- POSTGIS: ST_GeomFromGeoJSON / ST_SetSRID / ST_MakePoint / ST_Contains son
-- funciones núcleo de PostGIS. El search_path de la RPC incluye "extensions"
-- por si la extensión ya estaba instalada en ese esquema (Supabase); si se crea
-- aquí con "with schema public", se resuelve en public.
--
-- No se modifica ninguna política de RLS existente ni la tabla
-- agrotrack_geocercas.

-- ---------------------------------------------------------------------------
-- 0) Sección 0: PostGIS + funciones de membresía.
--
-- a) PostGIS. Si ya existe (en public o en extensions), IF NOT EXISTS la deja
--    como está y no hay error.
-- b) Las RPC validan la membresía con public.onboarding_es_miembro(...)
--    (misma regla que la RLS). En este proyecto esa función no existía; se
--    crea aquí igual que en scripts/onboarding-es-miembro.sql para que este
--    archivo funcione solo. Idempotente: solo CREATE OR REPLACE, sin triggers.
-- ---------------------------------------------------------------------------
create extension if not exists postgis with schema public;

create or replace function public.onboarding_es_miembro(p_empresa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select auth.uid() is not null
     and exists (
       select 1
       from public.empresa_miembros em
       where em.empresa_id = p_empresa_id
         and em.user_id = auth.uid()::text
         and em.activo is true
     );
$$;

create or replace function public.onboarding_es_admin(p_empresa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select auth.uid() is not null
     and exists (
       select 1
       from public.empresa_miembros em
       where em.empresa_id = p_empresa_id
         and em.user_id = auth.uid()::text
         and em.activo is true
         and em.rol = 'administrador'
     );
$$;

revoke all on function public.onboarding_es_miembro(uuid) from public;
revoke all on function public.onboarding_es_admin(uuid) from public;
grant execute on function public.onboarding_es_miembro(uuid) to authenticated, anon, service_role;
grant execute on function public.onboarding_es_admin(uuid) to authenticated, anon, service_role;

-- ---------------------------------------------------------------------------
-- 0.5) Columna incluir_reportes (FASE 3.7: gestión de geocercas).
--
--    true  (por defecto): entra en "Tiempo en lote", "Geocerca actual",
--                         eventos y visitas, y se exporta a Zonar;
--    false:                queda fuera de los reportes (solo se ve en el mapa).
--
--    DECISIÓN 13/11/2026 (pedido del Ing. Carlos Perez): las oficinas y los
--    distritos SÍ entran en todos los reportes de geocercas, igual que en
--    Zonar. Por eso el UPDATE de abajo activa ese flag en los dos tipos; el
--    importador (src/lib/geocercasImportacion.js) ya no los marca en false.
--    Un distrito contiene varios lotes, así que su tiempo puede "duplicarse"
--    contra el lote de adentro: es el mismo comportamiento de Zonar.
--
--    Idempotente (IF NOT EXISTS / WHERE ... only) y NO toca RLS ni ninguna
--    otra columna.
-- ---------------------------------------------------------------------------
alter table if exists public.agrotrack_geocercas
  add column if not exists incluir_reportes boolean not null default true;

update public.agrotrack_geocercas
   set incluir_reportes = true
 where tipo in ('oficina', 'distrito')
   and incluir_reportes is distinct from true;

-- ---------------------------------------------------------------------------
-- 0.6) Checks de forma / tipo ampliados (FASE 3.7: gestión de geocercas).
--
--    La tabla traía dos CHECK restrictivos de AgroTrack:
--      agrotrack_geocercas_forma_check / ck_agrotrack_geocerca_forma
--        -> solo admiten forma = 'poligono';
--      agrotrack_geocercas_tipo_check
--        -> solo admite tipo  = 'autorizada'.
--
--    La FASE 3.7 importa oficinas (tipo = 'oficina') y distritos
--    (tipo = 'distrito'), y el editor crea geocercas nuevas; sin ampliarlos
--    el INSERT falla con "violates check constraint".
--
--    Idempotente (DROP IF EXISTS + ADD) y NO toca RLS: el conjunto permitido
--    solo se AMPLÍA (los valores ya existentes siguen siendo válidos, así que
--    el ADD no puede fallar por datos existentes).
-- ---------------------------------------------------------------------------
alter table if exists public.agrotrack_geocercas
  drop constraint if exists agrotrack_geocercas_forma_check,
  drop constraint if exists ck_agrotrack_geocerca_forma,
  drop constraint if exists agrotrack_geocercas_tipo_check;

alter table if exists public.agrotrack_geocercas
  add constraint agrotrack_geocercas_forma_check
    check (forma in ('poligono', 'multipoligono', 'irregular')),
  add constraint agrotrack_geocercas_tipo_check
    check (tipo in ('autorizada', 'oficina', 'distrito', 'poligono'));

-- ---------------------------------------------------------------------------
-- 1) Reporte de eventos de geocerca: entradas y salidas.
--
--    Fuente: los eventos que ya trae el dispositivo Zonar en
--    agrotrack_posiciones (evento = 'Entrada a Geocerca' / 'Salida de Geocerca')
--    con pt_referencia = nombre de la geocerca del dispositivo (28 nombres
--    reales: Distrito Pomalca, Division Pom1, Base Seg. Pom, Fabrica, etc.).
--
--    p_agrupar:
--      'geocerca' -> una fila por geocerca (por defecto)
--      'dia'      -> una fila por día de Perú
--      'mes'      -> una fila por mes de Perú
--    p_placas (opcional): conjunto de placas para el selector "Mostrar:
--      Unidades / Grupos" del reporte; null = todas las unidades.
--
--    Las salidas pueden no cuadrar con las entradas: el dispositivo registra
--    el estado en cada reporte y un periodo abierto (unidad aún dentro) deja
--    la última entrada sin salida correspondiente.
--
--    CORTE POR DÍAS (bug reportado por el Ing. Carlos Perez): si la máquina
--    entró el día anterior y dentro del rango su primer evento es una salida,
--    la entrada ocurría antes del rango y no aparecía (solo salía la salida).
--    En ese caso se cuenta una ENTRADA CONTINUADA al inicio del rango
--    (p_desde), de modo que entradas y salidas cuadren al cortar por días.
-- ---------------------------------------------------------------------------
-- 16/11/2026: se elimina la sobrecarga de 5 argumentos. Al quedar las dos
-- firmas en la base, PostgREST no podía elegir candidata (PGRST203) y el
-- reporte fallaba. La firma vigente es la de 6 argumentos (p_placas).
drop function if exists public.agrotrack_eventos_geocerca_flota(uuid, timestamptz, timestamptz, text, integer);
drop function if exists public.agrotrack_eventos_geocerca_flota(uuid, timestamptz, timestamptz, text, integer, text[]);

create or replace function public.agrotrack_eventos_geocerca_flota(
  p_empresa_id uuid,
  p_desde      timestamptz default null,
  p_hasta      timestamptz default null,
  p_agrupar    text        default 'geocerca',
  p_limite     integer     default 500,
  p_placas     text[]      default null
)
returns table (
  grupo_tipo text, grupo text, entradas bigint, salidas bigint,
  unidades bigint, ultima_entrada timestamptz
)
language plpgsql
stable
as $fn$
declare
  v_sql text;
begin
  v_sql := $sql$
    with base_eventos as (
      select p.fecha, p.placa,
             btrim(p.pt_referencia) as geocerca,
             (lower(p.evento) like '%entrada%geocerca%') as es_entrada,
             (lower(p.evento) like '%salida%geocerca%') as es_salida
      from public.agrotrack_posiciones p
      where (select public.onboarding_es_miembro($1))
        and p.empresa_id = $1
        and ($2 is null or p.placa = any($2))
        and p.fecha >= coalesce(__DESDE__, '-infinity'::timestamptz)
        and p.fecha <= coalesce(__HASTA__, 'infinity'::timestamptz)
        and (lower(p.evento) like '%entrada%geocerca%'
          or lower(p.evento) like '%salida%geocerca%')
        and p.pt_referencia is not null
        and btrim(p.pt_referencia) <> ''
    ),
    primero as (
      select distinct on (f.placa, f.geocerca)
        f.placa, f.geocerca, f.es_salida
      from base_eventos f
      order by f.placa, f.geocerca, f.fecha
    ),
    ultimo_antes as (
      select f.placa, f.geocerca,
             (
               select lower(p.evento)
               from public.agrotrack_posiciones p
               where p.empresa_id = $1
                 and p.placa = f.placa
                 and btrim(p.pt_referencia) = f.geocerca
                 and p.fecha < __DESDE__
                 and (lower(p.evento) like '%entrada%geocerca%'
                   or lower(p.evento) like '%salida%geocerca%')
               order by p.fecha desc, coalesce(p.secuencia, 0) desc, p.id desc
               limit 1
             ) as evento
      from primero f
      where f.es_salida
    ),
    continuadas as (
      select u.placa, u.geocerca
      from ultimo_antes u
      where u.evento like '%entrada%geocerca%'
    ),
    base as (
      select f.fecha, f.placa, f.geocerca, f.es_entrada, f.es_salida
      from base_eventos f
      union all
      select __DESDE__, c.placa, c.geocerca, true, false
      from continuadas c
    )
    select
      case when $3 in ('dia', 'mes') then $3 else 'geocerca' end as grupo_tipo,
      case
        when $3 = 'dia' then to_char(b.fecha at time zone 'America/Lima', 'YYYY-MM-DD')
        when $3 = 'mes' then to_char(b.fecha at time zone 'America/Lima', 'YYYY-MM')
        else b.geocerca
      end as grupo,
      count(*) filter (where b.es_entrada) as entradas,
      count(*) filter (where b.es_salida) as salidas,
      count(distinct b.placa) filter (where b.es_entrada) as unidades,
      max(b.fecha) filter (where b.es_entrada) as ultima_entrada
    from base b
    group by 2
    order by max(b.fecha) desc nulls last, count(*) desc, grupo
    limit greatest(coalesce($4, 500), 1)
  $sql$;
  v_sql := replace(v_sql, '__DESDE__', coalesce(quote_literal(p_desde), 'NULL') || '::timestamptz');
  v_sql := replace(v_sql, '__HASTA__', coalesce(quote_literal(p_hasta), 'NULL') || '::timestamptz');
  return query execute v_sql using p_empresa_id, p_placas, p_agrupar, p_limite;
end
$fn$;

alter function public.agrotrack_eventos_geocerca_flota(uuid,timestamptz,timestamptz,text,integer,text[]) security invoker;
alter function public.agrotrack_eventos_geocerca_flota(uuid,timestamptz,timestamptz,text,integer,text[]) reset search_path;
grant execute on function public.agrotrack_eventos_geocerca_flota(uuid,timestamptz,timestamptz,text,integer,text[]) to anon, authenticated, service_role;


-- ---------------------------------------------------------------------------
-- 2) Reporte de tiempo en cada lote (punto dentro del polígono).
--
--    Cruza las posiciones GPS del periodo con los 129 polígonos de
--    agrotrack_geocercas (columna geometria, GeoJSON Polygon/MultiPolygon en
--    EPSG:4326 con bbox) usando PostGIS. Por lote se devuelve:
--      unidades      placas distintas que entraron
--      visitas       tramos de permanencia (entrada -> salida o fin del tramo)
--      permanencia   segundos dentro del polígono (mismo corte de 10 min)
--      apagado/      desglose de esa permanencia por el estado del evento:
--      ralentí/      apagado (estacionado/apagado) + ralentí (encendido y
--      viajando      <= 5 km/h) + viajando (encendido y > 5 km/h) = total
--      km            recorrido dentro del polígono (haversine, saltos >= 5 km
--                    descartados)
--      puntos        posiciones leídas dentro (sin duplicados)
--      vel_max       velocidad máxima punta registrada dentro
--
--    Solo se listan los lotes con al menos una posición dentro: un lote sin
--    actividad no aporta cifras y solo ensuciaría la tabla.
--
--    Filtros opcionales pedidos por el Ing. Carlos Perez (7:53 a. m.):
--      p_placa      una sola unidad ("la máquina")
--      p_hora_desde franja horaria del día en hora de Perú, con minutos:
--                   p.ej. 06:00..18:00 analiza solo posiciones entre esas
--                   dos horas (null = todo el día)
-- ---------------------------------------------------------------------------
drop function if exists public.agrotrack_lotes_flota(uuid, timestamptz, timestamptz, integer);
drop function if exists public.agrotrack_lotes_flota(uuid, timestamptz, timestamptz, text, time, time, integer);
drop function if exists public.agrotrack_lotes_flota(uuid, timestamptz, timestamptz, text, text[], time, time, integer);

create function public.agrotrack_lotes_flota(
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
  geocerca_id         uuid,
  lote                text,
  division            text,
  anexo               text,
  area_ha             numeric,
  unidades            bigint,
  visitas             bigint,
  permanencia_segundos bigint,
  -- Desglose pedido por el Ing. Carlos Perez: apagado + ralentí + viajando
  -- = hora total en la geocerca (= permanencia_segundos).
  apagado_segundos     bigint,
  ralenti_segundos     bigint,
  viaje_segundos       bigint,
  km_recorridos       numeric,
  puntos              bigint,
  vel_max_kmh         numeric,
  primera_visita      timestamptz,
  ultima_visita       timestamptz
)
language plpgsql
stable
security definer
set search_path = public, extensions, pg_catalog, pg_temp
as $$
begin
  return query execute format($q$
-- 18/11/2026: se consulta la geometría INDEXADA (GIST en
  -- agrotrack_posiciones.geom y agrotrack_geocercas_subdiv.geom) en vez de
  -- reconstruir ST_MakePoint y convertir el GeoJSON por cada posición. Con el
  -- rango completo (314 k filas) el prefilter por bbox tardaba >60 s y la RPC
  -- daba 500 por el límite de 8 s. El lateral devuelve solo los fragmentos que
  -- contienen cada punto; se agrupa por geocerca para no duplicar visitas en
  -- los bordes internos de ST_Subdivide.
  with puntos as materialized (
    select p.id, p.placa, p.fecha, p.secuencia, p.latitud, p.longitud,
           p.velocidad, p.evento, p.geom
    from public.agrotrack_posiciones p
    -- Misma regla que la RLS, evaluada UNA sola vez: un no-miembro ve 0 filas.
    where (select public.onboarding_es_miembro(%L::uuid))
      and p.empresa_id = %L::uuid
      and p.fecha >= coalesce(%L::timestamptz, '-infinity'::timestamptz)
      and p.fecha <= coalesce(%L::timestamptz, 'infinity'::timestamptz)
      and (%L::text is null or p.placa = %L::text)
      and (%L::text[] is null or p.placa = any(%L::text[]))
      and (%L::time is null
        or (p.fecha at time zone 'America/Lima')::time >= %L::time)
      and (%L::time is null
        or (p.fecha at time zone 'America/Lima')::time <= %L::time)
      and p.geom is not null
  ),
  dentro as materialized (
    select
      d.geocerca_id, d.nombre, d.division, d.anexo, d.area_declarada,
      p.id as punto_id, p.placa, p.fecha, p.secuencia,
      p.latitud, p.longitud, p.velocidad, p.evento
    from puntos p
    join lateral (
      select s.geocerca_id, btrim(g.nombre) as nombre,
             g.division, g.anexo, g.area_declarada
      from public.agrotrack_geocercas_subdiv s
      join public.agrotrack_geocercas g on g.id = s.geocerca_id
      where s.empresa_id = %L::uuid
        and s.activa is true
        and s.incluir_reportes
        and ST_Contains(s.geom, p.geom)
      group by s.geocerca_id, btrim(g.nombre),
               g.division, g.anexo, g.area_declarada
    ) d on true
  ),
  -- UNA sola ventana por (lote, placa): tramo anterior + detector de
  -- duplicados, igual que agrotrack_resumen_flota / agrotrack_actividad_flota.
  con_prev as (
    select
      d.*,
      lag(d.fecha)                 over ventana as prev_fecha,
      lag(d.latitud)               over ventana as prev_lat,
      lag(d.longitud)              over ventana as prev_lon,
      lag(coalesce(d.secuencia, 0)) over ventana as prev_sec
    from dentro d
    window ventana as (
      partition by d.geocerca_id, d.placa
      order by d.fecha, coalesce(d.secuencia, 0), d.punto_id
    )
  ),
  tramos as (
    select
      c.*,
      -- Es la segunda (o tercera…) vez que vemos ese punto: reporte repetido.
      (c.prev_fecha is not null
        and c.prev_fecha = c.fecha
        and coalesce(c.secuencia, 0) = coalesce(c.prev_sec, 0))  as es_duplicado,
      case
        when c.prev_fecha is null then null
        when c.prev_fecha = c.fecha
          and coalesce(c.secuencia, 0) = coalesce(c.prev_sec, 0) then null
        -- intervalo mayor a 10 minutos: no hay continuidad dentro del lote
        when extract(epoch from (c.fecha - c.prev_fecha)) > 600 then null
        else extract(epoch from (c.fecha - c.prev_fecha))
      end                                                        as dt_segundos,
      case
        when c.prev_fecha is null then null
        when c.prev_fecha = c.fecha
          and coalesce(c.secuencia, 0) = coalesce(c.prev_sec, 0) then null
        when extract(epoch from (c.fecha - c.prev_fecha)) > 600 then null
        when c.prev_lat is null then null
        -- Haversine inlineado (mismo motivo que en agrotrack_resumen_flota:
        -- la función con set search_path no se puede inlinear y cuesta ~12 µs
        -- por fila).
        else 2.0 * 6371.0 * asin(least(1.0, sqrt(
          power(sin(radians(c.latitud - c.prev_lat) / 2.0), 2) +
          cos(radians(c.prev_lat)) * cos(radians(c.latitud)) *
          power(sin(radians(c.longitud - c.prev_lon) / 2.0), 2)
        )))
      end                                                        as dist_km,
      -- Estado del tramo = estado del punto final (mismo criterio único que
      -- agrotrack_actividad_flota): apagado / ralentí / viajando.
      (not (lower(coalesce(c.evento, '')) like '%%estacionad%%'
         or lower(coalesce(c.evento, '')) like '%%apagad%%'))       as encendido,
      (not (lower(coalesce(c.evento, '')) like '%%estacionad%%'
         or lower(coalesce(c.evento, '')) like '%%apagad%%'))
        and coalesce(c.velocidad, 0) > 5                          as es_viaje
    from con_prev c
  )
  select
    t.geocerca_id                                              as geocerca_id,
    t.nombre                                                   as lote,
    t.division                                                 as division,
    t.anexo                                                    as anexo,
    t.area_declarada                                           as area_ha,
    count(distinct t.placa)                                    as unidades,
    -- Una visita = primer punto de un tramo (inicio o tras un hueco > 10 min).
    count(*) filter (where not t.es_duplicado and t.dt_segundos is null) as visitas,
    coalesce(sum(case when t.es_duplicado then 0 else coalesce(t.dt_segundos, 0) end), 0)::bigint
                                                               as permanencia_segundos,
    -- Desglose pedido por el Ing. Carlos Perez: apagado + ralentí + viajando
    -- = hora total en la geocerca (= permanencia). Misma base de sum, solo
    -- que partida por el estado del tramo.
    coalesce((sum(case when t.es_duplicado then 0 else coalesce(t.dt_segundos, 0) end)
              filter (where not t.encendido))::bigint, 0)        as apagado_segundos,
    coalesce((sum(case when t.es_duplicado then 0 else coalesce(t.dt_segundos, 0) end)
              filter (where t.encendido and not t.es_viaje))::bigint, 0)
                                                                as ralenti_segundos,
    coalesce((sum(case when t.es_duplicado then 0 else coalesce(t.dt_segundos, 0) end)
              filter (where t.es_viaje))::bigint, 0)            as viaje_segundos,
    -- Mismos límites de km que el resto de la flota: tramo <= 10 min y salto
    -- >= 5 km descartado.
    coalesce(round(sum(
      case
        when t.es_duplicado or t.dist_km is null then 0::double precision
        when t.dist_km >= 5 then 0::double precision
        else t.dist_km
      end
    )::numeric, 2), 0)                                          as km_recorridos,
    count(*) filter (where not t.es_duplicado)                  as puntos,
    max(t.velocidad) filter (where not t.es_duplicado)          as vel_max_kmh,
    min(t.fecha) filter (where not t.es_duplicado)              as primera_visita,
    max(t.fecha) filter (where not t.es_duplicado)              as ultima_visita
  from tramos t
  group by t.geocerca_id, t.nombre, t.division, t.anexo, t.area_declarada
  -- Los que más tiempo pasaron primero (los sin actividad quedan fuera).
  having count(*) filter (where not t.es_duplicado) > 0
  order by permanencia_segundos desc, km_recorridos desc, lote
  limit greatest(coalesce(%L::integer, 200), 1);
-- Un argumento por marcador (14 en total). 18/11/2026: antes había solo 8 y
-- PostgREST devolvía 400 / 22023 "too few arguments for format()". El orden
-- es el de aparición en el cuerpo: empresa, empresa, desde, hasta,
-- placa x2, placas x2, hora_desde x2, hora_hasta x2, empresa, limite.
$q$, p_empresa_id, p_empresa_id, p_desde, p_hasta,
    p_placa, p_placa, p_placas, p_placas,
    p_hora_desde, p_hora_desde, p_hora_hasta, p_hora_hasta,
    p_empresa_id, p_limite);
end;
$$;

grant execute on function public.agrotrack_lotes_flota(uuid, timestamptz, timestamptz, text, text[], time, time, integer)
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2.5) Límite de velocidad por geocerca (reporte "Geocercas: límite de
--      velocidad").
--
--      Una fila por EPISODIO de exceso: racha de posiciones por encima del
--      velocidad_max_kmh de la geocerca, dentro de esa misma geocerca, sin
--      huecos de más de 10 minutos (mismo criterio de continuidad del resto
--      del archivo).
--
--      Entran TODAS las geocercas activas con polígono. Con límite
--      configurado cuenta lo que excede; sin límite configurado cuenta los
--      eventos "Alta velocidad" de Zonar dentro del polígono (límite y exceso
--      quedan en «—» en la UI). Las geocercas con velocidad_max_kmh NULL y
--      sin eventos alta velocidad no aportan filas.
--
--      Devuelve: unidad, inicio y fin del episodio, duración, velocidad
--      máxima del carro, el límite de la geocerca, el exceso máximo, el
--      evento y la dirección del punto con el exceso más alto, y los puntos
--      por encima del límite.
--
--      p_placas (opcional): conjunto de placas para el selector "Mostrar:
--      Unidades / Grupos" del reporte. null = todas las unidades.
--      p_geocerca (opcional): nombre de UNA geocerca para el desplegable
--      "Geocercas" del reporte. null = todas las geocercas.
-- ---------------------------------------------------------------------------
drop function if exists public.agrotrack_limite_velocidad_flota(uuid, timestamptz, timestamptz, text[], integer);
drop function if exists public.agrotrack_limite_velocidad_flota(uuid, timestamptz, timestamptz, text[], integer, text);

create function public.agrotrack_limite_velocidad_flota(
  p_empresa_id uuid,
  p_desde      timestamptz default null,
  p_hasta      timestamptz default null,
  p_placas     text[]      default null,
  p_limite     integer     default 500,
  p_geocerca   text        default null
)
returns table (
  geocerca_id       uuid,
  geocerca          text,
  division          text,
  placa             text,
  unidad            text,
  inicio            timestamptz,
  fin               timestamptz,
  duracion_segundos bigint,
  vel_max_kmh       numeric,
  velocidad_max_kmh numeric,
  exceso_kmh        numeric,
  puntos            bigint,
  direccion         text,
  evento            text
)
language sql
stable
security definer
set search_path = public, extensions, pg_catalog, pg_temp
as $$
  with geocercas as materialized (
    select
      g.id, g.nombre, g.division, g.velocidad_max_kmh,
      ((g.geometria->'bbox')->>0)::double precision as lon_min,
      ((g.geometria->'bbox')->>1)::double precision as lat_min,
      ((g.geometria->'bbox')->>2)::double precision as lon_max,
      ((g.geometria->'bbox')->>3)::double precision as lat_max,
      ST_SetSRID(ST_GeomFromGeoJSON(g.geometria::text), 4326) as poligono
    from public.agrotrack_geocercas_reportes g
    where g.empresa_id = p_empresa_id
      and g.activa is true
      -- Desplegable "Geocercas": filtrar a UNA geocerca (nombre tolerante a caso).
      and (p_geocerca is null or lower(btrim(g.nombre)) = lower(btrim(p_geocerca)))
      and g.geometria is not null
      and jsonb_typeof(g.geometria) = 'object'
      and (g.geometria->>'type') in ('Polygon', 'MultiPolygon')
      and jsonb_typeof(g.geometria->'bbox') = 'array'
  ),
  -- Límite mínimo configurado entre las geocercas con límite: cualquier
  -- violación (propia-geocerca > su límite) también supera este mínimo, así
  -- que un row que falle este predicado no puede ser infractor. SIN ningún
  -- límite configurado (todas NULL), el predicado es NULL y solo entran los
  -- eventos "Alta velocidad" de Zonar: de ~100 mil filas a unas pocas.
  limite_min as (
    select min(g.velocidad_max_kmh) as minimo
    from public.agrotrack_geocercas g
    where g.empresa_id = p_empresa_id
      and g.velocidad_max_kmh is not null
  ),
  puntos as (
    select p.id, p.placa, p.unidad, p.fecha, p.secuencia, p.latitud, p.longitud, p.velocidad, p.evento, p.direccion
    from public.agrotrack_posiciones p
    -- Misma regla que la RLS, evaluada UNA sola vez: un no-miembro ve 0 filas.
    where (select public.onboarding_es_miembro(p_empresa_id))
      and p.empresa_id = p_empresa_id
      and (p_placas is null or p.placa = any(p_placas))
      -- 17/11/2026: predicados indexables (ver scripts/agrotrack-rendimiento.sql).
      and p.fecha >= coalesce(p_desde, '-infinity'::timestamptz)
      and p.fecha <= coalesce(p_hasta, 'infinity'::timestamptz)
      and p.latitud is not null
      and p.longitud is not null
      and p.velocidad is not null
      and (
        lower(coalesce(p.evento, '')) like '%alta velocidad%'
        or p.velocidad > (select minimo from limite_min)
      )
  ),
  candidatos as (
    select g.id as geocerca_id, g.nombre, g.division, g.velocidad_max_kmh, g.poligono,
           p.id as punto_id, p.placa, p.unidad, p.fecha, p.secuencia, p.latitud, p.longitud, p.velocidad, p.evento, p.direccion
    from geocercas g
    join puntos p
      on p.latitud  between g.lat_min and g.lat_max
     and p.longitud between g.lon_min and g.lon_max
  ),
  dentro as (
    select c.geocerca_id, c.nombre, c.division, c.velocidad_max_kmh,
           c.punto_id, c.placa, c.unidad, c.fecha, c.secuencia, c.velocidad, c.evento, c.direccion
    from candidatos c
    where ST_Contains(c.poligono, ST_SetSRID(ST_MakePoint(c.longitud, c.latitud), 4326))
      and (
        -- Con límite configurado: exceso del límite
        (c.velocidad_max_kmh is not null and c.velocidad > c.velocidad_max_kmh)
        -- Sin límite configurado (o además): eventos "Alta velocidad" de Zonar
        or (lower(coalesce(c.evento, '')) like '%alta velocidad%'
            and lower(c.evento) not like 'fin%')
      )
  ),
  con_prev as (
    select
      d.*,
      lag(d.fecha) over ventana as prev_fecha
    from dentro d
    window ventana as (
      partition by d.geocerca_id, d.placa
      order by d.fecha, coalesce(d.secuencia, 0), d.punto_id
    )
  ),
  marcados as (
    select
      c.*,
      case
        when c.prev_fecha is null then 1
        when extract(epoch from (c.fecha - c.prev_fecha)) > 600 then 1
        else 0
      end as nuevo_episodio
    from con_prev c
  ),
  episodios as (
    select
      m.*,
      sum(m.nuevo_episodio) over (
        partition by m.geocerca_id, m.placa
        order by m.fecha, coalesce(m.secuencia, 0), m.punto_id
        rows unbounded preceding
      ) as ep_n
    from marcados m
  )
  select
    e.geocerca_id,
    e.nombre as geocerca,
    e.division,
    e.placa,
    max(e.unidad) as unidad,
    min(e.fecha) as inicio,
    max(e.fecha) as fin,
    extract(epoch from (max(e.fecha) - min(e.fecha)))::bigint as duracion_segundos,
    max(e.velocidad) as vel_max_kmh,
    max(e.velocidad_max_kmh) as velocidad_max_kmh,
    max(e.velocidad) - max(e.velocidad_max_kmh) as exceso_kmh,
    count(*) as puntos,
    (array_agg(e.direccion order by e.velocidad desc nulls last))[1] as direccion,
    (array_agg(e.evento order by e.velocidad desc nulls last))[1] as evento
  from episodios e
  group by e.geocerca_id, e.nombre, e.division, e.placa, e.ep_n
  -- Lo más reciente primero.
  order by min(e.fecha) desc, max(e.velocidad) desc
  limit greatest(coalesce(p_limite, 500), 1);
$$;

grant execute on function public.agrotrack_limite_velocidad_flota(uuid, timestamptz, timestamptz, text[], integer, text)
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3) Estado de unidades + geocerca actual (reporte 34 de Zonar).
--
--    Una fila por placa con su posición MÁS RECIENTE del rango (distinct on,
--    mismo orden que el resto de las RPC: fecha, secuencia, id) y el nombre
--    del polígono que la contiene, resuelto con PostGIS + el mismo prefilter
--    de bbox que agrotrack_lotes_flota. Si la posición cae fuera de todos
--    los polígonos, geocerca queda en null y entra el FALLBACK pedido por el
--    Ing. Carlos Perez ("falta ... la geocerca"): geocerca_ultima toma el
--    pt_referencia del evento de Zonar más reciente de esa placa en el rango
--    (limitado a las geocercas con incluir_reportes, hoy todas tras el UPDATE
--    de la sección 0.5), de modo que una
--    unidad estacionada fuera al cierre del día muestra la última geocerca
--    en la que estuvo y cuándo (geocerca_ultima_fecha).
--
--    Rendimiento: son pocas placas (~20-30) contra 129 polígonos, con el
--    bbox descartando casi todo antes de ST_Contains. El distinct on usa el
--    índice agrotrack_posiciones_empresa_placa_fecha_idx.
--
--    Nota: la columna "Current Odometer" del reporte de Zonar NO se puede
--    replicar: el archivo "Reporte por placa" que importamos no trae
--    odómetro (ver src/lib/agrotrackPosiciones.js), así que la UI la
--    muestra en «—» con esta aclaración.
-- ---------------------------------------------------------------------------
drop function if exists public.agrotrack_estado_unidades_flota(uuid, timestamptz, timestamptz, integer);

create function public.agrotrack_estado_unidades_flota(
  p_empresa_id uuid,
  p_desde      timestamptz default null,
  p_hasta      timestamptz default null,
  p_limite     integer     default 500
)
returns table (
  placa             text,
  unidad            text,
  ultima_fecha      timestamptz,
  ultimo_evento     text,
  ultima_velocidad  numeric,
  direccion         text,
  latitud           double precision,
  longitud          double precision,
  geocerca          text,           -- nombre del polígono que contiene la posición (null = fuera)
  geocerca_division text,
  -- Fallback (Ing. Carlos Perez): si está fuera, última geocerca de campo en
  -- la que estuvo la unidad dentro del rango y cuándo.
  geocerca_ultima       text,
  geocerca_ultima_fecha timestamptz
)
language sql
stable
security definer
set search_path = public, extensions, pg_catalog, pg_temp
as $$
  -- Última posición de cada placa en el rango, en una sola pasada.
  with ultimos as (
    select distinct on (p.placa)
      p.placa,
      p.unidad,
      p.fecha,
      p.evento,
      p.velocidad,
      p.direccion,
      p.latitud,
      p.longitud
    from public.agrotrack_posiciones p
    -- Misma regla que la RLS, evaluada UNA sola vez: un no-miembro ve 0 filas.
    where (select public.onboarding_es_miembro(p_empresa_id))
      and p.empresa_id = p_empresa_id
      and p.fecha >= coalesce(p_desde, '-infinity'::timestamptz)
      and p.fecha <= coalesce(p_hasta, 'infinity'::timestamptz)
      and p.latitud is not null
      and p.longitud is not null
    order by p.placa, p.fecha desc, coalesce(p.secuencia, 0) desc, p.id desc
  ),
  -- 129 filas: mismo prefilter de bbox + conversión única que agrotrack_lotes_flota.
  geocercas as materialized (
    select
      g.nombre,
      g.division,
      ((g.geometria->'bbox')->>0)::double precision           as lon_min,
      ((g.geometria->'bbox')->>1)::double precision           as lat_min,
      ((g.geometria->'bbox')->>2)::double precision           as lon_max,
      ((g.geometria->'bbox')->>3)::double precision           as lat_max,
      ST_SetSRID(ST_GeomFromGeoJSON(g.geometria::text), 4326) as poligono
    from public.agrotrack_geocercas_reportes g
    where g.empresa_id = p_empresa_id
      and g.activa is true
      -- Filtra por incluir_reportes (todas activas tras el UPDATE de la
      -- sección 0.5: oficinas y distritos también pueden ser "geocerca actual").
      and g.incluir_reportes
      and g.geometria is not null
      and jsonb_typeof(g.geometria) = 'object'
      and (g.geometria->>'type') in ('Polygon', 'MultiPolygon')
      and jsonb_typeof(g.geometria->'bbox') = 'array'
  )
  select
    u.placa,
    u.unidad,
    u.fecha                                                    as ultima_fecha,
    u.evento                                                   as ultimo_evento,
    u.velocidad                                                as ultima_velocidad,
    u.direccion,
    u.latitud,
    u.longitud,
    cg.nombre                                                  as geocerca,
    cg.division                                                as geocerca_division,
    cg2.nombre                                                 as geocerca_ultima,
    cg2.fecha                                                  as geocerca_ultima_fecha
  from ultimos u
  -- Geocerca actual: el primer polígono (orden alfabético, para que el
  -- resultado sea estable si dos se solapan) que contiene la última posición.
  left join lateral (
    select g2.nombre, g2.division
    from geocercas g2
    where u.latitud  between g2.lat_min and g2.lat_max
      and u.longitud between g2.lon_min and g2.lon_max
      and ST_Contains(g2.poligono, ST_SetSRID(ST_MakePoint(u.longitud, u.latitud), 4326))
    order by g2.nombre
    limit 1
  ) cg on true
  -- Fallback pedido por el Ing. Carlos Perez: si la última posición queda
  -- fuera (unidad estacionada en el patio al cierre), se muestra la ÚLTIMA
  -- geocerca de campo en la que estuvo: el pt_referencia del evento de Zonar
  -- más reciente de la placa en el rango, cruzado contra las geocercas con
  -- incluir_reportes (hoy todas: oficinas y distritos también entran).
  left join lateral (
    select g3.nombre, max(p2.fecha) as fecha
    from public.agrotrack_posiciones p2
    join geocercas g3
      on btrim(p2.pt_referencia) = btrim(g3.nombre)
    where cg.nombre is null
      and p2.empresa_id = p_empresa_id
      and p2.placa = u.placa
      and p2.pt_referencia is not null
      and btrim(p2.pt_referencia) <> ''
      and p2.fecha >= coalesce(p_desde, '-infinity'::timestamptz)
      and p2.fecha <= coalesce(p_hasta, 'infinity'::timestamptz)
      and p2.latitud is not null
      and p2.longitud is not null
    group by g3.nombre
    order by max(p2.fecha) desc
    limit 1
  ) cg2 on cg.nombre is null
  -- Lo más reciente primero: la unidad que reportó hace menos tiempo arriba.
  order by u.fecha desc nulls last, u.placa
  limit greatest(coalesce(p_limite, 500), 1);
$$;

grant execute on function public.agrotrack_estado_unidades_flota(uuid, timestamptz, timestamptz, integer)
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4) VISITAS POR GEOCERCA (observación IV del Ing. Carlos Perez): detalle,
--    estilo Zonar, de cada visita (entrada -> salida) a un polígono dentro
--    del rango, con fecha/hora de entrada, fecha/hora de salida, duración y
--    el desglose apagado / ralentí / viajando de esa visita.
--
--    A diferencia de (1), que lee los eventos de Zonar, aquí la entrada y la
--    salida se detectan con PostGIS: misma receta que agrotrack_lotes_flota
--    (prefilter por bbox -> ST_Contains una sola vez por par) sobre las
--    posiciones GPS del rango, y después las transiciones de estado
--    dentro/fuera de cada par (placa, polígono).
--
--    CRITERIOS (los mismos del resto del archivo):
--      * filtra por incluir_reportes, igual que (2) y (3): tras el UPDATE de
--        la sección 0.5 entran también oficinas y distritos (decisión
--        13/11/2026, igual que Zonar). Un distrito que contiene varios lotes
--        puede mostrar visitas "duplicadas" contra el lote de adentro;
--      * umbral de viaje/ralentí = 5 km/h y encendido = viaje + ralentí,
--        idéntico a agrotrack_lotes_flota;
--      * continuidad <= 10 minutos: un hueco mayor de reportes DENTRO del
--        polígono cierra la visita (igual que un lote con "visitas" nuevas);
--      * duplicados (misma fecha + secuencia) no aportan tiempo;
--      * día y mes en hora de Perú.
--
--    CORTE EN LOS BORDES DEL RANGO (lo pedido en la observación IV):
--      * si la unidad ya estaba dentro al abrir p_desde (su última posición
--        previa cae en el polígono, misma idea que "continuadas" de (1)),
--        la ENTRADA se cuenta en p_desde;
--      * si sigue dentro al cerrar el rango, la SALIDA se cuenta en p_hasta
--        y abierta = true (la UI lo muestra como "En curso");
--      * la salida normal es el primer punto en que la VIMOS fuera del
--        polígono con continuidad (<= 10 min); si la perdimos de vista
--        (hueco > 10 min), la salida queda en el último punto confirmado
--        dentro, que es como también cierra agrotrack_lotes_flota.
--      * sin p_hasta no se puede cerrar: salida = null y duracion = null
--        (abierta = true). Por eso siempre conviene mandar el rango.
--      * la visita exige al menos UNA posición de la unidad dentro del
--        rango: si no reportó nada en el rango (aunque su última posición
--        previa caiga en el polígono) no hay evidencia de que siguió ahí y
--        NO se emite fila; un rastreador apagado dentro de un lote
--        inventaría una visita fantasma todos los días. En cuanto la unidad
--        reporta una vez (dentro o fuera), la visita ya aparece.
--
--    FILTROS: p_placa (una unidad) y p_geocerca (nombre del polígono,
--    tolerante a mayúsculas/minúsculas y a los espacios de los extremos).
--
--    Orden: por entrada ascendente. Sin p_limite: un rango de día/mes queda
--    muy por debajo de las 1000 filas que PostgREST devuelve; si un rango
--    largo superara ese tope, PostgREST cortaría como en cualquier otra RPC
--    (consultar por tramos de día/mes).
-- ---------------------------------------------------------------------------
-- 4.a) MOTOR interno del cálculo de visitas (14/11/2026, optimizado 21/11/2026).
--    Es el mismo cálculo de siempre, pero SIN la validación de membresía:
--    así lo pueden usar el cálculo diario guardado (pg_cron, sin usuario) y
--    el agente de Zonar. NO se expone a anon/authenticated: solo lo llaman
--    las funciones security definer de este archivo y de
--    scripts/agrotrack-visitas-diarias.sql, que sí validan la membresía.
--
--    21/11/2026: la función es SQL simple, SIN `security definer` y SIN
--    cláusula `set search_path`. Cualquiera de las dos (y en particular el SET)
--    impide que PostgreSQL la inline y obliga a ejecutarla como una "caja
--    negra" (Function Scan): 13 s por placa y timeouts del cron. Inlineada,
--    el plan usa el índice (empresa_id, placa, fecha) y tarda ~0,4-0,9 s.
--    Todo se llama con el esquema explícito (public., extensions.) para que
--    siga funcionando con el search_path vacío que usa PostgREST.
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

-- 4.b) La RPC pública de siempre (misma firma y columnas): valida la
--      membresía UNA vez y delega en el motor.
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

-- ---------------------------------------------------------------------------
-- 5) RESPALDO EN BD de las visitas (observación IV del Ing. Carlos Perez):
--    la consola puede guardar el resultado de agrotrack_visitas_geocerca_flota
--    para volver a verlo (o exportarlo) sin recalcular.
--
--    Tabla NUEVA: no se crea ni se modifica ninguna política de RLS existente
--    (no se toca RLS de ninguna tabla ni de ningún otro archivo). Al quedar
--    sin RLS, el único acceso útil es la RPC security definer de abajo, que
--    valida la membresía como el resto de las RPC de este archivo.
--
--    Idempotente: CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS /
--    CREATE OR REPLACE FUNCTION.
-- ---------------------------------------------------------------------------
create table if not exists public.agrotrack_respaldo_visitas (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null,
  rango_desde       timestamptz not null,
  rango_hasta       timestamptz not null,
  placa             text,
  geocerca          text,
  entrada           timestamptz,
  salida            timestamptz,
  duracion_segundos integer,
  apagado_segundos  integer,
  ralenti_segundos  integer,
  viaje_segundos    integer,
  sin_reporte_segundos integer,
  guardado_en       timestamptz not null default now()
);

-- Versión vieja de la tabla (antes de la columna "sin reporte"): se amplía
-- sin tocar datos ni RLS.
alter table if exists public.agrotrack_respaldo_visitas
  add column if not exists sin_reporte_segundos integer;

create index if not exists agrotrack_respaldo_visitas_empresa_rango_idx
  on public.agrotrack_respaldo_visitas (empresa_id, rango_desde, rango_hasta);

drop function if exists public.agrotrack_guardar_respaldo_visitas(uuid, timestamptz, timestamptz, jsonb);

create function public.agrotrack_guardar_respaldo_visitas(
  p_empresa_id uuid,
  p_desde      timestamptz,
  p_hasta      timestamptz,
  p_filas      jsonb
)
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_insertadas integer := 0;
begin
  if p_empresa_id is null or p_desde is null or p_hasta is null then
    raise exception 'agrotrack_guardar_respaldo_visitas: empresa, desde y hasta son obligatorios';
  end if;
  -- El payload debe ser un ARRAY de filas: cualquier otra forma es un error
  -- del llamador, no un respaldo vacío silencioso.
  if p_filas is null or jsonb_typeof(p_filas) <> 'array' then
    raise exception 'agrotrack_guardar_respaldo_visitas: p_filas debe ser un array JSON';
  end if;
  -- Misma regla que la RLS, evaluada UNA sola vez: un no-miembro no guarda nada.
  if not (select public.onboarding_es_miembro(p_empresa_id)) then
    return 0;
  end if;

  -- Borra el respaldo previo del MISMO corte: re-ejecutar con el mismo
  -- (empresa, desde, hasta) reemplaza las filas y nunca duplica.
  delete from public.agrotrack_respaldo_visitas r
  where r.empresa_id = p_empresa_id
    and r.rango_desde = p_desde
    and r.rango_hasta = p_hasta;

  insert into public.agrotrack_respaldo_visitas
    (empresa_id, rango_desde, rango_hasta, placa, geocerca, entrada, salida,
     duracion_segundos, apagado_segundos, ralenti_segundos, viaje_segundos,
     sin_reporte_segundos)
  select
    p_empresa_id,
    p_desde,
    p_hasta,
    left(nullif(btrim(f.elem ->> 'placa'), ''), 40),
    left(nullif(btrim(f.elem ->> 'geocerca'), ''), 120),
    case when coalesce(f.elem ->> 'entrada', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
         then (f.elem ->> 'entrada')::timestamptz end,
    case when coalesce(f.elem ->> 'salida', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
         then (f.elem ->> 'salida')::timestamptz end,
    case when coalesce(f.elem ->> 'duracion_segundos', '') ~ '^-?[0-9]+$'
         then (f.elem ->> 'duracion_segundos')::integer end,
    case when coalesce(f.elem ->> 'apagado_segundos', '') ~ '^-?[0-9]+$'
         then (f.elem ->> 'apagado_segundos')::integer end,
    case when coalesce(f.elem ->> 'ralenti_segundos', '') ~ '^-?[0-9]+$'
         then (f.elem ->> 'ralenti_segundos')::integer end,
    case when coalesce(f.elem ->> 'viaje_segundos', '') ~ '^-?[0-9]+$'
         then (f.elem ->> 'viaje_segundos')::integer end,
    case when coalesce(f.elem ->> 'sin_reporte_segundos', '') ~ '^-?[0-9]+$'
         then (f.elem ->> 'sin_reporte_segundos')::integer end
  from jsonb_array_elements(p_filas) with ordinality as f(elem, ord)
  -- Tope de 5000 filas por respaldo (un mes completo de visitas entra de sobra).
  where f.ord <= 5000
    and jsonb_typeof(f.elem) = 'object';

  get diagnostics v_insertadas = row_count;
  return v_insertadas;
end;
$$;

grant execute on function public.agrotrack_guardar_respaldo_visitas(uuid, timestamptz, timestamptz, jsonb)
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6) GRUPOS DE UNIDADES (observación VI del Ing. Carlos Perez): agrupar las
--    placas en categorías propias (p. ej. "Cosechadoras", "Camiones",
--    "Auxiliares") para poder filtrar los reportes por grupo.
--
--    Tabla NUEVA con clave (empresa_id, placa): una unidad tiene UN grupo por
--    empresa. Tampoco aquí se toca RLS: no se crea ni se modifica ninguna
--    política existente; el acceso útil es por las dos RPC security definer.
-- ---------------------------------------------------------------------------
create table if not exists public.agrotrack_grupos_unidades (
  empresa_id     uuid not null,
  placa          text not null,
  grupo          text not null default '',
  actualizado_en timestamptz not null default now(),
  primary key (empresa_id, placa)
);

drop function if exists public.agrotrack_grupos_unidades(uuid);

create function public.agrotrack_grupos_unidades(p_empresa_id uuid)
returns table (placa text, grupo text)
language sql
stable
security definer
set search_path = public, pg_catalog, pg_temp
as $$
  select g.placa, g.grupo
  from public.agrotrack_grupos_unidades g
  -- Misma regla que la RLS, evaluada UNA sola vez: un no-miembro ve 0 filas.
  where (select public.onboarding_es_miembro(p_empresa_id))
    and g.empresa_id = p_empresa_id
    and btrim(g.grupo) <> ''
  order by g.grupo, g.placa;
$$;

grant execute on function public.agrotrack_grupos_unidades(uuid)
  to anon, authenticated, service_role;

drop function if exists public.agrotrack_guardar_grupo_unidad(uuid, text, text);

create function public.agrotrack_guardar_grupo_unidad(
  p_empresa_id uuid,
  p_placa      text,
  p_grupo      text
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_placa text;
  v_grupo text;
begin
  v_placa := nullif(btrim(coalesce(p_placa, '')), '');
  if v_placa is null then
    raise exception 'agrotrack_guardar_grupo_unidad: la placa es obligatoria';
  end if;
  -- Misma regla que la RLS: un no-miembro no escribe.
  if not (select public.onboarding_es_miembro(p_empresa_id)) then
    return;
  end if;

  -- Normalización: trim, máximo 60 caracteres y primera letra en mayúscula.
  v_grupo := left(btrim(coalesce(p_grupo, '')), 60);
  v_grupo := case
    when v_grupo = '' then ''
    else upper(left(v_grupo, 1)) || substr(v_grupo, 2)
  end;

  if v_grupo = '' then
    -- Grupo vacío o null = quitar la asignación de esa unidad.
    delete from public.agrotrack_grupos_unidades g
    where g.empresa_id = p_empresa_id and g.placa = v_placa;
  else
    insert into public.agrotrack_grupos_unidades (empresa_id, placa, grupo)
    values (p_empresa_id, v_placa, v_grupo)
    on conflict (empresa_id, placa)
    do update set grupo = excluded.grupo, actualizado_en = now();
  end if;
end;
$$;

grant execute on function public.agrotrack_guardar_grupo_unidad(uuid, text, text)
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Comprobaciones (opcionales): deben devolver 28 geocerca, ~129 lotes y
-- una fila por placa con su geocerca actual.
-- ---------------------------------------------------------------------------
-- select * from public.agrotrack_eventos_geocerca_flota('<empresa_id>');
-- select * from public.agrotrack_eventos_geocerca_flota('<empresa_id>',
--           '2026-11-01T00:00:00-05:00', '2026-11-07T23:59:59-05:00', 'dia');
-- select lote, division, unidades, visitas,
--        round(permanencia_segundos / 3600.0, 2) as horas, km_recorridos
--   from public.agrotrack_lotes_flota('<empresa_id>',
--           '2026-11-01T00:00:00-05:00', '2026-11-07T23:59:59-05:00')
--   limit 20;
-- select placa, ultima_fecha, ultimo_evento, geocerca, geocerca_division
--   from public.agrotrack_estado_unidades_flota('<empresa_id>',
--           '2026-11-01T00:00:00-05:00', '2026-11-07T23:59:59-05:00');
