/**
 * src/features/agrotrack-geofences/lib/agrotrackReportesGeocercaHunterPuro.js
 * Funciones PURAS de los reportes de geocercas Hunter: sin red, sin Supabase.
 * Las usa `agrotrackReportesGeocercaHunter.js` (que sí consulta la base) y se
 * prueban en `tests/hunterReportesGeocerca.test.mjs`.
 *
 * Reglas:
 *   * una visita con `de_paso` no suma tiempo ni visitas;
 *   * una visita que cruza la medianoche se parte por día en el SQL y aquí se
 *     recorta al rango pedido, repartiendo sus estados en la misma proporción;
 *   * km, puntos y velocidad máxima no se inventan: quedan en null;
 *   * el tiempo sin ignición se informa como «sin reporte», nunca como apagado.
 */
import { codigoArea } from '../../../entities/vehiculo/lib/codigoArea.js';
import { partesLima } from '../../../shared/lib/tiempoLima.js';

export const LIMITE_LOTES_HUNTER = 200;

/** Placa/equipo normalizado: Hunter usa `equipo_id` como placa. */
export function normalizarPlaca(placa) {
  return String(placa || '').trim().toUpperCase();
}

/** Rango de un día calendario de Perú (UTC-5, sin horario de verano). */
export function rangoDiaLima(fecha) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fecha || ''))) return { desde: null, hasta: null };
  return {
    desde: `${fecha}T00:00:00-05:00`,
    hasta: `${fecha}T23:59:59-05:00`,
  };
}

/**
 * Días calendario de Perú que cubre [desde, hasta], en orden.
 * Devuelve [] si las fechas no son válidas.
 */
export function diasLimaDelRango(desde, hasta) {
  const a = partesLima(desde).fecha;
  const b = partesLima(hasta).fecha;
  if (!a || !b || b < a) return [];
  const dias = [];
  let [y, m, d] = a.split('-').map(Number);
  const fin = Date.UTC(...b.split('-').map((n, i) => (i === 1 ? Number(n) - 1 : Number(n))));
  for (;;) {
    const actual = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    dias.push(actual);
    const t = Date.UTC(y, m - 1, d);
    if (t >= fin) break;
    const siguiente = new Date(t + 86400000);
    y = siguiente.getUTCFullYear();
    m = siguiente.getUTCMonth() + 1;
    d = siguiente.getUTCDate();
    if (dias.length > 400) break; // salvavidas ante un rango absurdo
  }
  return dias;
}

/**
 * Límites de la RPC de un día, recortando el primer y último día al rango.
 * `ahora` se puede fijar en los tests para que el recorte sea determinista.
 */
export function limitesDelDia(dia, desde, hasta, primero, ultimo, ahora = Date.now()) {
  const base = rangoDiaLima(dia);
  let d0 = base.desde;
  let d1 = base.hasta;
  if (primero && Date.parse(desde) > Date.parse(base.desde)) d0 = desde;
  if (ultimo && Date.parse(hasta) < Date.parse(base.hasta)) d1 = hasta;
  // Nunca pedir el futuro: una visita abierta «hasta el corte» debe cortar en
  // el instante actual, no a las 23:59 de un día que todavía no terminó.
  if (Date.parse(d1) > ahora) d1 = new Date(ahora).toISOString();
  if (Date.parse(d0) > Date.parse(d1)) d0 = d1;
  return { desde: d0, hasta: d1 };
}

/**
 * Une las filas de eventos de varios días. `unidades` se recalcula con la
 * unión de `equipos` (la RPC devuelve esa columna técnica) para no contar dos
 * veces una unidad que entra en días distintos.
 */
export function fusionarEventosGeocerca(listas, agrupar = 'geocerca') {
  const mapa = new Map();
  for (const filas of listas || []) {
    for (const f of filas || []) {
      const grupo = String(f?.grupo ?? '').trim();
      const clave = grupo;
      if (!mapa.has(clave)) {
        mapa.set(clave, {
          grupo_tipo: f?.grupo_tipo || agrupar,
          grupo,
          entradas: 0,
          salidas: 0,
          unidades: 0,
          ultima_entrada: null,
          _equipos: new Set(),
        });
      }
      const acc = mapa.get(clave);
      acc.entradas += Number(f?.entradas || 0);
      acc.salidas += Number(f?.salidas || 0);
      (Array.isArray(f?.equipos) ? f.equipos : []).forEach((e) => acc._equipos.add(String(e)));
      const fecha = f?.ultima_entrada ? Date.parse(f.ultima_entrada) : NaN;
      if (Number.isFinite(fecha)) {
        const actual = acc.ultima_entrada ? Date.parse(acc.ultima_entrada) : NaN;
        if (!Number.isFinite(actual) || fecha > actual) acc.ultima_entrada = f.ultima_entrada;
      }
    }
  }
  return [...mapa.values()]
    .map(({ _equipos, ...fila }) => ({ ...fila, unidades: _equipos.size }))
    .sort((a, b) => {
      const fa = Date.parse(a.ultima_entrada || '');
      const fb = Date.parse(b.ultima_entrada || '');
      if (Number.isFinite(fb) && (!Number.isFinite(fa) || fb !== fa)) return fb - fa;
      if (Number.isFinite(fa) && !Number.isFinite(fb)) return -1;
      const ta = a.entradas + a.salidas;
      const tb = b.entradas + b.salidas;
      if (tb !== ta) return tb - ta;
      return a.grupo.localeCompare(b.grupo, 'es');
    });
}

