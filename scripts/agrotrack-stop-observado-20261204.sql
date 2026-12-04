-- Stop entre dos marcas consecutivas explícitamente "Estacionado" o "Apagado".
-- No atribuye a Stop huecos >10 minutos, tiempo previo/posterior ni Sin reporte.
-- Es una estimación observada de Agrilux; no el resumen oficial de Zonar.
create or replace function public.agrotrack_stop_observado(
  p_empresa_id uuid, p_desde timestamptz, p_hasta timestamptz,
  p_placa text default null
)
returns table (placa text, dia date, stop_segundos bigint, cobertura_segundos bigint, posiciones bigint)
language sql stable security definer set search_path = public, pg_temp
as $$
  with puntos as (
    select p.placa, p.fecha, p.id,
      (lower(p.evento) like '%estacionad%' or lower(p.evento) like '%apagad%') as detenido,
      lag(p.fecha) over w as anterior_fecha,
      lag(lower(p.evento) like '%estacionad%' or lower(p.evento) like '%apagad%') over w as anterior_detenido
    from public.agrotrack_posiciones p
    where (select public.onboarding_es_miembro(p_empresa_id))
      and p.empresa_id = p_empresa_id
      and (p_placa is null or p.placa = p_placa)
      and p.fecha >= p_desde - interval '10 minutes'
      and p.fecha <= p_hasta
    window w as (partition by p.placa order by p.fecha, p.id)
  ), intervalos as (
    select p.placa, d.dia::date as dia, p.detenido, p.anterior_detenido,
      greatest(0, extract(epoch from
        least(p.fecha, p_hasta, (d.dia + interval '1 day') at time zone 'America/Lima')
        - greatest(p.anterior_fecha, p_desde, d.dia at time zone 'America/Lima'))) as segundos
    from puntos p
    cross join lateral generate_series(
      (greatest(p.anterior_fecha, p_desde) at time zone 'America/Lima')::date::timestamp,
      (least(p.fecha, p_hasta) at time zone 'America/Lima')::date::timestamp,
      interval '1 day'
    ) as d(dia)
    where p.anterior_fecha is not null and p.fecha > p.anterior_fecha
      and p.fecha - p.anterior_fecha <= interval '10 minutes'
      and p.fecha > p_desde and p.anterior_fecha < p_hasta
  )
  select i.placa, i.dia,
    sum(i.segundos) filter (where i.detenido and i.anterior_detenido)::bigint as stop_segundos,
    sum(i.segundos)::bigint as cobertura_segundos, count(*)::bigint as posiciones
  from intervalos i group by i.placa, i.dia;
$$;
revoke all on function public.agrotrack_stop_observado(uuid,timestamptz,timestamptz,text) from public;
grant execute on function public.agrotrack_stop_observado(uuid,timestamptz,timestamptz,text) to authenticated;
