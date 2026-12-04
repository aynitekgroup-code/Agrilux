/**
 * src/lib/zonarVelocidadesCore.js
 * Núcleo puro del reporte "Velocidades · Zonar" (sin red): se prueba con node.
 *
 * Es ESPEJO de hunterVelocidadesCore: misma especificación para ambas fuentes
 * (una sola regla de negocio), solo cambia de dónde salen los puntos:
 *   * Hunter: puntos crudos por unidad y día;
 *   * Zonar : una fila por (placa, día) que agrega la RPC
 *             agrotrack_velocidades_flota (2 485 puntos/placa/día no caben en
 *             PostgREST, que corta en 1 000 filas).
 *
 * La velocidad llega en km/h desde el proveedor; NUNCA se calcula por
 * distancia/tiempo. Sin dato ≠ 0: un valor nulo se pinta "Sin dato".
 */

// Los umbrales viven en el núcleo de Hunter porque es la especificación
// compartida del reporte de velocidades (un solo lugar para cambiarlos).
export { UMBRAL_VELOCIDAD_DEFECTO, LIMITE_DIAS_VELOCIDADES } from './hunterVelocidadesCore.js';
import { LIMITE_DIAS_VELOCIDADES } from './hunterVelocidadesCore.js';

/** No oculta discrepancias entre el padrón y la etiqueta recibida de Zonar. */
export function resolverAreaVelocidad(maestro, zonar) {
  const m = String(maestro || '').trim();
  const z = String(zonar || '').trim();
  if (m && z && m.localeCompare(z, 'es', { sensitivity: 'base' }) !== 0) {
    return `${m} (padrón) / ${z} (Zonar)`;
  }
  return m || z;
}

