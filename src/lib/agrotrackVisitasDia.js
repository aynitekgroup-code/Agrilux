/**
 * src/lib/agrotrackVisitasDia.js
 * Visitas a geocercas GUARDADAS por día (scripts/agrotrack-visitas-diarias.sql):
 * el reporte de TODAS las unidades juntas y la tabla dinámica de las 6:30 a. m.
 *
 * Cómo evita los dos límites de Supabase:
 *   - 8 s por consulta: nunca se calcula un día entero desde la web; se piden
 *     los (día, placa) pendientes y se calculan de a UNA placa (cada llamada
 *     tarda menos de 1 s). pg_cron y el agente de Zonar ya calculan casi todo,
 *     así que normalmente no queda nada pendiente.
 *   - 1000 filas por respuesta: la lectura se pagina con p_offset/p_limite.
 *
 * Las funciones puras (partesLima, armarMatriz, duracionTexto) no tocan la red
 * y se prueban con node (tests/visitasDia.test.mjs).
 */

import { llamarRpcReporte } from './rpcReportes.js';
import { normalizarDivision } from './agrotrackDivisiones.js';

const PAGINA = 1000;
const MAX_PAGINAS = 50; // 50 000 visitas: un mes completo de toda la flota
const AVISO_SQL = 'Falta ejecutar scripts/agrotrack-visitas-diarias.sql en Supabase (SQL Editor).';

async function cliente() {
  const { supabase } = await import('./supabase');
  return supabase;
}

function mensaje(error, contexto) {
  const detalle = String(error?.message || error || 'error desconocido');
  if (error?.code === 'PGRST202' || /could not find the function|schema cache/i.test(detalle)) {
    return AVISO_SQL;
  }
  if (/statement timeout|canceling statement/i.test(detalle)) {
    return `${contexto}: el cálculo tardó más de 8 s. Vuelve a intentarlo (se continúa donde quedó).`;
  }
  return `${contexto}: ${detalle}`;
}

async function ejecutar(nombre, params) {
  const supabase = await cliente();
  const { data, error } = await supabase.rpc(nombre, params);
  if (error) throw error;
  return data ?? [];
}

async function rpc(nombre, params, contexto) {
  try {
    // Misma cola global que eventos/lotes: si las tres tarjetas de Geocercas
    // consultan a la vez, Supabase corta todas por statement_timeout.
    return await llamarRpcReporte(nombre, params, contexto, ejecutar);
  } catch (error) {
    const texto = mensaje(error, contexto);
    const e = new Error(texto);
    e.faltaSql = texto === AVISO_SQL;
    throw e;
  }
}

/** (día, placa) que faltan calcular o tienen posiciones nuevas. */
export async function pendientesVisitasDia(empresaId, desdeDia, hastaDia) {
  return rpc(
    'agrotrack_visitas_dia_pendientes',
    { p_empresa_id: empresaId, p_desde_dia: desdeDia, p_hasta_dia: hastaDia },
    'No se pudo revisar qué días faltan calcular',
  );
}

/**
 * Calcula lo pendiente de a una placa por llamada.
 * @param {(hechas:number,total:number,actual:{dia,placa})=>void} onProgreso
 * @returns {Promise<{calculadas:number, errores:string[]}>}
 */
export async function asegurarVisitasCalculadas(empresaId, desdeDia, hastaDia, onProgreso) {
  const pendientes = await pendientesVisitasDia(empresaId, desdeDia, hastaDia);
  const errores = [];
  let hechas = 0;
  for (const p of pendientes) {
    onProgreso?.(hechas, pendientes.length, p);
    try {
      await rpc(
        'agrotrack_calcular_visitas_dia',
        { p_empresa_id: empresaId, p_dia: p.dia, p_placa: p.placa },
        `No se pudo calcular ${p.placa} del ${p.dia}`,
      );
    } catch (e) {
      if (e.faltaSql) throw e;
      errores.push(e.message);
    }
    hechas += 1;
  }
  onProgreso?.(hechas, pendientes.length, null);
  return { calculadas: hechas, errores };
}

