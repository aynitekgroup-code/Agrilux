/**
 * src/lib/exportExcelReportes.js
 * Exportadores NUEVOS de los reportes agregados en FASE 4:
 *   1) exportarVisitasGeocercaExcel : detalle de visitas por geocerca.
 *   2) exportarTablaDiaExcel        : "tabla del día" (resumen por geocerca
 *      estilo tabla dinámica de las 6:30 a. m. + detalle de visitas).
 *   3) exportarSinReportarExcel     : unidades sin reportar (ventana 8/16/24/48 h).
 *
 * NO toca src/lib/exportExcel.js (archivo con otro propietario): sigue su
 * patrón (hoja de datos + hoja "Criterio" con Reporte / Rango / Filtros y
 * XLSX.writeFile bajo demanda) y reutiliza los formadores de fecha de
 * src/lib/agrotrackFlota.js. Se importa bajo demanda desde los componentes
 * (la librería xlsx pesa ~430 kB y solo hace falta al pedir el archivo).
 */
import * as XLSX from 'xlsx';
import { formatearFechaLarga } from './agrotrackFlota';
import { codigoArea } from '../entities/vehiculo/lib/codigoArea';
import { normalizarDivision } from '../entities/geocerca/lib/agrotrackDivisiones';
import { ETIQUETAS_ESTADO_GEO } from './estadoGeocerca';

/** Geocerca asignada de la unidad: la actual (RPC, PostGIS) o la última
 *  conocida si está fuera de todas. */
function geocercaAsignada(f) {
  if (f.geocerca) return f.geocerca;
  if (f.geocerca_ultima) return `${f.geocerca_ultima} (última conocida)`;
  return '—';
}

/** Segundos -> horas con dos decimales (celdas numéricas del Excel). */
function horas(segundos) {
  if (segundos == null) return '';
  return Math.round((Number(segundos || 0) / 3600) * 100) / 100;
}

/** "Todo el periodo" -> "todo" para el nombre del archivo. */
function etiquetaArchivo(texto) {
  return (texto || 'todo').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '') || 'rango';
}