/**
 * Pivote puro de visitas a la tabla de lotes (réplica de
 * `agrotrack_lotes_desde_visitas`). Recorta cada visita al rango y reparte sus
 * estados en la misma proporción que el recorte. No inventa km, puntos ni
 * velocidad máxima: esas columnas van en null, como en el respaldo de Zonar.
 */
export function pivotarLotesDesdeVisitas(
  visitas,
  { desde = null, hasta = null, placas = null, limite = LIMITE_LOTES_HUNTER, ahora = Date.now() } = {},
) {
  const t0 = Date.parse(desde || '');
  const t1 = Date.parse(hasta || '');
  const setPlacas = Array.isArray(placas) ? new Set(placas.map(normalizarPlaca)) : null;
  const grupos = new Map();

  for (const v of visitas || []) {
    if (!v || v.de_paso) continue;
    if (setPlacas && !setPlacas.has(normalizarPlaca(v.placa))) continue;
    const entrada = Date.parse(v.entrada || '');
    if (!Number.isFinite(entrada)) continue;
    const salidaCruda = v.salida ? Date.parse(v.salida) : entrada;
    const salida = Number.isFinite(salidaCruda) ? salidaCruda : entrada;
    const ini = Number.isFinite(t0) ? Math.max(entrada, t0) : entrada;
    const fin = Math.min(salida, Number.isFinite(t1) ? t1 : salida, ahora);
    const seg = Math.max(0, (fin - ini) / 1000);
    if (seg <= 0) continue;
    const dur = Math.max(Number(v.duracion_segundos || 0), 1);
    const f = Math.min(1, Math.max(0, seg / dur));
    const nombre = String(v.geocerca || '').trim();
    const clave = nombre;
    if (!grupos.has(clave)) {
      grupos.set(clave, {
        geocerca_id: null,
        lote: nombre,
        division: String(v.division || '').trim() || null,
        anexo: null,
        area_ha: null,
        _placas: new Set(),
        visitas: 0,
        permanencia_segundos: 0,
        apagado_segundos: 0,
        ralenti_segundos: 0,
        viaje_segundos: 0,
        sin_reporte_segundos: 0,
        km_recorridos: null,
        puntos: null,
        vel_max_kmh: null,
        primera_visita: null,
        ultima_visita: null,
      });
    }
    const acc = grupos.get(clave);
    acc._placas.add(String(v.placa || ''));
    if (!v.continua_dia_anterior || (Number.isFinite(t0) && entrada <= t0)) acc.visitas += 1;
    acc.permanencia_segundos += seg;
    acc.apagado_segundos += Number(v.apagado_segundos || 0) * f;
    acc.ralenti_segundos += Number(v.ralenti_segundos || 0) * f;
    acc.viaje_segundos += Number(v.viaje_segundos || 0) * f;
    acc.sin_reporte_segundos += Number(v.sin_reporte_segundos || 0) * f;
    if (!acc.primera_visita || ini < Date.parse(acc.primera_visita)) acc.primera_visita = new Date(ini).toISOString();
    if (!acc.ultima_visita || fin > Date.parse(acc.ultima_visita)) acc.ultima_visita = new Date(fin).toISOString();
  }

  return [...grupos.values()]
    .map(({ _placas, ...fila }) => ({
      ...fila,
      unidades: _placas.size,
      permanencia_segundos: Math.round(fila.permanencia_segundos),
      apagado_segundos: Math.round(fila.apagado_segundos),
      ralenti_segundos: Math.round(fila.ralenti_segundos),
      viaje_segundos: Math.round(fila.viaje_segundos),
      sin_reporte_segundos: Math.round(fila.sin_reporte_segundos),
    }))
    .sort((a, b) => b.permanencia_segundos - a.permanencia_segundos
      || String(a.lote).localeCompare(String(b.lote), 'es'))
    .slice(0, Math.max(Number(limite) || LIMITE_LOTES_HUNTER, 1));
}

/**
 * Filas planas para el Excel de «Tiempo en cada lote» (mismas columnas que
 * `agrotrack_permanencias_lote_excel`).
 */
export function mapearVisitasAPermanencias(visitas, { placas = null } = {}) {
  const setPlacas = Array.isArray(placas) ? new Set(placas.map(normalizarPlaca)) : null;
  return (visitas || [])
    .filter((v) => v && !v.de_paso)
    .filter((v) => !setPlacas || setPlacas.has(normalizarPlaca(v.placa)))
    .map((v) => {
      const { fecha, hora } = partesLima(v.entrada);
      return {
        fecha_entrada: fecha,
        hora_entrada: hora.slice(0, 5),
        grupo: String(v.geocerca || '').trim(),
        area_cod: codigoArea(v.unidad, v.placa),
        placa: String(v.placa || '').trim(),
        nombre: String(v.unidad || v.placa || '').trim(),
        division: String(v.division || '').trim(),
        duracion_horas_decimal: Math.round((Number(v.duracion_segundos || 0) / 3600) * 100) / 100,
      };
    });
}
