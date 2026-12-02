-- ============================================================================
-- agrotrack_periodo_flota: versión RÁPIDA (02/12/2026)
--
-- Por qué: la definición anterior hacía min(fecha), max(fecha) y count(*)
-- sobre TODA la tabla agrotrack_posiciones en cada carga de la pantalla de
-- flota. Con la base ocupada (recálculo de visitas, reportes) pasaba de 15 s
-- y la pantalla quedaba sin unidades:
--   "No se pudo leer el periodo: La consulta excedió 15 s"
--
-- Cambio: solo el rango de fechas va con dos sentencias que usan el índice
-- btree (empresa_id, fecha) y responden en milisegundos. `registros` deja de
-- contar toda la tabla (count(*) barría ~150 k filas) y pasa a 0 con aviso
-- explícito: es un contador informativo que ninguna pantalla muestra, y
-- "Sin dato" es más honesto que un número que tarda 15 s o inventa.
--
-- No toca datos ni geometrías. Reversible: volver a
-- scripts/agrotrack-posiciones-resumen.sql.
-- ============================================================================

drop function if exists public.agrotrack_periodo_flota(uuid);

create function public.agrotrack_periodo_flota(p_empresa_id uuid)
returns table (
  desde      timestamptz,
  hasta      timestamptz,
  unidades   bigint,
  registros  bigint
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  -- Un no-miembro ve 0 filas (misma regla que la RLS, evaluada una vez).
  if not public.onboarding_es_miembro(p_empresa_id) then
    return query select null::timestamptz, null::timestamptz, 0::bigint, 0::bigint;
    return;
  end if;

  return query
  select
    (select min(p.fecha) from public.agrotrack_posiciones p
      where p.empresa_id = p_empresa_id) as desde,
    (select max(p.fecha) from public.agrotrack_posiciones p
      where p.empresa_id = p_empresa_id) as hasta,
    coalesce((
      select count(*) from (
        select placa from public.agrotrack_grupos_unidades
          where empresa_id = p_empresa_id
        union
        select placa from public.agrotrack_estado_vivo
          where empresa_id = p_empresa_id
        union
        select placa from public.agrotrack_vehiculos
          where empresa_id = p_empresa_id and activo is true
      ) u
    ), 0)::bigint as unidades,
    0::bigint as registros;  -- antes count(*) de toda la tabla: 15 s. Sin dato.
end;
$$;

comment on function public.agrotrack_periodo_flota(uuid) is
  'Rango de fechas y unidades de la empresa. Rápido: min/max por índice; registros = 0 (sin dato) para no barrer toda la tabla.';

grant execute on function public.agrotrack_periodo_flota(uuid)
  to anon, authenticated, service_role;