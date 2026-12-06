-- Auditoría de cobertura Hunter por unidad y día. Solo lectura.
-- Cambia el día de la CTE parametros; los límites están en hora de Perú.
-- La presencia de puntos no valida exactitud ni permite liquidar horas.
-- Ejecutar con un usuario miembro para respetar RLS, o en SQL Editor con
-- acceso al proyecto autorizado. No imprime credenciales ni secretos.
with parametros as (
  select date '2026-12-04' as dia
), ventana as (
  select dia,
    (dia::timestamp at time zone 'America/Lima') as desde,
    ((dia + 1)::timestamp at time zone 'America/Lima') as hasta_exclusivo
  from parametros
), puntos as (
  select p.empresa_id, p.equipo_id, count(*) as cantidad,
    min(p.fecha) as primer_punto, max(p.fecha) as ultimo_punto
  from public.agrotrack_hunter_posiciones p cross join ventana v
  where p.fecha >= v.desde and p.fecha < v.hasta_exclusivo
  group by p.empresa_id, p.equipo_id
), resumenes as (
  select r.empresa_id, r.equipo_id,
    count(*) as cantidad_resumenes,
    max(r.resumen->>'total') as duracion_total,
    max(r.actualizado_en) as actualizado_en
  from public.agrotrack_hunter_reportes r cross join ventana v
  where r.desde = v.desde
    and r.hasta = v.hasta_exclusivo - interval '1 second'
  group by r.empresa_id, r.equipo_id
)
select u.unidad, u.equipo_id, v.dia,
  coalesce(p.cantidad, 0) as puntos,
  p.primer_punto, p.ultimo_punto,
  coalesce(r.cantidad_resumenes, 0) as resumenes,
  r.duracion_total, r.actualizado_en,
  case
    when r.equipo_id is null then 'Sin resumen guardado'
    when r.cantidad_resumenes > 1 then 'Resúmenes duplicados: revisar'
    when r.duracion_total is null or trim(r.duracion_total) = '' then 'Duración no informada'
    when trim(r.duracion_total) ~* '^(0+([.,]0+)?[[:space:]]*[hms][[:space:]]*)+$'
      or trim(r.duracion_total) ~ '^0{1,2}:00(:00)?$' then 'Duración cero: revisar'
    when coalesce(p.cantidad, 0) = 0 then 'Resumen sin puntos guardados: revisar'
    else 'Resumen y puntos disponibles'
  end as diagnostico
from public.agrotrack_hunter_estado_vivo u
cross join ventana v
left join puntos p on p.empresa_id = u.empresa_id and p.equipo_id = u.equipo_id
left join resumenes r on r.empresa_id = u.empresa_id and r.equipo_id = u.equipo_id
-- Añade aquí un filtro por empresa_id si el usuario tiene varias empresas.
order by u.unidad, u.equipo_id;
