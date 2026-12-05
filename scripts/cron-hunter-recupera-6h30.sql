-- ---------------------------------------------------------------------------
-- cron-hunter-recupera-6h30.sql
-- Idempotente · ejecutar en el SQL Editor de Supabase.
--
-- Programa la Edge Function `hunter-recupera-dia` en lotes de 5 unidades,
-- entre 6:30 y 6:49 a. m. hora de Perú (11:30–11:49 UTC).
-- Se planifican hasta 100 equipos: no asumir cobertura de equipos adicionales.
-- Cada respuesta debe auditarse; el cron por sí solo no acredita completitud.
--
-- ANTES DE EJECUTAR: reemplaza REEMPLAZA_CRON_SECRET por el valor real de
-- CRON_SECRET (supabase secrets list). NUNCA lo subas al repositorio.
--
-- Después de desplegar la función corregida: auditar las respuestas y los
-- recuentos por equipo/día contra Hunter antes de considerar la recuperación
-- completa.
-- ---------------------------------------------------------------------------

do $$
declare
  v_offset integer;
  v_job record;
  v_sql text;
begin
  for v_job in select jobid from cron.job
    where jobname = 'agrilux-hunter-recupera-dia'
      or jobname like 'agrilux-hunter-recupera-dia-%'
  loop
    perform cron.unschedule(v_job.jobid);
  end loop;
  for v_offset in select generate_series(0, 95, 5)
  loop
    v_sql := format(
      $cmd$select net.http_post(
        url := 'https://rtznwwggggjcjfjzqsax.supabase.co/functions/v1/hunter-recupera-dia',
        headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',%L),
        body := jsonb_build_object('offset',%s,'limite',5),
        timeout_milliseconds := 150000
      )$cmd$,
      'REEMPLAZA_CRON_SECRET', v_offset
    );
    perform cron.schedule(
      'agrilux-hunter-recupera-dia-' || lpad(v_offset::text, 3, '0'),
      format('%s 11 * * *', 30 + v_offset / 5),
      v_sql
    );
  end loop;
end $$;
