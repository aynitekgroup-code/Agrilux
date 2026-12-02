-- ============================================================================
-- Recálculo de 19–31/10/2026 con el motor de visitas de paso
-- 02/12/2026 · operativo · mismo esquema que el de noviembre
--
-- Se agenda DESPUÉS de que termine recalc-noviembre-paso (dos tareas pesadas
-- a la vez solo saturan la base). Antes de correr, comprobar:
--   select jobname, active from cron.job where jobname like 'recalc-%';
-- Después de subirlo, confirmar la agenda:
--   select jobid, jobname, schedule, active from cron.job where jobname='recalc-octubre';
--
-- Deshacer: select cron.unschedule('recalc-octubre');
-- ============================================================================

do $limpia$
begin
  begin
    perform cron.unschedule('recalc-octubre');
  exception when others then
    null;
  end;
end
$limpia$;

select cron.schedule(
  'recalc-octubre',
  '*/10 * * * *',
  $cmd$
do $bloque$
declare
  v_empresa constant uuid := '9ab3a922-1f29-4f06-be93-d6bd7f2457d1';
  -- OJO al desplegar: esta hora debe ser ANTERIOR a la primera corrida y
  -- POSTERIOR a las marcas de «calculado» que ya existan para esos días.
  v_inicio  constant timestamp := '2026-12-02 12:00:00';
  v_dia     date;
  v_ronda   integer;
begin
  perform set_config('statement_timeout', '600000', true);

  -- Si la corrida anterior sigue trabajando, esta se salta.
  if not pg_try_advisory_xact_lock(771204) then
    return;
  end if;

  for v_ronda in 1..1 loop
    select t.dia into v_dia
      from (
        select distinct dia
          from public.agrotrack_visitas_dia
         where empresa_id = v_empresa
           and dia between date '2026-10-19' and date '2026-10-31'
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
      perform cron.unschedule('recalc-octubre');
      exit;
    end if;

    -- Firma real: (empresa_id uuid, dia date, placa text). placa NULL = día completo.
    perform public.agrotrack_visitas_dia_calcular_interno(v_empresa, v_dia, null);
  end loop;
end
$bloque$;
  $cmd$
);