/**
 * Lectura paginada. Las páginas se piden de a 3 en paralelo: la RPC tarda
 * ~0,2 s en la base pero cada respuesta de 1000 filas tarda ~2-3 s en viajar,
 * y en secuencial un día de 2566 visitas tardaba ~9 s. Se mantiene el orden
 * de las páginas y se descartan las que quedan después de la última completa.
 */
async function paginado(nombre, params, contexto) {
  const filas = [];
  const EN_PARALELO = 3;
  for (let base = 0; base < MAX_PAGINAS; base += EN_PARALELO) {
    const offsets = Array.from({ length: EN_PARALELO }, (_, i) => base + i).filter((i) => i < MAX_PAGINAS);
    const lotes = await Promise.all(
      offsets.map((pagina) => rpc(nombre, { ...params, p_offset: pagina * PAGINA, p_limite: PAGINA }, contexto)),
    );
    const corte = lotes.findIndex((lote) => lote.length < PAGINA);
    const utiles = corte < 0 ? lotes : lotes.slice(0, corte + 1);
    utiles.forEach((lote) => filas.push(...lote));
    if (corte >= 0) break;
    if (base + EN_PARALELO >= MAX_PAGINAS) {
      throw new Error('El reporte alcanzó 50 000 visitas. Reduce el rango; no se exportarán datos truncados.');
    }
  }
  return filas;
}

/**
 * Deja solo las visitas que tocan el rango pedido. La tabla guarda visitas
 * completas por día; con un rango "Desde / hasta" con hora hay que descartar
 * las que quedan fuera. Una visita abierta (sin salida) entra si empezó antes
 * del final del rango.
 * Solo selecciona filas, NO recorta sus horas. Para reportes/exportaciones
 * con horas parciales usar leerVisitasDia({ desde, hasta }) y su RPC exacta.
 * @param {Array} filas  visitas de agrotrack_visitas_dia_flota
 * @param {string} desde ISO del inicio del rango (o null)
 * @param {string} hasta ISO del final del rango (o null)
 */
export function filtrarVisitasPorRango(filas, desde, hasta) {
  const t0 = Date.parse(desde || '');
  const t1 = Date.parse(hasta || '');
  if (!Number.isFinite(t0) || !Number.isFinite(t1)) return filas || [];
  return (filas || []).filter((f) => {
    const ini = Date.parse(f?.entrada || '');
    if (!Number.isFinite(ini)) return false;
    const fin = Date.parse(f?.salida || '');
    if (!Number.isFinite(fin)) return ini <= t1; // abierta
    return fin >= t0 && ini <= t1;
  });
}

/** Recorta días parciales recalculando los estados en SQL, nunca en proporción.
 * La consulta es por placa/día para no saturar PostGIS ni truncar la flota.
 * `consultar` se inyecta para probar el contrato sin tocar Supabase.
 */
export async function recortarVisitasConSql(filas, desde, hasta, consultar, cancelado = () => false) {
  const t0 = Date.parse(desde || '');
  const t1 = Date.parse(hasta || '');
  if (!Number.isFinite(t0) || !Number.isFinite(t1) || t1 <= t0) {
    throw new Error('El rango de visitas debe tener inicio y fin válidos, en ese orden.');
  }
  const tareas = new Map();
  const resultado = [];
  for (const f of filas) {
    const dia = f.dia || partesLima(f.entrada).fecha;
    const inicioDia = Date.parse(`${dia}T00:00:00-05:00`);
    const finDia = inicioDia + 86400000 - 1000;
    if (t1 < inicioDia || t0 > finDia) continue;
    if (t0 <= inicioDia && t1 >= finDia) {
      resultado.push(f);
      continue;
    }
    const clave = `${dia}/${f.placa}`;
    if (!tareas.has(clave)) tareas.set(clave, { dia, placa: f.placa, metadatos: new Map(),
      desde: new Date(Math.max(t0, inicioDia)).toISOString(),
      hasta: new Date(Math.min(t1, finDia)).toISOString() });
    tareas.get(clave).metadatos.set(f.geocerca, f);
  }
  // Secuencial a propósito: el índice empresa/placa/fecha mantiene cada
  // llamada pequeña. Un fallo aborta el reporte, no muestra horas aproximadas.
  for (const tarea of tareas.values()) {
    if (cancelado()) throw new Error('Consulta de visitas cancelada al cambiar el rango.');
    const exactas = await consultar(tarea);
    if (exactas.length >= PAGINA) throw new Error('El detalle por placa/día alcanzó 1000 visitas. Reduce el rango; no se exportarán datos truncados.');
    for (const f of exactas) {
      const meta = tarea.metadatos.get(f.geocerca) || {};
      resultado.push({ ...meta, ...f, dia: tarea.dia,
        continua_dia_anterior: f.continua_dia_anterior ?? meta.continua_dia_anterior ?? false });
    }
  }
  return resultado.sort((a, b) => String(a.entrada).localeCompare(String(b.entrada))
    || String(a.placa).localeCompare(String(b.placa)));
}

