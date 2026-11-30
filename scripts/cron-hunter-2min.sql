-- ---------------------------------------------------------------------------
-- cron-hunter-2min.sql
-- Idempotente · ejecutar en el SQL Editor de Supabase.
--
-- Programa la Edge Function `hunter-muestreo` (foto completa de Hunter cada
-- 2 MINUTOS) con el mismo mecanismo que `envivo-rapido`:
-- pg_cron + net.http_post con header x-cron-secret.
--
-- Antes de ejecutar:
--   1) scripts/agrotrack-hunter-posiciones.sql (tabla + RPC).
--   2) Reemplaza REEMPLAZA_CRON_SECRET por el valor real del secret CRON_SECRET
--      (supabase secrets list). NUNCA lo subas al repositorio.
--
-- La foto completa tarda unos segundos; 2 minutos deja margen de sobra frente
-- al timeout de 50 s. Si la función no existe, el cron falla con 404/401 sin
-- romper nada:
--   select cron.unschedule('agrilux-hunter-muestreo');
--
-- Nota: cron.schedule con el mismo jobname reemplaza el anterior, así que
-- volver a ejecutar este bloque reprograma sin duplicar.
-- ---------------------------------------------------------------------------

select cron.schedule(
  'agrilux-hunter-muestreo',
  '*/2 * * * *',
  $$
  select net.http_post(
    url := 'https://rtznwwggggjcjfjzqsax.supabase.co/functions/v1/hunter-muestreo',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','REEMPLAZA_CRON_SECRET'),
    body := '{}'::jsonb,
    timeout_milliseconds := 50000
  )
  $$
);