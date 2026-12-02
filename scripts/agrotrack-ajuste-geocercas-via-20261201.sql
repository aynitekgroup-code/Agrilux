-- ============================================================================
-- AJUSTE DE GEOCERCAS QUE CONTENÍAN CARRETERA (01/12/2026)
--
-- ⚠️  NO EJECUTAR: ESTE CAMBIO FUE REVERTIDO EL MISMO DÍA.
--
--   Carlos revisó el mapa y confirmó que las franjas recortadas (~100 m en
--   Higuerón Bajo B) son área que las máquinas SÍ trabajan; las vías reales
--   son de 20 m como máximo. Las 11 geocercas se restauraron desde el respaldo
--   (0 diferencias) y la subdivisión se refrescó. El script queda como
--   registro del intento y de la lección: no recortar geometría para quitar
--   ruido de tráfico; resolverlo en el cálculo de visitas (velocidad y
--   duración), no en el polígono.
--
-- MOTIVO ORIGINAL (diagnóstico con datos reales):
--   El 59,6 % de las visitas de noviembre duraba < 3 min, pero solo el 4,4 %
--   del tiempo. La causa: varias geocercas incluían la vía pública. Evidencia:
--   dentro de esas geocercas el 75–91 % de los puntos GPS iban a más de
--   20 km/h (promedio 42–68 km/h) y la dirección dominante era LA-111, LA-116
--   o un camino sin nombre.
--
-- MÉTODO (validado, no a ciegas):
--   Para cada geocerca se calculó el corredor de vía con los trazos GPS
--   >= 45 km/h de los últimos 30 días (buffer 8 m). Después se comprobó qué
--   puntos quedaban fuera de la geometría nueva:
--     - Si lo excluido era mayoritariamente tráfico (> 25 km/h), el recorte
--       era correcto (quita visitas falsas de vehículos que pasan).
--     - Si lo excluido iba lento (trabajo real), el recorte se descartaba.
--   Resultado: se aceptaron los recortes con 73–88 % de puntos excluidos
--   > 25 km/h. Peñoncito se revirtió porque lo excluido iba a 17 km/h y solo
--   19 % era rápido (no era vía, era trabajo de borde).
--
-- QUÉ SE APLICÓ (11 geocercas, todas válidas y con geom):
--   1) REDIBUJO por corredor de vía (3):
--        - Huaca de Piedra III : 103,5 -> 92,4 ha (-10,7 %)
--        - Higueron Bajo B    :  70,9 -> 59,9 ha (-15,6 %)
--        - Laura IIC          :  70,3 -> 66,5 ha ( -5,3 %)
--   2) RETRANQUEO (8): buffer negativo en metros para separar el borde de la
--      vía y del jitter GPS:
--        Rosalia I 12 · Rosalia II 8 · Abelardo A 10 · Algodonal I 10 ·
--        Algodonal IA 8 · Zanjon IB 12 · Medano 12 · San Juan 12
--
-- NO SE APLICARON:
--   - Callejon y Cholocal: el recorte automático les quitaría 33,3 % y
--     23,7 % del área (su polígono cruza una red de caminos, no una vía).
--     Requieren redibujo manual con imagen satelital.
--   - Peñoncito: revertido (ver arriba).
--   - San Miguel: 87 % de sus puntos a <30 m del borde y linda con Maicillo,
--     Saman y San Miguel A. Recomendado retranquear 12 m en la próxima tanda.
--   - La Patera: solo 90 puntos en 7 días; falta evidencia de campo.
--   - Distritos y oficinas: no son lotes productivos y no deben contar horas.
--
-- SEGURIDAD:
--   - Respaldo completo en public.agrotrack_geocercas_respaldo_20261201.
--   - Cambios y áreas en public.agrotrack_geocercas_rediseno_20261201
--     (columna accion: redibujo | retranqueo | pendiente_revision | revertido).
--   - El script es re-ejecutable: los INSERT omiten filas ya aplicadas y el
--     UPDATE final solo toca geom_despues no nulo.
--   - Después de aplicar hay que recalcular las visitas de los días afectados
--     y refrescar la subdivisión (este script la refresca al final).
--
-- ROLLBACK (al final del archivo, comentado): restaura geom/geometria desde
-- el respaldo y vuelve a refrescar la subdivisión.
-- ============================================================================

