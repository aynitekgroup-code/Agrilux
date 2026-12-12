/**
 * src/lib/hunterAuditoria.js
 * Llamada a la RPC de auditoría Hunter (`agrotrack_hunter_auditoria_flota`).
 *
 * Lee solo las posiciones y resúmenes ya guardados en Agrilux: no inicia
 * sesión en el portal Hunter ni descarga puntos. El cálculo se ejecuta
 * únicamente cuando la persona pulsa «Calcular reporte».
 */
import { supabase } from './supabase';
import { compararFilaAuditoriaHunter } from '../features/agrotrack-fleet/lib/hunterAuditoriaPuro.js';

/** Tope por llamada (ms): un día con ~10.000 puntos debe responder antes. */
const TIMEOUT_RPC_MS = 20000;

function mensajeDeError(error) {
  const detalle = error?.message || String(error);
  if (/failed to fetch|networkerror|network request failed/i.test(detalle)) {
    return 'Sin conexión con Supabase. Revisa tu red y reintenta.';
  }
  if (
    error?.code === 'PGRST202'
    || /could not find the function|function .* does not exist|does not exist/i.test(detalle)
  ) {
    return 'Falta ejecutar scripts/agrotrack-hunter-auditoria.sql en el SQL Editor de Supabase.';
  }
  if (/statement timeout|canceling statement|due to timeout/i.test(detalle)) {
    return 'La auditoría tardó más de los 8 s que Supabase permite. Elige un solo día o una sola unidad.';
  }
  if (/permission denied|row-level security/i.test(detalle)) {
    return 'Sin permiso sobre las posiciones Hunter para esta empresa activa.';
  }
  return `No se pudo calcular la auditoría Hunter: ${detalle}`;
}

/**
 * Compara el resumen oficial Hunter de un día con el cálculo desde posiciones.
 * @param {string} empresaId
 * @param {{dia: string, equipo?: string|null}} opciones
 * @returns {Promise<Array>} filas ya derivadas por `compararFilaAuditoriaHunter`
 */
export async function calcularAuditoriaHunter(empresaId, { dia, equipo = null } = {}) {
  if (!empresaId || !dia) return [];
  const controller = new AbortController();
  const reloj = setTimeout(() => controller.abort(), TIMEOUT_RPC_MS);
  let data = null;
  let error = null;
  try {
    ({ data, error } = await supabase
      .rpc('agrotrack_hunter_auditoria_flota', {
        p_empresa_id: empresaId,
        p_dia: dia,
        p_equipo: equipo || null,
      })
      .abortSignal(controller.signal));
  } catch (e) {
    error = controller.signal.aborted
      ? { message: `sin respuesta en ${TIMEOUT_RPC_MS / 1000} s` }
      : e;
  } finally {
    clearTimeout(reloj);
  }
  if (error) throw new Error(mensajeDeError(error));
  return (data || []).map(compararFilaAuditoriaHunter);
}
