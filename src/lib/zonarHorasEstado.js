/**
 * src/lib/zonarHorasEstado.js
 *
 * Diagnóstico NO FACTURABLE de Stop / Idle / Drive desde puntos importados
 * de Zonar (agrotrack_posiciones). No reproduce exactamente el reporte 4:
 * los estados de esa tabla son eventos, no la clasificación oficial de
 * cada intervalo; los huecos y bordes carecen de evidencia de motor.
 *
 * Hipótesis contrastable (ver docs/zonar-horas-estado.md):
 *
 *   1. Cada instante queda con un estado. Lo fija el último EVENTO DE ESTADO
 *      visto hasta ese instante. Los eventos de geocerca y de alta velocidad
 *      NO cambian el estado: son anotaciones sobre el mismo fix GPS.
 *   2. Varios eventos en el mismo instante (Zonar los emite juntos, con las
 *      mismas coordenadas) se procesan todos y solo se emite un instante.
 *   3. El intervalo entre dos puntos seguidos se acumula en el estado del
 *      punto ANTERIOR.
 *   4. Los extremos del día se ASUMEN Stop para comparar con el cierre
 *      oficial; no equivale a observar una detención.
 *
 * Nunca publicar este resultado como «Zonar oficial» ni usarlo para pagos.
 * Si hay menos de dos instantes se devuelve null.
 */

/** Evento -> estado. El orden importa: «Viaje detenido» antes que «detenido». */
const REGLAS_ESTADO = [
  ['viaje detenido', 'stop'],
  ['inicio de viaje', 'drive'],
  ['conduciendo', 'drive'],
  ['detenido', 'idle'], // "Inmóvil - Detenido"
  ['ignicion encendida', 'idle'],
  ['ignicion apagada', 'stop'],
  ['estacionado', 'stop'],
  ['inmovilidad', 'stop'], // "Alerta de Inmovilidad"
  ['panico', 'stop'], // "Botón de pánico" / "PÁNICO"
];

const normalizar = (v) => String(v ?? '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .trim().toLowerCase();

/** Instante epoch -> "YYYY-MM-DDTHH:mm:ss-05:00" en hora de Perú. */
function isoPeru(ms) {
  const t = new Date(ms - 5 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())}`
    + `T${p(t.getUTCHours())}:${p(t.getUTCMinutes())}:${p(t.getUTCSeconds())}-05:00`;
}

/**
 * Estado que aporta un evento, o null si no cambia nada (geocercas,
 * velocidad, etc.).
 * @param {string} evento
 * @returns {'drive'|'idle'|'stop'|null}
 */
export function estadoDeEvento(evento, variante = 'actual') {
  const texto = normalizar(evento);
  if (!texto) return null;
  if (variante === 'alerta-idle' && texto.includes('inmovilidad')) return 'idle';
  if (variante === 'panico-neutral' && texto.includes('panico')) return null;
  const regla = REGLAS_ESTADO.find(([clave]) => texto.includes(clave));
  return regla ? regla[1] : null;
}

/**
 * Instantes únicos del rango con el estado vigente en cada uno.
 * @param {Array<{fecha: string, evento?: string}>} filas
 * @returns {Array<{t: number, e: 'drive'|'idle'|'stop'}>} ordenado por tiempo
 */
export function serieEstados(filas, variante = 'actual') {
  const orden = (filas || [])
    .map((f) => ({ t: Date.parse(f?.fecha), evento: f?.evento }))
    .filter((f) => Number.isFinite(f.t))
    .sort((a, b) => a.t - b.t);
  const serie = [];
  let actual = 'stop';
  let previo = null;
  for (const p of orden) {
    const nuevo = estadoDeEvento(p.evento, variante);
    if (nuevo) actual = nuevo;
    if (p.t !== previo) {
      serie.push({ t: p.t, e: actual });
      previo = p.t;
    } else {
      serie[serie.length - 1].e = actual; // mismo instante: queda el estado final
    }
  }
  return serie;
}

/**
 * Stop / Idle / Drive de un día calendario de Perú sumando los intervalos
 * entre puntos. Los bordes del día cuentan como Stop.
 *
 * @param {Array<{fecha: string, evento?: string}>} filas puntos del día
 * @param {string} dia 'YYYY-MM-DD' (hora de Perú)
 * @returns {{stop: number, idle: number, drive: number, total: number,
 *            puntos: number, primera: string|null, ultima: string|null}|null}
 *          null si el día no tiene al menos dos puntos
 */
export function horasEstadoDesdePuntos(filas, dia, variante = 'actual') {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dia || ''))) return null;
  const inicio = Date.parse(`${dia}T00:00:00-05:00`);
  if (!Number.isFinite(inicio)) return null;
  const fin = inicio + 86400000 - 1000; // 23:59:59
  // Solo puntos del día: lo de afuera no se mezcla (el borde inferior ya
  // cuenta como Stop y el estado inicial también).
  const delDia = (filas || []).filter((f) => {
    const t = Date.parse(f?.fecha);
    return Number.isFinite(t) && t >= inicio && t <= fin;
  });
  const serie = serieEstados(delDia, variante);
  if (serie.length < 2) return null;

  const acumulado = { stop: 0, idle: 0, drive: 0 };
  for (let i = 1; i < serie.length; i += 1) {
    const dt = (serie[i].t - serie[i - 1].t) / 1000;
    if (dt > 0) acumulado[serie[i - 1].e] += dt;
  }
  // Bordes asumidos Stop SOLO en este diagnóstico; no son Stop observado.
  const primera = Math.max(serie[0].t, inicio);
  const ultima = Math.min(serie[serie.length - 1].t, fin);
  acumulado.stop += Math.max(0, (primera - inicio) / 1000)
    + Math.max(0, (fin - ultima) / 1000);

  const stop = Math.round(acumulado.stop);
  const idle = Math.round(acumulado.idle);
  const drive = Math.round(acumulado.drive);
  return {
    stop,
    idle,
    drive,
    total: stop + idle + drive,
    puntos: serie.length,
    primera: isoPeru(serie[0].t),
    ultima: isoPeru(serie[serie.length - 1].t),
  };
}