function agregarCriterio(wb, filas) {
  const ws = XLSX.utils.json_to_sheet(filas);
  ws['!cols'] = [{ wch: 16 }, { wch: 90 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Criterio');
}

/** ¿La visita sigue abierta (unidad aún dentro de la geocerca)? */
function visitaAbierta(f) {
  if (f.abierta === true || f.abierta === 'true') return true;
  if (f.abierta == null) return !f.salida;
  return false;
}

function filaVisita(f, etiqueta = (v) => v) {
  return {
    'Placa': etiqueta(f.placa) || '—',
    'Geocerca': f.geocerca || '—',
    'Entrada': f.entrada ? formatearFechaLarga(f.entrada) : '—',
    'Salida': visitaAbierta(f) ? 'En curso' : (f.salida ? formatearFechaLarga(f.salida) : '—'),
    'Estado': visitaAbierta(f) ? 'En curso' : 'Cerrada',
    'Duración (h)': f.duracion_segundos == null ? '' : horas(f.duracion_segundos),
    'Apagado (h)': f.apagado_segundos == null ? '' : horas(f.apagado_segundos),
    'Ralentí (h)': f.ralenti_segundos == null ? '' : horas(f.ralenti_segundos),
    'Viajando (h)': f.viaje_segundos == null ? '' : horas(f.viaje_segundos),
    'Sin reporte (h)': f.sin_reporte_segundos == null ? '' : horas(f.sin_reporte_segundos),
  };
}

/**
 * Detalle de visitas por geocerca (una fila por visita) a Excel.
 * @param {Array} filas  filas de agrotrack_visitas_geocerca_flota
 * @param {{rangoTexto?: string, geocerca?: string, placa?: string}} opciones
 */
export function exportarVisitasGeocercaExcel(filas, { rangoTexto = '', geocerca = '', placa = '', etiqueta } = {}) {
  const wb = XLSX.utils.book_new();
  const filasVisitas = filas || [];

  const datos = filasVisitas.map((f) => filaVisita(f, etiqueta));

  // Totales al pie, igual que en la consola.
  const suma = (campo) => filasVisitas.reduce((s, f) => s + Number(f[campo] || 0), 0);
  const abiertas = filasVisitas.filter(visitaAbierta).length;
  datos.push({
    'Placa': 'TOTALES',
    'Geocerca': `${filasVisitas.length} visita(s)${abiertas ? ` · ${abiertas} en curso` : ''}`,
    'Entrada': '',
    'Salida': '',
    'Estado': '',
    'Duración (h)': horas(suma('duracion_segundos')),
    'Apagado (h)': horas(suma('apagado_segundos')),
    'Ralentí (h)': horas(suma('ralenti_segundos')),
    'Viajando (h)': horas(suma('viaje_segundos')),
    'Sin reporte (h)': horas(suma('sin_reporte_segundos')),
  });

  const ws = XLSX.utils.json_to_sheet(datos);
  ws['!cols'] = [
    { wch: 12 }, { wch: 26 }, { wch: 22 }, { wch: 22 }, { wch: 11 },
    { wch: 13 }, { wch: 12 }, { wch: 12 }, { wch: 13 }, { wch: 13 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Visitas');

  agregarCriterio(wb, [
    { Concepto: 'Reporte', Detalle: 'Visitas por geocerca, detalle (Agrilux · réplica de Zonar)' },
    { Concepto: 'Rango', Detalle: rangoTexto || 'Todo el periodo cargado' },
    { Concepto: 'Geocerca', Detalle: geocerca || 'Todas las geocercas' },
    { Concepto: 'Unidad', Detalle: placa || 'Todas las unidades' },
    { Concepto: 'Fuente', Detalle: 'public.agrotrack_posiciones + public.agrotrack_geocercas (agrotrack_visitas_geocerca_flota)' },
    { Concepto: 'Visita', Detalle: 'Tramo de permanencia dentro del polígono; una unidad que sigue dentro se muestra como "En curso"' },
    { Concepto: 'Desglose', Detalle: 'Apagado + Ralentí + Viajando + Sin reporte = Duración (según el evento del punto de cada tramo; "Sin reporte" = tiempo de la visita sin posiciones reportadas, no es actividad medida)' },
    { Concepto: 'Horario', Detalle: 'Hora de Perú (UTC-5)' },
    { Concepto: 'Generado', Detalle: new Date().toLocaleString('es-PE') },
  ]);

  XLSX.writeFile(wb, `Agrilux_Visitas_Geocerca_${etiquetaArchivo(rangoTexto)}.xlsx`);
}

/**
 * "Tabla del día" (la tabla dinámica de geocercas de las 6:30 a. m.):
 * una fila por geocerca con total de visitas y duración, más el detalle de
 * visitas del día en otra hoja. La hoja de criterio anota QUÉ día se exportó.
 * @param {Array} filas  visitas de UN día calendario (ya filtradas)
 * @param {{dia: string, rangoTexto?: string, geocerca?: string, placa?: string}} opciones
 */
export function exportarTablaDiaExcel(filas, { dia = '', rangoTexto = '', geocerca = '', placa = '', etiqueta } = {}) {
  const wb = XLSX.utils.book_new();
  const filasVisitas = filas || [];

  // Resumen por geocerca (una fila por geocerca, orden: más visitas primero).
  const grupos = new Map();
  filasVisitas.forEach((f) => {
    const clave = f.geocerca || 'Sin geocerca';
    const g = grupos.get(clave) || {
      visitas: 0, duracion: 0, apagado: 0, ralenti: 0, viaje: 0, sinReporte: 0,
      placas: new Set(), primera: null, ultima: null,
    };
    g.visitas += 1;
    g.duracion += Number(f.duracion_segundos || 0);
    g.apagado += Number(f.apagado_segundos || 0);
    g.ralenti += Number(f.ralenti_segundos || 0);
    g.viaje += Number(f.viaje_segundos || 0);
    g.sinReporte += Number(f.sin_reporte_segundos || 0);
    if (f.placa) g.placas.add(f.placa);
    if (f.entrada && (!g.primera || f.entrada < g.primera)) g.primera = f.entrada;
    if (f.salida && (!g.ultima || f.salida > g.ultima)) g.ultima = f.salida;
    grupos.set(clave, g);
  });

  const resumen = [...grupos.entries()]
    .map(([nombre, g]) => ({
      'Geocerca': nombre,
      'Visitas': g.visitas,
      'Unidades': g.placas.size,
      'Duración total (h)': horas(g.duracion),
      'Apagado (h)': horas(g.apagado),
      'Ralentí (h)': horas(g.ralenti),
      'Viajando (h)': horas(g.viaje),
      'Sin reporte (h)': horas(g.sinReporte),
      'Primera entrada': g.primera ? formatearFechaLarga(g.primera) : '—',
      'Última salida': g.ultima ? formatearFechaLarga(g.ultima) : '—',
    }))
    .sort((a, b) => b.Visitas - a.Visitas || String(a.Geocerca).localeCompare(String(b.Geocerca), 'es'));

  const suma = (campo) => filasVisitas.reduce((s, f) => s + Number(f[campo] || 0), 0);
  resumen.push({
    'Geocerca': 'TOTALES',
    'Visitas': filasVisitas.length,
    'Unidades': new Set(filasVisitas.map((f) => f.placa).filter(Boolean)).size,
    'Duración total (h)': horas(suma('duracion_segundos')),
    'Apagado (h)': horas(suma('apagado_segundos')),
    'Ralentí (h)': horas(suma('ralenti_segundos')),
    'Viajando (h)': horas(suma('viaje_segundos')),
    'Sin reporte (h)': horas(suma('sin_reporte_segundos')),
    'Primera entrada': '',
    'Última salida': '',
  });

  const wsResumen = XLSX.utils.json_to_sheet(resumen);
  wsResumen['!cols'] = [
    { wch: 28 }, { wch: 9 }, { wch: 10 }, { wch: 18 }, { wch: 12 },
    { wch: 12 }, { wch: 13 }, { wch: 14 }, { wch: 22 }, { wch: 22 },
  ];
  XLSX.utils.book_append_sheet(wb, wsResumen, 'Resumen por geocerca');

  // Detalle: una fila por visita del día.
  const detalle = filasVisitas.map((f) => filaVisita(f, etiqueta));
  const wsDetalle = XLSX.utils.json_to_sheet(detalle);
  wsDetalle['!cols'] = [
    { wch: 12 }, { wch: 26 }, { wch: 22 }, { wch: 22 }, { wch: 11 },
    { wch: 13 }, { wch: 12 }, { wch: 12 }, { wch: 13 }, { wch: 13 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDetalle, 'Detalle de visitas');

  agregarCriterio(wb, [
    { Concepto: 'Reporte', Detalle: 'Tabla diaria de geocercas (visitas del día · Agrilux · réplica de Zonar)' },
    { Concepto: 'Día exportado', Detalle: dia ? `${dia} (día calendario completo en hora de Perú)` : '—' },
    { Concepto: 'Rango cargado', Detalle: rangoTexto || 'Todo el periodo cargado' },
    { Concepto: 'Geocerca', Detalle: geocerca || 'Todas las geocercas' },
    { Concepto: 'Unidad', Detalle: placa || 'Todas las unidades' },
    { Concepto: 'Fuente', Detalle: 'public.agrotrack_posiciones + public.agrotrack_geocercas (agrotrack_visitas_geocerca_flota)' },
    { Concepto: 'Criterio del día', Detalle: 'Último día calendario completo (hora de Perú) presente en las visitas ya cargadas; las visitas se agrupan por la fecha de su entrada' },
    { Concepto: 'Horario', Detalle: 'Hora de Perú (UTC-5)' },
    { Concepto: 'Generado', Detalle: new Date().toLocaleString('es-PE') },
  ]);

  XLSX.writeFile(wb, `Agrilux_Tabla_Dia_${dia || 'rango'}.xlsx`);
}

/**
 * Exporta una tabla genérica (filas planas ya mapeadas por quien llama) a un
 * libro Excel con hoja "Criterio". Un punto de entrada único para que toda
 * tabla muestre "Descargar Excel" y descargue un .xlsx de verdad.
 * @param {string} nombreBase  nombre del archivo (sin extensión)
 * @param {Array<Object>} filas  filas planas con las columnas visibles de la tabla
 * @param {{columnas: Array<[string, string]>, modelo?: string, fuente?: string, criterio?: Array<object>}} opciones
 *        columnas: [[clave, etiqueta], ...] alineadas a las de la tabla.
 */
export function exportarTablaExcel(nombreBase, filas, { columnas, modelo = '', fuente = 'Agrilux · datos agregados en SQL (RPC) o filas visibles de la tabla', criterio = [] } = {}) {
  if (!filas?.length) throw new Error('No hay filas para exportar.');
  // Si el llamador no define columnas, se usan las claves de la primera fila:
  // así una tabla plana nunca falla al exportar por olvidar el mapeo.
  const cols = columnas?.length ? columnas : Object.keys(filas[0] || {}).map((k) => [k, k]);
  if (!cols.length) throw new Error('No hay columnas para exportar.');
  const wb = XLSX.utils.book_new();
  const datos = cols.map(([, etiqueta]) => etiqueta);
  const ws = XLSX.utils.json_to_sheet(
    filas.map((row) => Object.fromEntries(cols.map(([key, etiqueta]) => [etiqueta, row[key] ?? ''])))
  );
  ws['!cols'] = datos.map((etiqueta) => ({ wch: Math.max(16, String(etiqueta).length + 4) }));
  XLSX.utils.book_append_sheet(wb, ws, 'Reporte');
  agregarCriterio(wb, [
    { Concepto: 'Reporte', Detalle: modelo || nombreBase },
    { Concepto: 'Fuente', Detalle: fuente },
    { Concepto: 'Horario', Detalle: 'Hora de Perú (UTC-5)' },
    { Concepto: 'Generado', Detalle: new Date().toLocaleString('es-PE') },
    ...criterio,
  ]);
  XLSX.writeFile(wb, `${etiquetaArchivo(nombreBase)}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

/**
 * Reporte "Unidades sin reportar" (Zonar: Unidades - Sin Reportar) a Excel.
 * @param {Array} filas  filas enriquecidas del componente (con `transcurrido`
 *                       y `sinReportar` ya calculados, para que el texto del
 *                       archivo sea idéntico al de la pantalla)
 * @param {{ventanaHoras: number, generado?: Date|string|null}} opciones
 */
export function exportarSinReportarExcel(filas, { ventanaHoras = 24, generado = null } = {}) {
  const wb = XLSX.utils.book_new();

  const datos = (filas || []).map((f) => ({
    'Placa': f.placa || '—',
    'Área': codigoArea(f.unidad || f.descripcion, f.placa) || '—',
    'Geocerca asignada': geocercaAsignada(f),
    'Últ. dirección': f.direccion || '—',
    'Últ. evento': f.ultimo_evento || '—',
    'Últ. fecha GPRS': f.ultima_fecha ? formatearFechaLarga(f.ultima_fecha) : 'sin reporte',
    'Tiempo transcurrido': f.transcurrido || '—',
    'Estado': f.sinReportar ? 'Sin reportar' : 'Reportando',
  }));

  const ws = XLSX.utils.json_to_sheet(datos);
  ws['!cols'] = [
    { wch: 30 }, { wch: 12 }, { wch: 26 }, { wch: 45 },
    { wch: 24 }, { wch: 22 }, { wch: 20 }, { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Sin reportar');

  const sinReportar = (filas || []).filter((f) => f.sinReportar).length;
  agregarCriterio(wb, [
    { Concepto: 'Reporte', Detalle: 'Unidades sin reportar (Agrilux · réplica de Zonar: Unidades - Sin Reportar)' },
    { Concepto: 'Ventana', Detalle: `${ventanaHoras} horas` },
    { Concepto: 'Criterio', Detalle: `Sin reportar = última fecha GPRS anterior a (ahora − ${ventanaHoras} h); dentro de la ventana = reportando` },
    { Concepto: 'Orden', Detalle: 'Mayor antigüedad primero (las que llevan más tiempo sin reportar arriba)' },
    { Concepto: 'Total', Detalle: `${(filas || []).length} unidad(es); ${sinReportar} sin reportar` },
    { Concepto: 'Fuente', Detalle: 'public.agrotrack_posiciones + public.agrotrack_geocercas (agrotrack_estado_unidades_flota con p_desde = null y p_hasta = null: última posición conocida de cada placa)' },
    { Concepto: 'Geocerca asignada', Detalle: 'Geocerca que contiene la última posición conocida (PostGIS); si está fuera de todas, se muestra la última geocerca de campo con el sufijo "(última conocida)"' },
    { Concepto: 'Tiempo transcurrido', Detalle: 'Diferencia entre la última fecha GPRS y el momento en que se cargó el reporte' },
    { Concepto: 'Horario', Detalle: 'Hora de Perú (UTC-5)' },
    { Concepto: 'Generado', Detalle: (generado ? new Date(generado) : new Date()).toLocaleString('es-PE') },
  ]);

  const fecha = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Agrilux_Unidades_Sin_Reportar_${ventanaHoras}h_${fecha}.xlsx`);
}

/**
 * Reporte "Unidades sin reportar · Hunter 360" a Excel.
 *
 * Misma estructura que la versión Zonar, pero la fuente es la última posición
 * de `agrotrack_hunter_estado_vivo` (una fila por equipo) y no hay geocerca
 * ni evento calculados: no se inventan columnas que Hunter no entrega.
 *
 * @param {Array} filas  filas ya enriquecidas con `transcurrido`/`sinReportar`
 * @param {{ventanaHoras: number, generado?: Date|string|null}} opciones
 */
export function exportarSinReportarHunterExcel(filas, { ventanaHoras = 24, generado = null } = {}) {
  const wb = XLSX.utils.book_new();

  const datos = (filas || []).map((f) => ({
    'Unidad': f.unidad || '—',
    'Área': f.area_operativa || '—',
    'Geocerca': f.geocerca || '—',
    'Identificador': f.equipo_id || '—',
    'Última posición': f.fecha ? formatearFechaLarga(f.fecha) : 'sin reporte',
    'Última dirección': f.direccion || '—',
    'Últ. evento': 'No disponible',
    'Tiempo transcurrido': f.transcurrido || '—',
    'Estado': f.sinReportar ? 'Sin reportar' : 'Reportando',
  }));

  const ws = XLSX.utils.json_to_sheet(datos);
  ws['!cols'] = [{ wch: 30 }, { wch: 20 }, { wch: 25 }, { wch: 22 }, { wch: 24 }, { wch: 45 }, { wch: 18 }, { wch: 20 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Sin reportar');

  const sinReportar = (filas || []).filter((f) => f.sinReportar).length;
  agregarCriterio(wb, [
    { Concepto: 'Reporte', Detalle: 'Unidades sin reportar · Hunter 360 (Agrilux)' },
    { Concepto: 'Ventana', Detalle: `${ventanaHoras} horas` },
    { Concepto: 'Criterio', Detalle: `Sin reportar = última posición de Hunter anterior a (ahora − ${ventanaHoras} h); dentro de la ventana = reportando` },
    { Concepto: 'Orden', Detalle: 'Mayor antigüedad primero (las que llevan más tiempo sin reportar arriba)' },
    { Concepto: 'Total', Detalle: `${(filas || []).length} unidad(es); ${sinReportar} sin reportar` },
    { Concepto: 'Fuente', Detalle: 'public.agrotrack_hunter_estado_vivo + agrotrack_hunter_areas + agrotrack_hunter_estado_geocercas (última posición conocida de cada equipo; una fila por equipo)' },
    { Concepto: 'Advertencia', Detalle: 'Sin reportar no prueba apagado, avería ni falta de trabajo: contrasta con el parte diario' },
    { Concepto: 'Horario', Detalle: 'Hora de Perú (UTC-5)' },
    { Concepto: 'Generado', Detalle: (generado ? new Date(generado) : new Date()).toLocaleString('es-PE') },
  ]);

  const fechaArchivo = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Agrilux_Hunter_Unidades_Sin_Reportar_${ventanaHoras}h_${fechaArchivo}.xlsx`);
}

/* -------------------------------------------------------------------------
 * 14/11/2026 · Tabla dinámica diaria de geocercas (TODAS las unidades)
 * Mismo formato que el Excel de las 6:30 a. m.: hoja "Data" con las columnas
 * Placa · Area · Area Cod · Grupo · Geocerca · Hora de entrada · Hora de
 * salida · Fecha de entrada · Fecha de salida · Duración · Duración2 ·
 * Duración3, con FECHAS y HORAS reales de Excel (la tabla dinámica y las
 * segmentaciones por mes/día funcionan igual que hoy), y la hoja
 * "Resumen Geocer" (placa x geocerca, horas con 2 decimales y totales).
 * ---------------------------------------------------------------------- */

/** Fecha 'YYYY-MM-DD' -> número de serie de Excel (fecha sin hora). */
function serialFecha(fecha) {
  if (!fecha) return null;
  const [y, m, d] = fecha.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86400000 + 25569;
}

/** 'HH:mm:ss' -> fracción del día. */
function serialHora(hora) {
  if (!hora) return null;
  const [h, m, s] = hora.split(':').map(Number);
  return (h * 3600 + m * 60 + (s || 0)) / 86400;
}

function partesPeru(iso) {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return { fecha: '', hora: '' };
  const d = new Date(t - 5 * 3600 * 1000);
  const dd = (n) => String(n).padStart(2, '0');
  return {
    fecha: `${d.getUTCFullYear()}-${dd(d.getUTCMonth() + 1)}-${dd(d.getUTCDate())}`,
    hora: `${dd(d.getUTCHours())}:${dd(d.getUTCMinutes())}:${dd(d.getUTCSeconds())}`,
  };
}

function textoDuracion(seg) {
  const s = Math.max(0, Math.round(Number(seg || 0)));
  const dd = (n) => String(n).padStart(2, '0');
  return `${dd(Math.floor(s / 3600))}h:${dd(Math.floor((s % 3600) / 60))}m:${dd(s % 60)}s`;
}

/**
 * @param {Array} visitas  filas de agrotrack_visitas_dia_flota
 * @param {{ matriz: object, infoPlaca: object, desdeDia: string, hastaDia: string,
 *           metricaLabel?: string, columnasMode?: 'division'|'geocerca' }} opciones
 */
export function exportarTablaDinamicaGeocercasExcel(visitas, {
  matriz, infoPlaca = {}, desdeDia = '', hastaDia = '', metricaLabel = 'Total en geocerca',
  columnasMode = 'geocerca',
} = {}) {
  const wb = XLSX.utils.book_new();

  // ---- Hoja Data (una fila por visita) ----
  const encabezado = [
    'Placa', 'Area', 'Area Cod', 'Grupo', 'Geocerca',
    'Hora de entrada', 'Hora de salida', 'Fecha de entrada', 'Fecha de salida',
    'Duración', 'Duración2', 'Duración3',
    'Apagado (h)', 'Ralentí (h)', 'Viajando (h)', 'Estado',
  ];
  const aoa = [encabezado];
  (visitas || []).forEach((v) => {
    const e = partesPeru(v.entrada);
    const s = partesPeru(v.salida);
    const info = infoPlaca[v.placa] || {};
    const seg = Number(v.duracion_segundos || 0);
    aoa.push([
      info.unidad || v.placa,
      info.areaNombre || '',
      info.area || '',
      info.grupo || '',
      v.geocerca,
      serialHora(e.hora),
      serialHora(s.hora),
      serialFecha(e.fecha),
      serialFecha(s.fecha),
      textoDuracion(seg),
      seg / 86400,
      Math.round((seg / 3600) * 100) / 100,
      Math.round((Number(v.apagado_segundos || 0) / 3600) * 100) / 100,
      Math.round((Number(v.ralenti_segundos || 0) / 3600) * 100) / 100,
      Math.round((Number(v.viaje_segundos || 0) / 3600) * 100) / 100,
      v.abierta ? 'Sigue dentro al cierre del día'
        : v.continua_dia_anterior ? 'Venía del día anterior' : 'Cerrada',
    ]);
  });
  const wsData = XLSX.utils.aoa_to_sheet(aoa);
  const formatos = { 5: 'hh:mm:ss', 6: 'hh:mm:ss', 7: 'dd/mm/yyyy', 8: 'dd/mm/yyyy', 10: '[h]:mm:ss', 11: '0.00' };
  for (let r = 1; r < aoa.length; r += 1) {
    Object.entries(formatos).forEach(([c, z]) => {
      const ref = XLSX.utils.encode_cell({ r, c: Number(c) });
      if (wsData[ref] && wsData[ref].t === 'n') wsData[ref].z = z;
    });
  }
  wsData['!cols'] = [
    { wch: 11 }, { wch: 14 }, { wch: 14 }, { wch: 16 }, { wch: 24 },
    { wch: 11 }, { wch: 11 }, { wch: 12 }, { wch: 12 }, { wch: 13 },
    { wch: 11 }, { wch: 10 }, { wch: 11 }, { wch: 10 }, { wch: 11 }, { wch: 26 },
  ];
  wsData['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(aoa.length - 1, 1), c: encabezado.length - 1 } }) };
  XLSX.utils.book_append_sheet(wb, wsData, 'Data');

  // ---- Hoja Resumen Geocer (matriz placa x geocerca) ----
  if (matriz) {
    const filasM = [['Area Cod', 'Grupo', 'Placa', ...matriz.geocercas, 'Total general']];
    matriz.filas.forEach((f) => {
      filasM.push([
        f.area, f.grupo, f.unidad || f.placa,
        ...matriz.geocercas.map((g) => Math.round(((f.valores[g] || 0) / 3600) * 100) / 100),
        Math.round((f.total / 3600) * 100) / 100,
      ]);
    });
    filasM.push([
      'Total general', '', '',
      ...matriz.geocercas.map((g) => Math.round(((matriz.totales[g] || 0) / 3600) * 100) / 100),
      Math.round((matriz.totalGeneral / 3600) * 100) / 100,
    ]);
    const wsM = XLSX.utils.aoa_to_sheet(filasM);
    for (let r = 1; r < filasM.length; r += 1) {
      for (let c = 3; c < filasM[0].length; c += 1) {
        const ref = XLSX.utils.encode_cell({ r, c });
        if (wsM[ref]) wsM[ref].z = '0.00';
      }
    }
    wsM['!cols'] = [{ wch: 14 }, { wch: 16 }, { wch: 11 }, ...matriz.geocercas.map(() => ({ wch: 12 })), { wch: 12 }];
    XLSX.utils.book_append_sheet(wb, wsM, 'Resumen Geocer');
  }

  agregarCriterio(wb, [
    { Concepto: 'Reporte', Detalle: 'Tabla dinámica de geocercas · todas las unidades (Agrilux)' },
    {
      Concepto: 'Columnas',
      Detalle: columnasMode === 'division'
        ? 'Por división: cada división agrupa sus geocercas de campo (equivalente a Zonar, que solo reporta divisiones). La hoja Data conserva la geocerca de campo.'
        : 'Por geocerca de campo (más detalle que Zonar, que solo reporta divisiones).',
    },
    { Concepto: 'Días', Detalle: desdeDia === hastaDia ? desdeDia : `${desdeDia} a ${hastaDia}` },
    { Concepto: 'Valores', Detalle: `${metricaLabel} en horas (Duración3 / Resumen Geocer)` },
    { Concepto: 'Corte', Detalle: 'Cada día de 00:00:00 a 23:59:59 hora de Perú. Una visita que cruza la medianoche se parte en dos (sale a las 23:59:59 y vuelve a entrar a las 00:00:00).' },
    { Concepto: 'Area / Area Cod', Detalle: 'Area Cod = texto después de la "/" de la unidad en Zonar; Grupo = grupo asignado en Agrilux (Mapa > Grupos).' },
    { Concepto: 'Fuente', Detalle: 'public.agrotrack_visitas_dia (respaldo diario de horas por máquina y geocerca)' },
    { Concepto: 'Generado', Detalle: new Date().toLocaleString('es-PE') },
  ]);

  const nombre = desdeDia === hastaDia ? desdeDia : `${desdeDia}_a_${hastaDia}`;
  XLSX.writeFile(wb, `Agrilux_Geocercas_Todas_Unidades_${nombre}.xlsx`);
}

/**
 * Excel de la tabla dinámica "Tiempo en cada lote" (mismo diseño que el Excel
 * del Ing. Carlos): Mes > Fecha de entrada > Area Cod > Placa, columnas por
 * división (Division Pamp / Pom1 / Pom2 / Sal-Sip) y totales por área, día,
 * mes y general.
 */
export function exportarTablaDinamicaLotesExcel(permanencias, {
  columnasMode = 'division', valor = 'duracion_segundos', rangoTexto = '', etiqueta,
} = {}) {
  // Etiqueta visible de la placa/identificador (Hunter identifica por
  // equipo_id: en Hunter se muestra la unidad, en Zonar la placa).
  const etiquetaPlaca = typeof etiqueta === 'function' ? etiqueta : (v) => v;
  const etiquetaValor = ({ duracion_segundos: 'Duración', apagado_segundos: 'Apagado', ralenti_segundos: 'Ralentí', viaje_segundos: 'Viajando' })[valor] || 'Duración';
  const columnaDe = (f) => (columnasMode === 'division'
    ? normalizarDivision(f?.division, f?.geocerca) || 'Sin división'
    : String(f?.geocerca || f?.nombre || '').trim() || 'Sin geocerca');
  const valorDe = (f) => Math.round((Number(f?.[valor] || 0) / 3600) * 10000) / 10000;
  const fechaDe = (f) => String(f?.dia || '').trim().slice(0, 10);

  const columnasSet = new Set();
  const porDia = new Map();
  for (const f of permanencias || []) {
    const fecha = fechaDe(f);
    const col = columnaDe(f);
    if (!fecha || !col) continue;
    columnasSet.add(col);
    if (!porDia.has(fecha)) porDia.set(fecha, new Map());
    const areas = porDia.get(fecha);
    const area = codigoArea(f?.unidad, f?.placa) || '—';
    if (!areas.has(area)) areas.set(area, new Map());
    const placas = areas.get(area);
    const placa = String(f?.placa || '').trim() || 'Sin placa';
    if (!placas.has(placa)) placas.set(placa, new Map());
    const celdas = placas.get(placa);
    celdas.set(col, (celdas.get(col) || 0) + valorDe(f));
  }
  const columnas = [...columnasSet].sort((a, b) => a.localeCompare(b, 'es'));

  const wb = XLSX.utils.book_new();
  const aoa = [[`REPORTE DIARIO EN HORAS EN LAS GEOCERCAS · Suma de ${etiquetaValor} (h)`]];
  aoa.push(['Mes', 'Fecha de entrada', 'Area Cod', 'Placa', ...columnas, 'Total general']);
  const totales = new Map();
  let totalGeneral = 0;

  for (const fecha of [...porDia.keys()].sort()) {
    const [anio, mes, dia] = fecha.split('-');
    const etiquetaMes = `${MESES_CORTO[Number(mes) - 1] || mes} ${anio}`;
    const etiquetaDia = `${Number(dia)}-${MESES_CORTO[Number(mes) - 1] || mes}`;
    const areas = porDia.get(fecha);
    const totalesDia = new Map();
    let totalDia = 0;
    for (const area of [...areas.keys()].sort((a, b) => a.localeCompare(b, 'es'))) {
      const placas = areas.get(area);
      const totalesArea = new Map();
      let totalArea = 0;
      for (const placa of [...placas.keys()].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }))) {
        const celdas = placas.get(placa);
        let totalFila = 0;
        const fila = [etiquetaMes, etiquetaDia, area, etiquetaPlaca(placa)];
        for (const col of columnas) {
          const v = celdas.get(col) || 0;
          fila.push(v || null);
          totalFila += v;
          totalesDia.set(col, (totalesDia.get(col) || 0) + v);
          totalesArea.set(col, (totalesArea.get(col) || 0) + v);
          totales.set(col, (totales.get(col) || 0) + v);
        }
        fila.push(Math.round(totalFila * 10000) / 10000);
        totalDia += totalFila;
        totalArea += totalFila;
        aoa.push(fila);
      }
      aoa.push([etiquetaMes, etiquetaDia, area, `Total ${area}`, ...columnas.map((c) => totalesArea.get(c) || null), Math.round(totalArea * 10000) / 10000]);
    }
    aoa.push([etiquetaMes, etiquetaDia, '', `Total ${etiquetaDia}`, ...columnas.map((c) => totalesDia.get(c) || null), Math.round(totalDia * 10000) / 10000]);
    totalGeneral += totalDia;
  }
  aoa.push(['', '', '', 'Total general', ...columnas.map((c) => totales.get(c) || null), Math.round(totalGeneral * 10000) / 10000]);

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  for (let r = 2; r < aoa.length; r += 1) {
    for (let c = 4; c < aoa[0].length; c += 1) {
      const ref = XLSX.utils.encode_cell({ r, c });
      if (ws[ref] && ws[ref].t === 'n') ws[ref].z = '0.00';
    }
  }
  ws['!cols'] = [{ wch: 10 }, { wch: 12 }, { wch: 12 }, { wch: 16 }, ...columnas.map(() => ({ wch: 13 })), { wch: 13 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Reporte diario');

  agregarCriterio(wb, [
    { Concepto: 'Reporte', Detalle: 'Reporte diario en horas en las geocercas (Agrilux · réplica del Excel del Ing. Carlos)' },
    { Concepto: 'Rango', Detalle: rangoTexto || 'Todo el periodo' },
    { Concepto: 'Columnas', Detalle: columnasMode === 'division' ? 'Division Pamp / Pom1 / Pom2 / Sal-Sip' : 'Geocerca de campo' },
    { Concepto: 'Valores', Detalle: `${etiquetaValor} en horas con 2 decimales` },
    { Concepto: 'Fuente', Detalle: 'public.agrotrack_visitas_dia (respaldo diario de horas por máquina y geocerca)' },
    { Concepto: 'Generado', Detalle: new Date().toLocaleString('es-PE') },
  ]);
  const nombre = rangoTexto ? rangoTexto.replace(/[^\d-]+/g, '_').slice(0, 40) : 'reporte';
  XLSX.writeFile(wb, `Agrilux_Reporte_Diario_Geocercas_${nombre}.xlsx`);
}

/** "hace 12 h 30 min" para la hoja de detalle del estado por geocerca. */
function haceDesde(iso, ahora = new Date()) {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return 'sin reporte';
  const seg = Math.max(0, Math.floor((ahora.getTime() - t) / 1000));
  const dias = Math.floor(seg / 86400);
  const horas = Math.floor((seg % 86400) / 3600);
  const minutos = Math.floor((seg % 3600) / 60);
  if (dias > 0) return `hace ${dias} d ${horas} h`;
  if (horas > 0) return `hace ${horas} h ${minutos} min`;
  if (minutos > 0) return `hace ${minutos} min`;
  return 'hace instantes';
}

/**
 * Reporte "Estado por geocerca" con 3 estados a Excel.
 * @param {Array} grupos  salida de agruparPorGeocerca() (con `unidades` y
 *                        conteos ya calculados, para que el archivo coincida
 *                        con la pantalla)
 * @param {{generado?: Date|string|null, ahora?: Date, filtro?: string, sinTelemetria?: number}} opciones
 */
export function exportarEstadoPorGeocercaExcel(grupos, {
  generado = null,
  ahora = new Date(),
  filtro = '',
  sinTelemetria = 0,
} = {}) {
  const wb = XLSX.utils.book_new();
  const lista = grupos || [];

  const totales = lista.reduce(
    (acc, g) => ({
      apagado: acc.apagado + (g.apagado || 0),
      ralenti: acc.ralenti + (g.ralenti || 0),
      conduciendo: acc.conduciendo + (g.conduciendo || 0),
      sinDato: acc.sinDato + (g.sinDato || 0),
      total: acc.total + (g.total || 0),
    }),
    { apagado: 0, ralenti: 0, conduciendo: 0, sinDato: 0, total: 0 },
  );

  const resumen = [
    ['Geocerca', 'Apagado', 'Encendido lento (ralentí)', 'Conduciendo', 'Sin dato', 'Total unidades'],
    ...lista.map((g) => [g.geocerca, g.apagado || 0, g.ralenti || 0, g.conduciendo || 0, g.sinDato || 0, g.total || 0]),
    ['Total general', totales.apagado, totales.ralenti, totales.conduciendo, totales.sinDato, totales.total],
  ];
  const ws = XLSX.utils.aoa_to_sheet(resumen);
  ws['!cols'] = [{ wch: 34 }, { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 10 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Por geocerca');

  const detalle = [];
  lista.forEach((g) => {
    (g.unidades || []).forEach((u) => {
      detalle.push({
        'Geocerca': g.geocerca,
        'Placa': u.placa || '—',
        'Área': codigoArea(u.unidad, u.placa) || (u.descripcion && u.descripcion !== u.placa ? u.descripcion : '—'),
        'Estado': ETIQUETAS_ESTADO_GEO[u.estado] || 'Sin dato',
        'Velocidad (km/h)': u.ultima_velocidad == null ? '' : Math.round(Number(u.ultima_velocidad)),
        'Últ. posición': u.ultima_fecha ? formatearFechaLarga(u.ultima_fecha) : 'sin reporte',
        'Hace': haceDesde(u.ultima_fecha, ahora),
      });
    });
  });
  const wsDetalle = XLSX.utils.json_to_sheet(detalle);
  wsDetalle['!cols'] = [
    { wch: 34 }, { wch: 14 }, { wch: 24 }, { wch: 14 }, { wch: 16 }, { wch: 26 }, { wch: 20 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDetalle, 'Detalle');

  agregarCriterio(wb, [
    { Concepto: 'Reporte', Detalle: 'Estado por geocerca · 3 estados (Agrilux)' },
    { Concepto: 'Estados', Detalle: 'Apagado = motor apagado/estacionado · Encendido lento (ralentí) = encendido y 0 a 5 km/h · Conduciendo = más de 5 km/h' },
    { Concepto: 'Sin dato', Detalle: 'Última posición mayor a 30 min o fecha inválida. No se suma a los 3 estados (columna aparte).' },
    { Concepto: 'Agrupación', Detalle: 'Por la geocerca que contiene la última posición (PostGIS). Fuera de todas: "Sin geocerca".' },
    { Concepto: 'Conteos', Detalle: 'Son unidades en cada estado en este momento, no horas.' },
    { Concepto: 'Filtro', Detalle: filtro || 'Sin filtro de búsqueda' },
    { Concepto: 'Sin telemetría', Detalle: `${sinTelemetria} unidad(es) sin posición cargada, excluidas del reporte` },
    { Concepto: 'Fuente', Detalle: 'agrotrack_estado_vivo_flota (Zonar en vivo) o agrotrack_estado_unidades_flota (histórico) + agrotrack_geocercas_reportes' },
    { Concepto: 'Horario', Detalle: 'Hora de Perú (UTC-5)' },
    { Concepto: 'Generado', Detalle: (generado ? new Date(generado) : new Date()).toLocaleString('es-PE') },
  ]);

  const fecha = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Agrilux_Estado_por_Geocerca_${fecha}.xlsx`);
}
