-- Cambia SOLO la cadencia del job existente de estado vivo Hunter.
-- Conserva comando, credenciales, base, propietario y estado activo.
-- Ejecutar únicamente tras comprobar duración, fallos y capacidad del servicio.
-- Reversión: select cron.alter_job(<jobid>, schedule := '*/10 * * * *');
begin;

do $$
declare
  v_jobid bigint;
  v_cantidad integer;
begin
  select count(*), min(jobid) into v_cantidad, v_jobid
  from cron.job
  where jobname = 'agrilux-hunter-prueba-5min'
    and command like '%/functions/v1/hunter-envivo%';

  if v_cantidad <> 1 then
    raise exception 'Se esperaba exactamente un job Hunter de estado vivo; encontrados: %', v_cantidad;
  end if;

  perform cron.alter_job(v_jobid, schedule := '* * * * *');
end $$;

commit;

-- Verificar durante varios minutos: ejecuciones, errores y actualizado_en.
-- El éxito del job HTTP no garantiza que Hunter haya entregado datos nuevos.
