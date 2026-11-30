-- ---------------------------------------------------------------------------
-- cron-hunter-recupera-6h30.sql
-- Idempotente · ejecutar en el SQL Editor de Supabase.
--
-- Programa la Edge Function `hunter-recupera-dia`, que a las 6:30 a. m. hora
-- de Perú (11:30 UTC) vuelve a pedir a Hunter el día anterior de todas las
-- unidades y guarda los puntos bufferizados que el chip sincronizó después de
-- la medianoche. Así el balance de maquinaria y el mapa no pierden cobertura.
--
-- ANTES DE EJECUTAR: reemplaza REEMPLAZA_CRON_SECRET por el valor real de
-- CRON_SECRET (supabase secrets list). NUNCA lo subas al repositorio.
--
--   select cron.unschedule('agrilux-hunter-recupera-dia');
-- ---------------------------------------------------------------------------

select cron.schedule(
  'agrilux-hunter-recupera-dia',
  '30 11 * * *',
  $$
  select net.http_post(
    url := 'https://rtznwwggggjcjfjzqsax.supabase.co/functions/v1/hunter-recupera-dia',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','REEMPLAZA_CRON_SECRET'),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000
  )
  $$
);