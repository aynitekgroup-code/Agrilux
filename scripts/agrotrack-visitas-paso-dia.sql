-- ============================================================================
-- agrotrack_visitas_paso_dia: visitas de TRÁNSITO (de_paso) de un día
-- Fecha: 02/12/2026
--
-- Para qué: la capa roja del mapa de Agrilux necesita, en UNA sola llamada,
-- las visitas marcadas `de_paso = true` del día (placa, entrada, salida,
-- duración y velocidad promedio). Es una lectura de la tabla diaria: no
-- recalcula polígonos ni toca geometrías, así que responde en milisegundos
-- y no compite con los reportes por PostGIS.
--
-- No borra ni modifica nada: solo devuelve filas.
--
-- Reversible: la función se puede borrar sin afectar datos.
--   drop function if exists public.agrotrack_visitas_paso_dia(uuid, date);
-- ============================================================================

create or replace function public.agrotrack_visitas_paso_dia(
  p_empresa_id uuid,
  p_dia date
)
returns table (
  placa text,
  geocerca text,
  entrada timestamptz,
  salida timestamptz,
  duracion_segundos integer,
  velocidad_promedio_kmh numeric,
  velocidad_max_kmh numeric,
  de_paso boolean
)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select v.placa,
         v.geocerca,
         v.entrada,
         v.salida,
         v.duracion_segundos,
         v.velocidad_promedio_kmh,
         v.velocidad_max_kmh,
         v.de_paso
  from public.agrotrack_visitas_dia v
  where v.empresa_id = p_empresa_id
    and v.dia = p_dia
    and v.de_paso is true
  order by v.entrada;
$$;

comment on function public.agrotrack_visitas_paso_dia(uuid, date) is
  'Visitas de tránsito (de_paso) de un día, para la capa roja del mapa. Solo lectura.';

grant execute on function public.agrotrack_visitas_paso_dia(uuid, date) to authenticated;