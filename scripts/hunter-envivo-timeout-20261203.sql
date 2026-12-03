-- Ajuste aplicado al job de estado vivo Hunter: preserva el comando y sus
-- credenciales; solo cambia el timeout de pg_net de 2 a 15 segundos.
-- El muestreo histórico (job 36) no se modifica.
do $$
declare
  cmd text;
begin
  select command into cmd
  from cron.job
  where jobid = 37
    and jobname = 'agrilux-hunter-prueba-5min'
    and active
    and command like '%/functions/v1/hunter-envivo%';
  if cmd is null or position('timeout_milliseconds := 2000' in cmd) = 0 then
    raise exception 'El job no coincide con la configuración esperada';
  end if;
  perform cron.alter_job(37, command := replace(cmd, 'timeout_milliseconds := 2000', 'timeout_milliseconds := 15000'));
end $$;

-- Reversión: usar el mismo bloque con las dos cadenas de timeout invertidas.
