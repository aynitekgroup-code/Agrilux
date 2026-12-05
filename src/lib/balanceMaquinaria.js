import { supabase } from './supabase';
import { incorporarCoberturaOficial } from './balanceCobertura';

/**
 * Balance de maquinaria para pagos: 24 h = ENCENDIDO + APAGADO + SIN SEÑAL.
 * Devuelve una fila por unidad con los segundos de cada estado y la lista de
 * huecos sin señal (desde, hasta, segundos).
 */

export const UMBRAL_SIN_SENAL_DEFECTO = 1800; // 30 min: esta flota reporta cada 1–4 h cuando está apagada.

export function balanceDesdeFila(fila) {
  const encendido = Number(fila?.encendido_seg || 0);
  const apagado = Number(fila?.apagado_seg || 0);
  const sinSenal = Number(fila?.sin_senal_seg || 0);
  const total = Number(fila?.total_seg || 0);
  return {
    ...fila,
    encendido_seg: encendido,
    apagado_seg: apagado,
    sin_senal_seg: sinSenal,
    total_seg: total,
    suma_seg: encendido + apagado + sinSenal,
    cuadra: total === 0 || encendido + apagado + sinSenal === total,
    huecos: Array.isArray(fila?.huecos) ? fila.huecos : [],
  };
}

export async function leerBalanceMaquinaria(empresaId, {
  fuente = 'zonar', dia, umbral = UMBRAL_SIN_SENAL_DEFECTO, equipo = '',
} = {}) {
  if (!empresaId || !dia) return [];
  const fn = fuente === 'hunter'
    ? 'agrotrack_balance_maquinaria_hunter'
    : 'agrotrack_balance_maquinaria_flota';
  const params = {
    p_empresa_id: empresaId,
    p_desde: `${dia}T00:00:00-05:00`,
    p_hasta: `${dia}T23:59:59-05:00`,
    p_umbral_seg: umbral,
  };
  if (fuente === 'hunter') params.p_equipo = equipo || null;
  else params.p_placa = equipo || null;
  const { data, error } = await supabase.rpc(fn, params);
  if (error) throw new Error(`No se pudo calcular el balance de maquinaria (${fuente}).`);
  const filas = (data || []).map(balanceDesdeFila);
  if (fuente !== 'zonar') return filas;
  // Importación independiente de GPS: no completar ni distribuir huecos.
  let consulta = supabase.from('zonar_eventos_oficiales')
    .select('placa,dia,stop_segundos,idle_segundos,drive_segundos,total_segundos,sincronizado_en')
    .eq('empresa_id', empresaId).eq('dia', dia).order('placa').limit(1000);
  if (equipo) consulta = consulta.eq('placa', equipo);
  const { data: oficiales, error: oficialError } = await consulta;
  if (oficialError || oficiales?.length >= 1000) {
    return incorporarCoberturaOficial(filas, [], dia).map((f) => ({ ...f, aviso_oficial: 'Resumen oficial no disponible o incompleto.' }));
  }
  return incorporarCoberturaOficial(filas, oficiales || [], dia);
}
