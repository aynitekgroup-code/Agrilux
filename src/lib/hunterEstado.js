/** Minutos sin sincronizar Hunter a partir de los cuales se avisa. El cron de
 *  Hunter guarda las 80 unidades de una sola vez y corre cada pocos minutos. */
export const MINUTOS_LATIDO_HUNTER = 15;

/** Días sin reportar a partir de los cuales la unidad se considera inactiva
 *  (no un fallo puntual): más de un mes sin una sola posición. */
export const DIAS_INACTIVA_HUNTER = 30;

/**
 * Situación de la última posición de una unidad, para distinguir
 * «sin reporte reciente» (poco) de «sin reportar» (24 h) e «inactiva» (>30 d).
 * @param {string|null} fecha  fecha de la última posición (ISO)
 * @param {Date} ahora
 * @returns {{codigo: string, etiqueta: string, horas: number|null}}
 */
export function situacionReporteHunter(fecha, ahora = new Date()) {
  const t = Date.parse(fecha || '');
  if (!Number.isFinite(t)) return { codigo: 'sin-datos', etiqueta: 'Sin reporte', horas: null };
  const tAhora = ahora instanceof Date ? ahora.getTime() : Number(ahora);
  const horas = Math.max(0, (tAhora - t) / 3600000);
  if (horas * 60 <= 30) return { codigo: 'reciente', etiqueta: 'Reportando', horas };
  if (horas <= 24) return { codigo: 'sin-reporte-reciente', etiqueta: 'Sin reporte reciente', horas };
  if (horas <= DIAS_INACTIVA_HUNTER * 24) return { codigo: 'sin-reportar', etiqueta: 'Sin reportar', horas };
  return { codigo: 'inactiva', etiqueta: 'Inactiva', horas };
}

/**
 * Frescura de la lectura Hunter (max(actualizado_en)), con el mismo formato
 * del reporte de Zonar. NO usa describirLatido: ese mensaje habla del agente
 * de Zonar y aquí la fuente es la tabla Hunter.
 * @param {string|null} ultimaSincronizacion  max(actualizado_en) de las filas
 * @param {Date} ahora
 * @returns {{texto: string, viejo: boolean}}
 */
export function describirLatidoHunter(ultimaSincronizacion, ahora = new Date()) {
  const t = Date.parse(ultimaSincronizacion || '');
  if (!Number.isFinite(t)) return { texto: 'Hunter aún no ha enviado posiciones en vivo', viejo: true };
  const min = Math.max(0, Math.floor((ahora.getTime() - t) / 60000));
  const hace = min < 1 ? 'hace instantes' : min < 60 ? `hace ${min} min` : `hace ${Math.floor(min / 60)} h ${min % 60} min`;
  return { texto: `leído ${hace}`, viejo: min >= MINUTOS_LATIDO_HUNTER };
}

/** Clasificación orientativa de la última posición, no del trabajo efectivo. */
export function estadoHunter(f, ahora) {
  const situacion = situacionReporteHunter(f?.fecha, ahora);
  if (situacion.codigo === 'sin-reporte-reciente') return 'Sin reporte reciente';
  if (situacion.codigo === 'sin-reportar' || situacion.codigo === 'inactiva' || situacion.codigo === 'sin-datos') {
    return situacion.etiqueta === 'Inactiva' ? 'Inactiva' : situacion.etiqueta === 'Sin reporte' ? 'Sin reporte' : 'Sin reportar';
  }
  if (f.ignicion === false) return 'Apagado';
  if (f.ignicion !== true || f.velocidad_kmh == null || String(f.velocidad_kmh).trim() === '') return 'Desconocido';
  const velocidad = Number(f.velocidad_kmh);
  if (!Number.isFinite(velocidad) || velocidad < 0) return 'Desconocido';
  if (velocidad === 0) return 'Encendido / detenido';
  if (velocidad <= 5) return 'Encendido / movimiento lento';
  return 'En movimiento';
}
