import { supabase } from './supabase';

/** Solo días cerrados completos: una cifra diaria oficial no se prorratea. */
export async function leerEventosOficiales(empresaId, desde, hasta, placa = null) {
  const inicio = String(desde || '').slice(0, 10);
  const fin = String(hasta || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio) || !/^\d{4}-\d{2}-\d{2}$/.test(fin)) return [];
  const filas = [];
  for (let offset = 0; offset < 5000; offset += 500) {
    let q = supabase.from('zonar_eventos_oficiales')
      .select('placa,dia,stop_segundos,idle_segundos,drive_segundos,total_segundos,sincronizado_en')
      .eq('empresa_id', empresaId).gte('dia', inicio).lte('dia', fin)
      .order('dia').order('placa').range(offset, offset + 499);
    if (placa) q = q.eq('placa', placa);
    const { data, error } = await q;
    if (error) throw new Error(error.message || 'No se pudo leer el resumen oficial.');
    filas.push(...(data || []));
    if (!data || data.length < 500) return filas;
  }
  throw new Error('El resumen oficial excede 5000 filas; reduce el rango.');
}
