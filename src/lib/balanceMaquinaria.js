import { supabase } from './supabase';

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
  return (data || []).map(balanceDesdeFila);
}