-- 0) Respaldo completo de las geocercas de la empresa (178 filas).
create table if not exists public.agrotrack_geocercas_respaldo_20261201 as
select g.*, now() as respaldado_en
from public.agrotrack_geocercas g
where g.empresa_id = '9ab3a922-1f29-4f06-be93-d6bd7f2457d1';

-- 1) Tabla de cambios (staging + auditoría).
create table if not exists public.agrotrack_geocercas_rediseno_20261201 (
  nombre        text primary key,
  accion        text not null,
  parametro     text,
  geom_antes    extensions.geometry,
  geom_despues  extensions.geometry,
  ha_antes      numeric,
  ha_despues    numeric,
  pct_recortado numeric,
  aplicado      boolean not null default false,
  creado_en     timestamptz not null default now()
);

-- 2) Retranqueos (buffer negativo, en metros). Peñoncito NO va: se revirtió.
insert into public.agrotrack_geocercas_rediseno_20261201
  (nombre, accion, parametro, geom_antes, geom_despues, ha_antes, ha_despues, pct_recortado)
select btrim(g.nombre), 'retranqueo', p.m || ' m', g.geom,
       extensions.ST_MakeValid(extensions.ST_Buffer(g.geom::geography, -p.m, 8)::geometry),
       round((extensions.ST_Area(g.geom::geography) / 10000.0)::numeric, 1),
       round((extensions.ST_Area(extensions.ST_Buffer(g.geom::geography, -p.m, 8)::geography) / 10000.0)::numeric, 1),
       round((100.0 * (1 - extensions.ST_Area(extensions.ST_Buffer(g.geom::geography, -p.m, 8)::geography)
             / extensions.ST_Area(g.geom::geography)))::numeric, 1)
from public.agrotrack_geocercas g
join (values ('Rosalia I', 12), ('Rosalia II', 8), ('Abelardo A', 10), ('Algodonal I', 10),
             ('Algodonal IA', 8), ('Zanjon IB', 12), ('Medano', 12), ('San Juan', 12)) p(nombre, m)
  on btrim(g.nombre) = p.nombre
where g.empresa_id = '9ab3a922-1f29-4f06-be93-d6bd7f2457d1'
  and not exists (
    select 1 from public.agrotrack_geocercas_rediseno_20261201 s
    where s.nombre = btrim(g.nombre) and s.aplicado
  )
on conflict (nombre) do update set
  accion = excluded.accion,
  parametro = excluded.parametro,
  geom_antes = excluded.geom_antes,
  geom_despues = excluded.geom_despues,
  ha_antes = excluded.ha_antes,
  ha_despues = excluded.ha_despues,
  pct_recortado = excluded.pct_recortado;

-- 3) Redibujo: resta la franja de vía (trazos GPS >= 45 km/h, buffer 8 m).
insert into public.agrotrack_geocercas_rediseno_20261201
  (nombre, accion, parametro, geom_antes, geom_despues, ha_antes, ha_despues, pct_recortado)