/** Visitas guardadas para días completos; SQL exacto para bordes horarios. */
export async function leerVisitasDia(empresaId, { desdeDia, hastaDia, placa = '', geocerca = '', desde = null, hasta = null, cancelado = () => false }) {
  const filas = await paginado(
    'agrotrack_visitas_dia_flota',
    {
      p_empresa_id: empresaId,
      p_desde_dia: desdeDia,
      p_hasta_dia: hastaDia,
      p_placa: placa || null,
      p_geocerca: geocerca || null,
    },
    'No se pudieron leer las visitas guardadas',
  );
  if (cancelado()) throw new Error('Consulta de visitas cancelada al cambiar el rango.');
  if (!desde || !hasta) return filas;
  // Días completos conservan el respaldo. Solo los bordes horarios requieren
  // el lector nuevo: tramos GPS indexados, sin recalcular polígonos.
  return recortarVisitasConSql(filas, desde, hasta, async (tarea) => {
    try {
      return await paginado('agrotrack_visitas_rango_flota', {
        p_empresa_id: empresaId, p_desde: tarea.desde, p_hasta: tarea.hasta,
        p_placa: tarea.placa, p_geocerca: geocerca || null,
      }, 'No se pudo leer el corte horario exacto');
    } catch (e) {
      if (e.faltaSql) throw new Error('Ejecuta scripts/agrotrack-visitas-rango-exacto.sql en el SQL Editor de Supabase para consultar horas parciales sin timeout.');
      throw e;
    }
  }, cancelado);
}

/**
 * Visitas de tránsito marcadas (`de_paso`) de un día: base de la capa roja
 * del mapa. Si la base todavía no tiene la columna (instalación sin la
 * migración del 02/12) devuelve una lista vacía en vez de romper el mapa.
 */
export async function leerVisitasPasoDia(empresaId, dia) {
  if (!empresaId || !dia) return [];
  try {
    return await rpc(
      'agrotrack_visitas_paso_dia',
      { p_empresa_id: empresaId, p_dia: dia },
      'No se pudieron leer las visitas de paso',
    );
  } catch (error) {
    if (error?.faltaSql) return [];
    throw error;
  }
}

/** Horas por placa x geocerca (base de la tabla dinámica). */
export async function leerTablaGeocercasDia(empresaId, { desdeDia, hastaDia, placa = '', geocerca = '' }) {
  return paginado(
    'agrotrack_tabla_geocercas_dia',
    {
      p_empresa_id: empresaId,
      p_desde_dia: desdeDia,
      p_hasta_dia: hastaDia,
      p_placa: placa || null,
      p_geocerca: geocerca || null,
    },
    'No se pudo leer la tabla de geocercas',
  );
}

/**
 * Mapa geocerca -> división desde el catálogo public.agrotrack_geocercas.
 * La tabla diaria solo guarda el nombre de la geocerca; la división (Pamp,
 * Pom1, Pom2, Sal-Sip…) vive en el catálogo. Si no se puede leer, la tabla
 * sigue funcionando con el nombre de la geocerca.
 */
