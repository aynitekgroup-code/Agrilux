-- ============================================================================
-- Recálculo de noviembre (13–30/11) con el motor de visitas de paso
-- 02/12/2026 · operativo, no toca geometrías ni borra visitas (las recalcula)
--
-- Por qué pg_cron: el recálculo de UN día tarda 35–90 s y el canal HTTP del
-- Management API se corta a ~100 s (Cloudflare 524). Programado DENTRO de la
-- base no hay techo de tiempo y el resto de los usuarios sigue leyendo con
-- MVCC (los SELECT no esperan los DELETE).
--
-- Qué hace cada corrida (cada 10 minutos, en el minuto 5/15/… para no chocar
-- con el cron de visitas que corre en el minuto 0/10/…; UN día por corrida):
--   1) elige el día pendiente más antiguo: tiene visitas y NINGUNA marcada
--      de_paso, y sin estado recalculado desde que arrancó esta operación;
--   2) llama a agrotrack_visitas_dia_calcular_interno (borra y recalcula SOLO
--      ese día; las filas se reescriben con velocidad y de_paso);
--   3) si no queda ningún día pendiente, se desagenda sola.
-- Un candado transaccional evita que dos corridas se pisen.
--
-- 02/12/2026: se bajó de 2 días por corrida a 1 y de */8 a */10 para no
-- competir con el cron de visitas ni con la app (la base venía saturada).
--
-- Deshacer o parar todo:
--   select cron.unschedule('recalc-noviembre-paso');
-- Ver estado:
--   select jobid, jobname, schedule, active from cron.job
--    where jobname = 'recalc-noviembre-paso';
--   select status, start_time, end_time, return_message
--     from cron.job_run_details
--    where jobid = (select jobid from cron.job where jobname='recalc-noviembre-paso')
--    order by start_time desc limit 5;
-- ============================================================================

-- Quitar cualquier agenda anterior sin abortar si no existía.
do $limpia$
begin
  begin
    perform cron.unschedule('recalc-noviembre-paso');
  exception when others then
    null;
  end;
end
$limpia$;

select cron.schedule(
  'recalc-noviembre-paso',
  '5,15,25,35,45,55 * * * *',
  $cmd$
do $bloque$
declare
  v_empresa constant uuid := '9ab3a922-1f29-4f06-be93-d6bd7f2457d1';
  -- 02/12/2026: los días 13–30 ya tenían marca de «calculado» del MOTOR VIEJO
  -- (00:10–00:41). Con 00:00 el job los saltaba y nunca se recalculaban. Esta
  -- hora es posterior a esas marcas y anterior a la primera corrida del job,
  -- así que los días viejos entran y los que calcule ahora quedan marcados.
  v_inicio  constant timestamp := '2026-12-02 08:15:00';
  v_dia     date;
  v_ronda   integer;
begin
  -- Techo de 10 min por corrida (si la base está muy lenta, corta en vez de
  -- acumular trabajo); solo para esta transacción.
  perform set_config('statement_timeout', '600000', true);
  -- Si la corrida anterior sigue trabajando, esta se salta (xact lock: se
  -- libera sola al terminar la transacción).
  if not pg_try_advisory_xact_lock(771203) then
    return;
  end if;

  for v_ronda in 1..1 loop
    select t.dia into v_dia
      from (
        select distinct dia
          from public.agrotrack_visitas_dia
         where empresa_id = v_empresa
           and dia between date '2026-11-13' and date '2026-11-30'
      ) t
     where not exists (
             select 1 from public.agrotrack_visitas_dia v
              where v.empresa_id = v_empresa and v.dia = t.dia and v.de_paso
           )
       and not exists (
             select 1 from public.agrotrack_visitas_dia_estado e
              where e.empresa_id = v_empresa and e.dia = t.dia
                and e.calculado_en >= v_inicio
           )
     order by t.dia
     limit 1;

    if v_dia is null then
      perform cron.unschedule('recalc-noviembre-paso');
      exit;
    end if;

    -- Firma real: (empresa_id uuid, dia date, placa text). placa NULL = día completo.
    perform public.agrotrack_visitas_dia_calcular_interno(v_empresa, v_dia, null);
  end loop;
end
$bloque$;
  $cmd$
);
