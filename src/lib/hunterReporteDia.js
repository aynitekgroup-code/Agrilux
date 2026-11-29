/**
 * src/lib/hunterReporteDia.js
 *
 * Distingue en la tabla diaria Hunter si la unidad **reportó** durante el día
 * o si simplemente **no hay evidencia** de reporte. Es la respuesta al caso en
 * que una máquina aparece sin horas: «sin actividad» y «sin reporte» no son lo
 * mismo y no deben leerse igual al pagar o revisar partes diarios.
 *
 * Reglas (solo lectura de lo que Hunter devolvió; no interpreta actividad):
 *   - pendiente / error  → aún no se puede afirmar nada.
 *   - 0 puntos           → Hunter no devolvió posiciones: SIN REPORTE.
 *   - 1 punto            → hubo reporte, pero no alcanza para estimar intervalos.
 *   - 2+ puntos          → reportó; la actividad se ve en las columnas de horas.
 *
 * Nunca devuelve «0 h de actividad» por falta de datos: eso queda en
 * «Transcurrido sin determinar» de la tabla.
 */

const CLASIFICACIONES = {
  consultando: { codigo: 'consultando', etiqueta: 'Consultando…', clase: 'text-slate-500', reporto: null, detalle: 'La consulta aún no termina.' },
  error: { codigo: 'error', etiqueta: 'Error al consultar', clase: 'text-red-700', reporto: null, detalle: 'Hunter no respondió para esta unidad; no hay conclusión posible.' },
  'sin-reporte': { codigo: 'sin-reporte', etiqueta: 'Sin reporte', clase: 'text-rose-700', reporto: false, detalle: 'Hunter no devolvió posiciones para el día: no hubo reporte, no actividad en cero.' },
  insuficiente: { codigo: 'insuficiente', etiqueta: 'Puntos insuficientes', clase: 'text-amber-700', reporto: true, detalle: 'Hubo reporte, pero con menos de 2 posiciones no se puede estimar ningún intervalo.' },
  reporto: { codigo: 'reporto', etiqueta: 'Reportó', clase: 'text-emerald-700', reporto: true, detalle: 'Reportó con posiciones suficientes para estimar intervalos.' },
};

/**
 * @param {{estado?: string, puntos?: number}} fila  fila de la tabla diaria Hunter
 * @returns {{codigo: string, etiqueta: string, clase: string, reporto: boolean|null, detalle: string}}
 */
export function clasificarReporteDia(fila) {
  if (!fila || fila.estado === 'pendiente') return CLASIFICACIONES.consultando;
  if (fila.estado === 'error') return CLASIFICACIONES.error;
  const puntos = Number(fila.puntos);
  if (!Number.isFinite(puntos) || puntos <= 0) return CLASIFICACIONES['sin-reporte'];
  if (puntos < 2) return CLASIFICACIONES.insuficiente;
  return CLASIFICACIONES.reporto;
}

/**
 * Resumen para el pie de la tabla: cuántas reportaron, cuántas no y cuántas
 * quedaron sin concluir.
 * @param {Array<{estado?: string, puntos?: number}>} filas
 */
export function resumenReporteDia(filas = []) {
  const conteo = { reporto: 0, sinReporte: 0, pendiente: 0, total: filas.length };
  for (const f of filas) {
    const c = clasificarReporteDia(f);
    if (c.codigo === 'reporto' || c.codigo === 'insuficiente') conteo.reporto += 1;
    else if (c.codigo === 'sin-reporte') conteo.sinReporte += 1;
    else conteo.pendiente += 1;
  }
  return conteo;
}