export async function leerDivisionesGeocercas(empresaId) {
  if (!empresaId) return {};
  try {
    const sb = await cliente();
    const { data, error } = await sb
      .from('agrotrack_geocercas')
      .select('nombre, division, activa')
      .eq('empresa_id', empresaId)
      .eq('activa', true)
      .limit(1000);
    if (error) throw error;
    const mapa = {};
    (data || []).forEach((g) => {
      const nombre = String(g?.nombre || '').trim();
      if (nombre) mapa[nombre] = normalizarDivision(g?.division, nombre);
    });
    return mapa;
  } catch (e) {
    console.warn('No se pudo leer la división de las geocercas:', e?.message || e);
    return {};
  }
}

/* ------------------------------------------------------------------------
 * Funciones puras
 * ---------------------------------------------------------------------- */

const CLASES_PASO = ['paso', 'trabajo', 'fuera'];

/**
 * Clasifica cada posición de una unidad según la visita que la contiene.
 * Devuelve `null` si la posición no cae en ninguna visita del día.
 * @param {Array} visitas  filas de agrotrack_visitas_paso_dia
 */
export function clasificadorVisitas(visitas = []) {
  const porPlaca = new Map();
  visitas.forEach((v) => {
    const placa = String(v?.placa || '').trim();
    const a = Date.parse(v?.entrada || '');
    const b = v?.salida ? Date.parse(v.salida) : a;
    if (!placa || !Number.isFinite(a)) return;
    if (!porPlaca.has(placa)) porPlaca.set(placa, []);
    porPlaca.get(placa).push({ a, b, paso: v?.de_paso === true });
  });
  return (placa, fecha) => {
    const lista = porPlaca.get(String(placa || '').trim());
    const t = Date.parse(fecha || '');
    if (!lista || !Number.isFinite(t)) return null;
    for (const v of lista) {
      if (t >= v.a && t <= (Number.isFinite(v.b) ? v.b : v.a)) return v.paso ? 'paso' : 'trabajo';
    }
    return null;
  };
}

/**
 * Une las posiciones consecutivas de la misma clase (paso / trabajo) en
 * segmentos dibujables. Corta el trazo si pasan más de `corteMs` sin
 * posiciones: un hueco de datos no es una línea recta real.
 * @param {Array} puntos  posiciones del día ya ordenadas por placa y fecha
 * @param {(placa:string,fecha:string)=>('paso'|'trabajo'|null)} clase
 */
export function segmentosPaso(puntos = [], clase, corteMs = 10 * 60 * 1000) {
  const segmentos = [];
  let actual = null;
  let previo = null;
  for (const p of puntos) {
    const c = clase(p.placa, p.fecha);
    if (!CLASES_PASO.includes(c)) {
      actual = null;
      previo = p;
      continue;
    }
    const t = Date.parse(p.fecha);
    const cambioPlaca = actual && actual.placa !== p.placa;
    const hueco = previo && (t - Date.parse(previo.fecha)) > corteMs;
    if (!actual || cambioPlaca || c !== actual.clase || !previo || hueco) {
      actual = { placa: p.placa, clase: c, puntos: [] };
      segmentos.push(actual);
    }
    actual.puntos.push([Number(p.latitud), Number(p.longitud)]);
    previo = p;
  }
  return segmentos;
}

/** ISO -> { fecha: 'YYYY-MM-DD', hora: 'HH:mm:ss' } en hora de Perú (UTC-5). */
export function partesLima(iso) {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return { fecha: '', hora: '' };
  const d = new Date(t - 5 * 3600 * 1000);
  const dd = (n) => String(n).padStart(2, '0');
  return {
    fecha: `${d.getUTCFullYear()}-${dd(d.getUTCMonth() + 1)}-${dd(d.getUTCDate())}`,
    hora: `${dd(d.getUTCHours())}:${dd(d.getUTCMinutes())}:${dd(d.getUTCSeconds())}`,
  };
}

