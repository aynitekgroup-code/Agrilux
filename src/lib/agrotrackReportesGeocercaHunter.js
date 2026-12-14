/**
 * src/lib/agrotrackReportesGeocercaHunter.js
 * Reportes de geocercas para HUNTER 360 con las MISMAS columnas que los de
 * Zonar, para que las tarjetas de Geocercas se rendericen con el mismo
 * componente (`FleetGeofenceReports`).
 *
 * La fuente es el histórico propio `public.agrotrack_hunter_posiciones` (no se
 * vuelve a consultar el portal Hunter). Las RPC viven en
 * `scripts/agrotrack-hunter-geocercas-reportes.sql`:
 *   1) agrotrack_hunter_eventos_geocerca_flota
 *   2) agrotrack_hunter_lotes_flota
 *   3) agrotrack_hunter_visitas_geocerca_flota
 *   4) agrotrack_hunter_periodo
 *
 * Reglas de cálculo (documentadas también en el SQL):
 *   * una posición sin `ignicion` es "sin reporte": NUNCA se reparte como
 *     apagado/ralentí/viaje;
 *   * un tramo > 10 min no acredita tiempo (queda como hueco);
 *   * el estado del tramo es el del punto final en lotes y el del punto donde
 *     empieza en visitas, igual que la flota de Zonar;
 *   * la unidad es el `equipo_id` de Hunter: no existe mapeo a placa de Zonar.
 *
 * Las consultas pesadas se hacen DÍA POR DÍA (statement_timeout de 8 s de
 * Supabase). El resultado de varios días se une en el navegador con funciones
 * puras probadas en tests/*.test.mjs.
 */
import { supabase } from './supabase';
import { llamarRpcReporte } from './rpcReportes.js';
import { rangoDeDiasCompletos } from './agrotrackReportesGeocerca';
import {
  LIMITE_LOTES_HUNTER,
  diasLimaDelRango,
  limitesDelDia,
  fusionarEventosGeocerca,
  pivotarLotesDesdeVisitas,
  mapearVisitasAPermanencias,
} from '../features/agrotrack-geofences/lib/agrotrackReportesGeocercaHunterPuro';

// Se reexportan para que las tarjetas y los tests tengan un único punto de
// entrada, aunque la lógica pura viva en el módulo sin red.
export {
  LIMITE_LOTES_HUNTER,
  diasLimaDelRango,
  limitesDelDia,
  fusionarEventosGeocerca,
  pivotarLotesDesdeVisitas,
  mapearVisitasAPermanencias,
};

export const LIMITE_EVENTOS_GEOCERCA_HUNTER = 500;
export const LIMITE_VISITAS_HUNTER = 1000;
export const LIMITE_PERMANENCIAS_HUNTER = 1000;

/** Tope de días por solicitud: cada día es una RPC y la cola es secuencial. */
export const MAX_DIAS_HUNTER = 31;

/** Tope por llamada RPC (ms): evita el "Calculando..." eterno. */
const TIMEOUT_RPC_MS = 15000;

function mensajeDeError(error, contexto) {
  const detalle = error?.message || String(error);
  if (/failed to fetch|networkerror|network request failed/i.test(detalle)) {
    return `${contexto}: sin conexión con Supabase. Revisa tu red y reintenta.`;
  }
  if (
    error?.code === 'PGRST202' ||
    /could not find the function|function .* does not exist|does not exist/i.test(detalle)
  ) {
    return 'Falta ejecutar scripts/agrotrack-hunter-geocercas-reportes.sql en el SQL Editor de Supabase.';
  }
  if (/postgis|st_covers|st_makepoint|st_setsrid/i.test(detalle)) {
    return 'PostGIS no está disponible en la base. Ejecuta scripts/agrotrack-hunter-geocercas-reportes.sql en el SQL Editor de Supabase.';
  }
  if (/statement timeout|canceling statement|due to timeout/i.test(detalle)) {
    return 'El cálculo Hunter tardó más de los 8 s que Supabase permite. Reduce el rango (por ejemplo a un día).';
  }
  if (error?.code === '42P01' || /schema cache|relation .* does not exist/i.test(detalle)) {
    return 'Falta la tabla agrotrack_hunter_posiciones o agrotrack_geocercas_subdiv en esta base.';
  }
  if (/permission denied|row-level security/i.test(detalle)) {
    return 'Sin permiso sobre agrotrack_hunter_posiciones para esta empresa activa.';
  }
  return `${contexto}: ${detalle}`;
}

