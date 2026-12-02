-- ============================================================================
-- agrotrack_visitas_dia_cron — versión «solo pendientes» (02/12/2026)
--
-- Qué cambia frente a la versión anterior (scripts/agrotrack-visitas-diarias.sql
-- §7): antes, cada 10 minutos recorría TODOS los días y TODAS las placas con
-- posiciones y recalculaba el día completo aunque no hubiera cambiado nada. Un
-- día tarda 35–90 s, así que la vuelta duraba 120–125 s y se pisaba consigo
-- misma: era una de las dos causas de la saturación de la base del 02/12.
--
-- Ahora:
--   1. Pide a agrotrack_visitas_dia_pendientes_interno solo lo que falta.
--   2. Recalcula placa por placa (no el día completo).
--   3. Se detiene a los 100 s: lo que no alcanzó queda para la vuelta
--      siguiente (el candado es por empresa, no se pisa con la web).
--
-- Reversible: volver a crear la función con el cuerpo de
-- scripts/agrotrack-visitas-diarias.sql §7.
-- ============================================================================

create or replace function public.agrotrack_visitas_dia_cron(p_dias integer default 2)
returns integer
language plpgsql
security definer
set search_path = public, extensions, pg_catalog, pg_temp
as $$
declare
  r         record;
  pend      record;
  v_total   integer := 0;
  v_hoy     date := (now() at time zone 'America/Lima')::date;
  v_desde   date := (now() at time zone 'America/Lima')::date - (greatest(p_dias, 1) - 1);
  v_tope    timestamp := clock_timestamp() + interval '100 seconds';
begin
  for r in
    select distinct pos.empresa_id
      from public.agrotrack_posiciones pos
     where pos.fecha >= (v_desde::timestamp) at time zone 'America/Lima'
       and pos.fecha <  ((v_hoy + 1)::timestamp) at time zone 'America/Lima'
     order by 1
  loop
    exit when clock_timestamp() >= v_tope;

    -- Candado por empresa: no se pisa con la web ni con otro proceso.
    if not pg_try_advisory_xact_lock(hashtext('visitas-dia-' || r.empresa_id::text)) then
      continue;
    end if;

    for pend in
      select v.dia, v.placa
        from public.agrotrack_visitas_dia_pendientes_interno(r.empresa_id, v_desde, v_hoy) v
       order by v.dia, v.placa
    loop
      exit when clock_timestamp() >= v_tope;
      perform public.agrotrack_visitas_dia_calcular_interno(r.empresa_id, pend.dia, pend.placa);
      v_total := v_total + 1;
    end loop;
  end loop;

  return v_total;
end;
$$;

revoke all on function public.agrotrack_visitas_dia_cron(integer) from public, anon, authenticated;
grant execute on function public.agrotrack_visitas_dia_cron(integer) to postgres, service_role;

-- Agenda vigente (ya creada por cron.schedule; aquí queda documentada):
--   jobid 33  agrotrack-visitas-dia          */10 * * * *   select public.agrotrack_visitas_dia_cron(2)
--   jobid 34  agrilux-envivo-1min            */1  * * * *   net.http_post(…/functions/v1/envivo-rapido)
--   jobid 35  agrilux-envivo-5min            */15 * * * *   net.http_post(…/functions/v1/envivo)
--   jobid 36  agrilux-hunter-muestreo        */10 * * * *   net.http_post(…/functions/v1/hunter-muestreo)
--   jobid 37  agrilux-hunter-prueba-5min     */10 * * * *   net.http_post(…/functions/v1/hunter-envivo)
--   jobid 27  agrilux-hunter-recupera-dia    30 11 * * *    net.http_post(…/functions/v1/hunter-recupera-dia)
--
-- Las cadencias de los jobs 35–37 bajaron respecto del 01/12 (eran */5, */2 y
-- */5). Para volver a las anteriores basta cron.schedule con el schedule viejo.