/** 3770 -> "01h:02m:50s" (el formato de Zonar). */
export function duracionTexto(segundos) {
  if (segundos == null || segundos === '') return '';
  const s = Math.max(0, Math.round(Number(segundos)));
  const dd = (n) => String(n).padStart(2, '0');
  return `${dd(Math.floor(s / 3600))}h:${dd(Math.floor((s % 3600) / 60))}m:${dd(s % 60)}s`;
}

/** Segundos -> horas con 2 decimales. */
export function horasDecimal(segundos) {
  return Math.round((Number(segundos || 0) / 3600) * 100) / 100;
}

/** Texto después de la "/" de la unidad ("T8F-909/APLI.DRON" -> "APLI.DRON"). */
export function codigoArea(unidad, placa = '') {
  const texto = String(unidad || '').trim();
  const i = texto.indexOf('/');
  if (i === -1) return texto && texto !== placa ? texto : '';
  return texto.slice(i + 1).trim();
}

export const METRICAS = [
  { id: 'duracion_segundos', label: 'Total en geocerca' },
  { id: 'apagado_segundos', label: 'Apagado' },
  { id: 'ralenti_segundos', label: 'Ralentí' },
  { id: 'viaje_segundos', label: 'Viajando' },
  { id: 'sin_reporte_segundos', label: 'Sin reporte' },
];

/**
 * Matriz de la tabla dinámica: filas = placa (con su área/grupo),
 * columnas = división o geocerca de campo, valor = horas de la métrica.
 *
 * Zonar solo reporta geocercas de división (Pamp, Pom1, Pom2, Sal-Sip) y no
 * las geocercas de los campos; Agrilux tiene las de campo. Para comparar con
 * Zonar se agrupan los campos en su división (`columnasMode: 'division'`);
 * cargar ambas juntas duplicaría la información, porque una división agrupa
 * varios campos. La geocerca de campo sigue disponible en el detalle.
 *
 * @param {Array} tabla        filas de agrotrack_tabla_geocercas_dia
 * @param {Object} infoPlaca   { placa: { area, grupo } }
 * @param {string} metrica     una de METRICAS[].id
 * @param {{columnasMode?: 'division'|'geocerca', divisionPorGeocerca?: Object}} opciones
 */
export function armarMatriz(tabla, infoPlaca = {}, metrica = 'duracion_segundos', {
  columnasMode = 'geocerca',
  divisionPorGeocerca = {},
} = {}) {
  const nombreColumna = (fila) => {
    const geocerca = String(fila?.geocerca || '').trim();
    if (columnasMode !== 'division') return geocerca;
    const division = divisionPorGeocerca[geocerca] ?? fila?.division;
    return normalizarDivision(division, geocerca) || geocerca;
  };

  const geocercas = [...new Set((tabla || []).map(nombreColumna))].sort((a, b) => a.localeCompare(b, 'es'));
  const porPlaca = new Map();
  for (const f of tabla || []) {
    const fila = porPlaca.get(f.placa) || {
      placa: f.placa,
      // Etiqueta visible: en Zonar es la placa; en Hunter (equipo_id) la unidad.
      unidad: infoPlaca[f.placa]?.unidad || '',
      area: infoPlaca[f.placa]?.area || '',
      grupo: infoPlaca[f.placa]?.grupo || '',
      valores: {},
      total: 0,
    };
    const seg = Number(f[metrica] || 0);
    const columna = nombreColumna(f);
    fila.valores[columna] = (fila.valores[columna] || 0) + seg;
    fila.total += seg;
    porPlaca.set(f.placa, fila);
  }
  const filas = [...porPlaca.values()].sort((a, b) =>
    (a.grupo || a.area || 'zzz').localeCompare(b.grupo || b.area || 'zzz', 'es')
    || a.placa.localeCompare(b.placa, 'es'));
  const totales = {};
  let totalGeneral = 0;
  for (const g of geocercas) {
    totales[g] = filas.reduce((s, f) => s + (f.valores[g] || 0), 0);
    totalGeneral += totales[g];
  }
  return { geocercas, filas, totales, totalGeneral };
}