async function ejecutarRpcHunter(nombre, params, contexto) {
  const controller = new AbortController();
  const reloj = setTimeout(() => controller.abort(), TIMEOUT_RPC_MS);
  let data = null;
  let error = null;
  try {
    ({ data, error } = await supabase.rpc(nombre, params).abortSignal(controller.signal));
  } catch (e) {
    error = controller.signal.aborted
      ? { message: `sin respuesta en ${TIMEOUT_RPC_MS / 1000} s; revisa tu conexión` }
      : e;
  } finally {
    clearTimeout(reloj);
  }
  if (error) throw new Error(mensajeDeError(error, contexto));
  return data || [];
}

function llamarRpcHunter(nombre, params, contexto) {
  return llamarRpcReporte(nombre, params, contexto, ejecutarRpcHunter);
}

function validarDias(desde, hasta) {
  const dias = diasLimaDelRango(desde, hasta);
  if (!dias.length) return [];
  if (dias.length > MAX_DIAS_HUNTER) {
    throw new Error(
      `Hunter admite hasta ${MAX_DIAS_HUNTER} días por solicitud (elegiste ${dias.length}). `
      + 'Reduce el rango: cada día se calcula por separado para no saturar la base.',
    );
  }
  return dias;
}

/**
 * Periodo real con posiciones Hunter (para precargar el selector de fecha).
 * @returns {{desde: string|null, hasta: string|null}}
 */
export async function obtenerPeriodoHunter(empresaId) {
  if (!empresaId) return { desde: null, hasta: null };
  const filas = await llamarRpcHunter(
    'agrotrack_hunter_periodo',
    { p_empresa_id: empresaId },
    'No se pudo leer el periodo Hunter',
  );
  const fila = Array.isArray(filas) ? filas[0] : null;
  return { desde: fila?.desde || null, hasta: fila?.hasta || null };
}

/**
 * Entradas y salidas de geocerca deducidas del cruce punto-polígono.
 * @returns filas { grupo_tipo, grupo, entradas, salidas, unidades, ultima_entrada }
 */
export async function obtenerEventosGeocercaHunter(
  empresaId,
  { desde = null, hasta = null, agrupar = 'geocerca', limite = LIMITE_EVENTOS_GEOCERCA_HUNTER, placas = null } = {},
) {
  if (!empresaId || !desde || !hasta) return [];
  // [] = el grupo elegido no tiene unidades; null = todas.
  if (Array.isArray(placas) && placas.length === 0) return [];
  const paramsBase = { p_empresa_id: empresaId, p_agrupar: agrupar, p_limite: limite };
  if (Array.isArray(placas) && placas.length) paramsBase.p_placas = placas;
  const contexto = 'No se pudo cargar el reporte de entradas y salidas de Hunter';

  const dias = validarDias(desde, hasta);
  const completo = rangoDeDiasCompletos(desde, hasta);
  // Un rango parcial se pide tal cual (la RPC recorta con p_desde/p_hasta);
  // un rango de días completos se parte por día para respetar los 8 s.
  if (!completo || dias.length <= 1) {
    return llamarRpcHunter(
      'agrotrack_hunter_eventos_geocerca_flota',
      { ...paramsBase, p_desde: desde, p_hasta: hasta },
      contexto,
    );
  }

  const listas = [];
  for (let i = 0; i < dias.length; i += 1) {
    const { desde: d0, hasta: d1 } = limitesDelDia(dias[i], desde, hasta, i === 0, i === dias.length - 1);
    listas.push(await llamarRpcHunter(
      'agrotrack_hunter_eventos_geocerca_flota',
      { ...paramsBase, p_desde: d0, p_hasta: d1 },
      contexto,
    ));
  }
  return fusionarEventosGeocerca(listas, agrupar).slice(0, limite);
}

/**
 * Visitas por geocerca (una fila por visita y por día de Perú), con las
 * mismas 16 columnas que `agrotrack_visitas_dia_flota`. Se pide día por día;
 * la primera y la última jornada se recortan al rango exacto, de modo que una
 * visita abierta queda marcada `abierta` y su `salida` es el corte pedido.
 * @returns filas { dia, placa, unidad, geocerca, division, entrada, salida,
 *                  duracion_segundos, apagado_segundos, ralenti_segundos,
 *                  viaje_segundos, sin_reporte_segundos, abierta,
 *                  continua_dia_anterior, velocidad_promedio_kmh, de_paso }
 */
