/** Minutos sin sincronizar Hunter a partir de los cuales se avisa. El cron de
 *  Hunter guarda las 80 unidades de una sola vez y corre cada pocos minutos. */
export const MINUTOS_LATIDO_HUNTER = 15;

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
  const edad = ahora - Date.parse(f.fecha);
  if (!Number.isFinite(edad) || edad < -300000 || edad > 30 * 60000) return 'Sin reporte reciente';
  if (f.ignicion === false) return 'Apagado';
  if (f.ignicion !== true || f.velocidad_kmh == null || String(f.velocidad_kmh).trim() === '') return 'Desconocido';
  const velocidad = Number(f.velocidad_kmh);
  if (!Number.isFinite(velocidad) || velocidad < 0) return 'Desconocido';
  if (velocidad === 0) return 'Encendido / detenido';
  if (velocidad <= 5) return 'Encendido / movimiento lento';
  return 'En movimiento';
}