/** '2026-11-30' + 1 día (mediodía UTC: evita problemas de husos). */
function masUnDia(yyyy_mm_dd) {
  const d = new Date(`${yyyy_mm_dd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Días de Perú tocados por el rango [desde, hasta] ('YYYY-MM-DDTHH:MM',
 * hora de Perú), cada uno recortado al rango pedido para que las ventanas
 * sean DISJUNTAS: un punto de 23:59:59.999 no puede caer en dos llamadas.
 * Devuelve [] si el rango no es válido o supera el tope de días.
 */
export function diasDelRango(desde, hasta) {
  if (!desde || !hasta || hasta <= desde) return [];
  const primero = desde.slice(0, 10);
  const ultimo = hasta.slice(0, 10);
  const dias = [];
  let d = primero;
  while (d <= ultimo) {
    if (dias.length >= LIMITE_DIAS_VELOCIDADES) return [];
    dias.push({
      dia: d,
      desde: d === primero ? `${desde}:00-05:00` : `${d}T00:00:00-05:00`,
      hasta: d === ultimo ? `${hasta}:59.999-05:00` : `${d}T23:59:59.999-05:00`,
    });
    d = masUnDia(d);
  }
  return dias;
}

const numero = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** Punto dentro de un anillo de coordenadas (ray casting). */
export function dentroAnillo(x, y, anillo) {
  if (!Array.isArray(anillo) || anillo.length < 4) return false;
  let dentro = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i], [xj, yj] = anillo[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

function p(x, y, poligono) {
  return Array.isArray(poligono) && dentroAnillo(x, y, poligono[0])
    && !poligono.slice(1).some((a) => dentroAnillo(x, y, a));
}

/** ¿La geometría (Polygon/MultiPolygon) contiene el punto? */
export function contieneGeometria(geometria, lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  if (geometria?.type === 'Polygon') return p(lon, lat, geometria.coordinates);
  if (geometria?.type === 'MultiPolygon') return geometria.coordinates.some((anillo) => p(lon, lat, anillo));
  return false;
}

/**
 * Nombre de la geocerca que contiene el punto (misma función que usa el
 * reporte de Hunter, para que "Geocerca del máximo" signifique lo mismo en
 * las dos fuentes). Si no cae en ninguna: null → la UI pinta "Sin dato".
 */
export function geocercaDe(lat, lon, geocercas = []) {
  const la = numero(lat), lo = numero(lon);
  if (la == null || lo == null) return null;
  const prioridad = (g) => g.tipo === 'distrito' ? 2 : g.tipo === 'oficina' ? 1 : 0;
  let mejor = null;
  for (const g of geocercas || []) {
    if (g?.activa === false || g?.incluir_reportes === false || !g?.nombre
      || !contieneGeometria(g.geometria, la, lo)) continue;
    if (!mejor || prioridad(g) < prioridad(mejor)
      || (prioridad(g) === prioridad(mejor) && g.nombre.localeCompare(mejor.nombre, 'es') < 0)) mejor = g;
  }
  return mejor?.nombre || null;
}

/** Normaliza una fila de la RPC a números y agrega la geocerca de cada tramo. */
function normalizarFilaRpc(fila, geocercas) {
  const detalle = (Array.isArray(fila?.detalle) ? fila.detalle : [])
    .map((e) => ({
      inicio: e?.inicio || '',
      fin: e?.fin || '',
      velocidad_max: numero(e?.velocidad_max),
      segundos: numero(e?.segundos),
      puntos: numero(e?.puntos),
      latitud: numero(e?.latitud),
      longitud: numero(e?.longitud),
      direccion: String(e?.direccion || ''),
      geocerca: geocercaDe(e?.latitud, e?.longitud, geocercas),
    }));
  return {
    placa: String(fila?.placa || ''),
    dia: String(fila?.dia || ''),
    velocidad_max: numero(fila?.velocidad_max),
    velocidad_promedio_movimiento: numero(fila?.velocidad_promedio_movimiento),
    eventos: numero(fila?.eventos) ?? 0,
    segundos_sobre_umbral: numero(fila?.segundos_sobre_umbral) ?? 0,
    latitud_max: numero(fila?.latitud_max),
    longitud_max: numero(fila?.longitud_max),
    direccion_max: String(fila?.direccion_max || ''),
    detalle,
  };
}

/**
 * Une las filas de la RPC con el padrón de unidades y los días pedidos.
 *
 * @param {Array} filasRpc   filas de agrotrack_velocidades_flota (solo traen
 *                           (placa, día) donde HAY puntos).
 * @param {object} op
 * @param {Array}  op.unidades  [{ placa, unidad }] padrón (para etiquetas y
 *                           filas "Sin dato" de las que no reportaron).
 * @param {Array}  op.dias      ['2026-11-30', ...] días del rango pedido.
 * @param {Array}  op.geocercas geocercas activas de la empresa.
 * @param {boolean} op.soloExcesos si es true, oculta días sin excesos.
 * @returns {Array} filas con la MISMA forma que el reporte de Hunter.
 */
export function construirFilasZonar(filasRpc = [], {
  unidades = [], dias = [], geocercas = [], soloExcesos = false,
} = {}) {
  const etiqueta = new Map((unidades || []).map((u) => [String(u.placa), u.unidad || String(u.placa)]));
  const area = new Map((unidades || []).map((u) => [String(u.placa), u.area || '']));
  const filas = (filasRpc || []).map((cruda) => {
    const f = normalizarFilaRpc(cruda, geocercas);
    const eventoMax = f.detalle.find((e) => e.velocidad_max === f.velocidad_max) || null;
    return {
      equipo_id: f.placa,
      placa: f.placa,
      unidad: etiqueta.get(f.placa) || f.placa,
      area: area.get(f.placa) || '',
      dia: f.dia,
      velocidad_max: f.velocidad_max,
      velocidad_promedio_movimiento: f.velocidad_promedio_movimiento,
      eventos: f.eventos,
      detalle: f.detalle,
      segundos_sobre_umbral: f.segundos_sobre_umbral,
      geocerca_max: geocercaDe(f.latitud_max, f.longitud_max, geocercas) || eventoMax?.geocerca || 'Sin dato',
      direccion_max: f.direccion_max || eventoMax?.direccion || '',
    };
  }).filter((f) => !soloExcesos || f.eventos > 0);

  if (soloExcesos) return filas;

  // Paridad con Hunter: cada unidad del padrón aparece por cada día del
  // rango aunque no tenga puntos; ahí va "Sin dato" (nunca 0 km/h ni
  // "0 eventos" inventados).
  const vistas = new Set(filas.map((f) => `${f.placa}|${f.dia}`));
  const faltantes = [];
  for (const u of unidades || []) {
    const placa = String(u?.placa || '');
    if (!placa) continue;
    for (const dia of dias || []) {
      if (vistas.has(`${placa}|${dia}`)) continue;
      vistas.add(`${placa}|${dia}`);
      faltantes.push({
        equipo_id: placa,
        placa,
        unidad: etiqueta.get(placa) || placa,
        area: area.get(placa) || '',
        dia,
        velocidad_max: null,
        velocidad_promedio_movimiento: null,
        eventos: 0,
        detalle: [],
        segundos_sobre_umbral: 0,
        geocerca_max: 'Sin dato',
        direccion_max: '',
      });
    }
  }
  return [...filas, ...faltantes].sort((a, b) =>
    String(a.unidad).localeCompare(String(b.unidad), 'es') || String(a.dia).localeCompare(String(b.dia)));
}