export async function obtenerVisitasGeocercaHunter(
  empresaId,
  { desde = null, hasta = null, placa = '', geocerca = '', incluirPaso = false } = {},
) {
  if (!empresaId || !desde || !hasta) return [];
  const dias = validarDias(desde, hasta);
  if (!dias.length) return [];
  const contexto = 'No se pudieron cargar las visitas por geocerca de Hunter';
  const todas = [];
  for (let i = 0; i < dias.length; i += 1) {
    const { desde: d0, hasta: d1 } = limitesDelDia(dias[i], desde, hasta, i === 0, i === dias.length - 1);
    let offset = 0;
    for (;;) {
      const filas = await llamarRpcHunter(
        'agrotrack_hunter_visitas_geocerca_flota',
        {
          p_empresa_id: empresaId,
          p_desde: d0,
          p_hasta: d1,
          p_placa: placa || null,
          p_geocerca: geocerca || null,
          p_offset: offset,
          p_limite: LIMITE_VISITAS_HUNTER,
          p_incluir_paso: Boolean(incluirPaso),
        },
        contexto,
      );
      if (!Array.isArray(filas) || filas.length === 0) break;
      todas.push(...filas);
      if (filas.length < LIMITE_VISITAS_HUNTER) break;
      offset += LIMITE_VISITAS_HUNTER;
    }
  }
  return todas;
}

/**
 * Tiempo dentro de cada lote. Para días completos se pivota desde las visitas
 * (igual que `agrotrack_lotes_desde_visitas` de Zonar): así una visita que
 * cruza la medianoche no duplica unidades ni visitas. Con franja horaria se
 * usa la RPC en vivo, que sí aplica las horas exactas.
 * @returns filas { geocerca_id, lote, division, anexo, area_ha, unidades,
 *                  visitas, permanencia_segundos, apagado_segundos,
 *                  ralenti_segundos, viaje_segundos, sin_reporte_segundos,
 *                  km_recorridos, puntos, vel_max_kmh, primera_visita,
 *                  ultima_visita }
 */
export async function obtenerLotesFlotaHunter(
  empresaId,
  { desde = null, hasta = null, placas = null, horaDesde = '', horaHasta = '', limite = LIMITE_LOTES_HUNTER } = {},
) {
  if (!empresaId || !desde || !hasta) return [];
  if (Array.isArray(placas) && placas.length === 0) return [];
  const sinFranja = !horaDesde && !horaHasta;

  if (sinFranja && rangoDeDiasCompletos(desde, hasta)) {
    const visitas = await obtenerVisitasGeocercaHunter(empresaId, { desde, hasta });
    const filas = pivotarLotesDesdeVisitas(visitas, { desde, hasta, placas, limite });
    if (filas.length) {
      filas.aviso = 'Calculado con las posiciones Hunter guardadas. Los huecos de más de 10 min no acreditan tiempo: aparecen como «Sin reporte» y no como apagado.';
    }
    return filas;
  }

  const params = {
    p_empresa_id: empresaId,
    p_desde: desde,
    p_hasta: hasta,
    p_limite: limite,
  };
  if (Array.isArray(placas) && placas.length) params.p_placas = placas;
  if (horaDesde) params.p_hora_desde = horaDesde;
  if (horaHasta) params.p_hora_hasta = horaHasta;
  return llamarRpcHunter(
    'agrotrack_hunter_lotes_flota',
    params,
    'No se pudo cargar el tiempo en cada lote de Hunter',
  );
}

/** Detalle para el Excel del reporte de lotes, calculado desde las visitas. */
export async function obtenerPermanenciasLoteExcelHunter(
  empresaId,
  { desde = null, hasta = null, placas = null } = {},
) {
  if (!empresaId || !desde || !hasta) return [];
  if (Array.isArray(placas) && placas.length === 0) return [];
  const visitas = await obtenerVisitasGeocercaHunter(empresaId, { desde, hasta });
  return mapearVisitasAPermanencias(visitas, { placas });
}
