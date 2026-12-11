-- ---------------------------------------------------------------------------
-- cron-sentinel.sql (OPCIONAL) — Agrilux Sentinel AI
-- Idempotente · ejecutar en el SQL Editor de Supabase DESPUÉS de aplicar
-- 202612050001_sentinel.sql y 202612080002_sentinel_v2.sql.
--
-- Programa dos trabajos con pg_cron:
--   1) agrilux-sentinel-alertas  (cada 30 min) → envía alertas pendientes
--   2) agrilux-sentinel-reporte  (08:00 hora de Lima) → reporte diario
--
-- Ambos llaman a la Edge Function sentinel-whatsapp con el header
-- x-cron-secret = CRON_SECRET. ANTES DE EJECUTAR: reemplaza
-- REEMPLAZA_CRON_SECRET por el valor real (supabase secrets list).
-- NUNCA lo subas al repositorio.
--
-- Si las funciones no existen, los cron fallan con 404/401 sin romper nada.
-- Para retirarlos:
--   select cron.unschedule('agrilux-sentinel-alertas');
--   select cron.unschedule('agrilux-sentinel-reporte');
-- ---------------------------------------------------------------------------

select cron.schedule(
  'agrilux-sentinel-alertas',
  '*/30 * * * *',
  $$
  select net.http_post(
    url := 'https://rtznwwggggjcjfjzqsax.supabase.co/functions/v1/sentinel-whatsapp?accion=alertas',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-cron-secret', 'REEMPLAZA_CRON_SECRET'
    ),
    body := jsonb_build_object(
      'empresa_id', 'REEMPLAZA_EMPRESA_ID'
    ),
    timeout_milliseconds := 30000
  );
  $$
);

select cron.schedule(
  'agrilux-sentinel-reporte',
  '0 8 * * *',   -- 08:00 UTC = 03:00 en Lima (ajustar a la zona deseada)
  $$
  select net.http_post(
    url := 'https://rtznwwggggjcjfjzqsax.supabase.co/functions/v1/sentinel-whatsapp?accion=reporte',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-cron-secret', 'REEMPLAZA_CRON_SECRET'
    ),
    body := jsonb_build_object(
      'empresa_id', 'REEMPLAZA_EMPRESA_ID',
      'tipo', 'reporte_diario',
      'periodo', to_char(now() at time zone 'America/Lima', 'YYYY-MM-DD'),
      'resumen', jsonb_build_object(
        'fecha', to_char(now() at time zone 'America/Lima', 'YYYY-MM-DD HH24:MI'),
        'simulado', false
      )
    ),
    timeout_milliseconds := 30000
  );
  $$
);

-- Verificación:
-- select jobid, schedule, jobname from cron.job where jobname like 'agrilux-sentinel%';