with defs(nombre) as (values ('Huaca de Piedra III'), ('Higueron Bajo B'), ('Laura IIC')),
geo as (
  select g.id, btrim(g.nombre) nombre, g.geom
  from public.agrotrack_geocercas g
  join defs d on btrim(g.nombre) = d.nombre
  where g.empresa_id = '9ab3a922-1f29-4f06-be93-d6bd7f2457d1'
    and not exists (
      select 1 from public.agrotrack_geocercas_rediseno_20261201 s
      where s.nombre = btrim(g.nombre) and s.aplicado
    )
), pts as (
  select g.nombre, p.placa, p.fecha, p.geom
  from public.agrotrack_posiciones p
  join geo g on p.geom && extensions.ST_Expand(g.geom, 0.003)
  where p.empresa_id = '9ab3a922-1f29-4f06-be93-d6bd7f2457d1'
    and p.fecha >= now() - interval '30 days'
    and p.velocidad >= 45 and p.geom is not null
), seg as (
  select nombre,
         extensions.ST_MakeLine(lag(geom) over (partition by nombre, placa order by fecha), geom) linea,
         fecha - lag(fecha) over (partition by nombre, placa order by fecha) dt
  from pts
), corredor as (
  select nombre, extensions.ST_Union(extensions.ST_Buffer(linea::geography, 8)::geometry) c
  from seg
  where linea is not null and dt between interval '1 minute' and interval '10 minutes'
  group by nombre
), nuevo as (
  select g.nombre, g.geom antes,
         extensions.ST_CollectionExtract(
           extensions.ST_MakeValid(extensions.ST_Difference(g.geom, c.c)), 3) d
  from geo g
  join corredor c using (nombre)
)
select nombre, 'redibujo', 'via >=45 km/h, buffer 8 m', antes, d,
       round((extensions.ST_Area(antes::geography) / 10000.0)::numeric, 1),
       round((extensions.ST_Area(d::geography) / 10000.0)::numeric, 1),
       round((100.0 * (1 - extensions.ST_Area(d::geography) / extensions.ST_Area(antes::geography)))::numeric, 1)
from nuevo
on conflict (nombre) do update set
  accion = excluded.accion,
  parametro = excluded.parametro,
  geom_antes = excluded.geom_antes,
  geom_despues = excluded.geom_despues,
  ha_antes = excluded.ha_antes,
  ha_despues = excluded.ha_despues,
  pct_recortado = excluded.pct_recortado;

-- 4) Pendientes de redibujo manual (no se aplican).
insert into public.agrotrack_geocercas_rediseno_20261201
  (nombre, accion, parametro, geom_antes, geom_despues, ha_antes, ha_despues, pct_recortado)
select btrim(g.nombre), 'pendiente_revision',
       'recorte automatico descartado: ' || p.pct || ' % > 20 %',
       g.geom, null,
       round((extensions.ST_Area(g.geom::geography) / 10000.0)::numeric, 1), null, p.pct
from public.agrotrack_geocercas g
join (values ('Callejon', 33.3), ('Cholocal', 23.7)) p(nombre, pct)
  on btrim(g.nombre) = p.nombre
where g.empresa_id = '9ab3a922-1f29-4f06-be93-d6bd7f2457d1'
  and not exists (
    select 1 from public.agrotrack_geocercas_rediseno_20261201 s
    where s.nombre = btrim(g.nombre) and s.aplicado
  )
on conflict (nombre) do update set
  accion = excluded.accion,
  parametro = excluded.parametro,
  geom_antes = excluded.geom_antes,
  geom_despues = null,
  ha_antes = excluded.ha_antes,
  ha_despues = null,
  pct_recortado = excluded.pct_recortado;

-- 4b) Peñoncito: se revierte el retranqueo de 8 m que sí se había aplicado.
update public.agrotrack_geocercas g
set geom = b.geom, geometria = b.geometria, forma = b.forma
from public.agrotrack_geocercas_respaldo_20261201 b
where g.id = b.id
  and g.empresa_id = '9ab3a922-1f29-4f06-be93-d6bd7f2457d1'
  and btrim(g.nombre) = 'Peñoncito';
update public.agrotrack_geocercas_rediseno_20261201
set accion = 'revertido', aplicado = false,
    parametro = 'retranqueo 8 m revertido: lo excluido iba a 17 km/h y solo 19 % era >25 km/h'
where nombre = 'Peñoncito';

