import { supabase } from './supabase';

export async function leerStopObservado(empresaId, desde, hasta, placa = null) {
  const { data, error } = await supabase.rpc('agrotrack_stop_observado', {
    p_empresa_id: empresaId, p_desde: desde, p_hasta: hasta, p_placa: placa,
  });
  if (error) throw new Error(error.message || 'No se pudo consultar Stop observado.');
  if (!Array.isArray(data) || data.length >= 1000) throw new Error('El reporte de Stop podría estar incompleto; reduce el rango.');
  return data;
}