-- 5) Aplicar: geometria (con bbox, que leen los reportes) + forma poligono
--    (el trigger trg_agrotrack_geocerca_geom calcula geom solo con 'poligono').
update public.agrotrack_geocercas g
set geometria = jsonb_set(
      extensions.ST_AsGeoJSON(s.geom_despues, 9)::jsonb,
      '{bbox}',
      to_jsonb(array[
        extensions.ST_XMin(s.geom_despues), extensions.ST_YMin(s.geom_despues),
        extensions.ST_XMax(s.geom_despues), extensions.ST_YMax(s.geom_despues)
      ])
    ),
    forma = 'poligono'
from public.agrotrack_geocercas_rediseno_20261201 s
where g.empresa_id = '9ab3a922-1f29-4f06-be93-d6bd7f2457d1'
  and btrim(g.nombre) = s.nombre
  and s.geom_despues is not null;

update public.agrotrack_geocercas_rediseno_20261201
set aplicado = true
where geom_despues is not null;

-- 6) Refrescar la subdivisión (la usan visitas, lotes y estado actual).
select public.agrotrack_refrescar_geocercas_subdiv() as fragmentos;

-- 7) Verificación rápida.
select btrim(g.nombre) nombre, g.forma,
       (g.geom is not null) con_geom,
       extensions.ST_IsValid(g.geom) valida,
       round((extensions.ST_Area(g.geom::geography) / 10000.0)::numeric, 1) ha,
       count(s.id) fragmentos
from public.agrotrack_geocercas g
left join public.agrotrack_geocercas_subdiv s on s.geocerca_id = g.id
join public.agrotrack_geocercas_rediseno_20261201 r
  on r.nombre = btrim(g.nombre) and r.aplicado
where g.empresa_id = '9ab3a922-1f29-4f06-be93-d6bd7f2457d1'
group by g.id, g.nombre, g.forma, g.geom
order by btrim(g.nombre);

-- 7b) Validación del criterio: de los puntos del 25–30/11 que quedaron fuera
--     de la geometría nueva, qué porcentaje era tráfico (> 25 km/h).
--     Se espera 73–88 % en los aceptados.
with r as (
  select r.nombre, b.geom antes, r.geom_despues despues
  from public.agrotrack_geocercas_rediseno_20261201 r
  join public.agrotrack_geocercas_respaldo_20261201 b on btrim(b.nombre) = r.nombre
  where r.aplicado and r.geom_despues is not null
)
select r.nombre,
       count(*) filter (where not extensions.ST_Contains(r.despues, p.geom)) fuera,
       round(avg(p.velocidad) filter (where not extensions.ST_Contains(r.despues, p.geom))) vel_prom_excluidos,
       round(100.0 * count(*) filter (where not extensions.ST_Contains(r.despues, p.geom) and p.velocidad > 25)
             / nullif(count(*) filter (where not extensions.ST_Contains(r.despues, p.geom)), 0), 0) pct_excluidos_rapidos
from public.agrotrack_posiciones p
join r on extensions.ST_Contains(r.antes, p.geom)
where p.empresa_id = '9ab3a922-1f29-4f06-be93-d6bd7f2457d1'
  and p.fecha >= '2026-11-25 05:00:00+00' and p.fecha < '2026-12-01 05:00:00+00'
  and p.geom is not null
group by 1
order by pct_excluidos_rapidos desc;

-- ============================================================================
-- ROLLBACK (descomentar y ejecutar si hay que volver atrás):
--
-- update public.agrotrack_geocercas g
-- set geometria = b.geometria, geom = b.geom, forma = b.forma
-- from public.agrotrack_geocercas_respaldo_20261201 b
-- where g.id = b.id
--   and g.empresa_id = '9ab3a922-1f29-4f06-be93-d6bd7f2457d1'
--   and exists (
--     select 1 from public.agrotrack_geocercas_rediseno_20261201 r
--     where r.nombre = btrim(g.nombre) and r.aplicado and r.geom_despues is not null
--   );
-- update public.agrotrack_geocercas_rediseno_20261201 set aplicado = false;
-- select public.agrotrack_refrescar_geocercas_subdiv();
-- -- Después del rollback, recalcular las visitas de los días afectados.
-- ============================================================================
