/**
 * Agrilux Sentinel AI — lógica de vista (Fases 3 y 4)
 * Funciones puras para el dashboard agrícola y el panel agronómico:
 * agregados, filtros, semáforo de riesgos, métricas de alertas, mapa y
 * exportación. Sin React y sin red: se prueban en Node.
 *
 * El motor de riesgos es el compartido (riesgos.js): una sola fuente para
 * la página, WhatsApp y las pruebas.
 */
import {
  evaluarRiesgos, estadoDispositivo, ETIQUETA_NIVEL, NIVELES,
} from '../../supabase/functions/sentinel-whatsapp/riesgos.js';

export { ETIQUETA_NIVEL, NIVELES };

/** Dato ausente: «—», nunca cero. */
export const SIN_DATO = '—';

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
export const fmt = (v, sufijo = '') => (num(v) == null ? SIN_DATO : (sufijo ? `${v} ${sufijo}` : `${v}`));
export const fmtFecha = (iso) => {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return SIN_DATO;
  return d.toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' });
};

/** Nivel máximo entre varios (para el semáforo global). */
export function nivelMaximo(niveles) {
  const validos = niveles.filter((n) => NIVELES.includes(n));
  if (!validos.length) return 'sin_datos';
  return validos.reduce((max, n) => (NIVELES.indexOf(n) > NIVELES.indexOf(max) ? n : max));
}

/**
 * Evaluación de UN dispositivo para la vista general.
 * @param {object} p { dispositivo, lecturas, alertas, ahora }
 * @returns {{id, nombre, fundo, sector, nivel, etiqueta, riesgos, conexion,
 *            bateria, ultima, sinDatos, alertasPendientes}}
 */
export function evaluarDispositivo({ dispositivo = {}, lecturas = [], alertas = [], ahora = Date.now() } = {}) {
  const serie = (Array.isArray(lecturas) ? lecturas : [])
    .filter((l) => Number.isFinite(Date.parse(l.fecha)))
    .sort((a, b) => Date.parse(a.fecha) - Date.parse(b.fecha));
  const motor = evaluarRiesgos(serie, dispositivo.reglas || {}, ahora);
  const ultima = serie.at(-1) || null;
  const est = estadoDispositivo(ultima, dispositivo, ahora);
  const pendientes = (Array.isArray(alertas) ? alertas : [])
    .filter((a) => (a.validacion || 'pendiente') === 'pendiente');
  const nivel = motor.estado === 'datos_insuficientes' ? 'sin_datos' : motor.nivel;
  return {
    id: dispositivo.id,
    nombre: dispositivo.nombre || dispositivo.identificador || SIN_DATO,
    fundo: dispositivo.fundo || SIN_DATO,
    sector: dispositivo.sector || SIN_DATO,
    cultivo: dispositivo.cultivo || SIN_DATO,
    gps_lat: num(dispositivo.gps_lat), gps_lon: num(dispositivo.gps_lon),
    intervalo_min: num(dispositivo.intervalo_min) || 15,
    activo: dispositivo.activo !== false,
    nivel,
    etiqueta: ETIQUETA_NIVEL[nivel] || 'Sin datos suficientes',
    resumen: motor.resumen,
    riesgos: motor.riesgos || [],
    riesgosActivos: (motor.riesgos || []).filter((r) => r.nivel !== 'bajo'),
    conexion: est.conexion,
    bateria: est.bateria,
    bateria_v: est.bateria_v ?? null,
    antiguedad_min: est.antiguedad_min ?? null,
    ultima,
    ultimaFecha: ultima?.fecha || null,
    sinDatos: motor.estado === 'datos_insuficientes',
    alertasPendientes: pendientes.length,
    simulado: dispositivo.simulado === true || serie.some((l) => l.origen === 'simulador'),
  };
}

/**
 * Resumen agregado de todos los dispositivos de la vista general.
 * @param {Array} evaluaciones salida de evaluarDispositivo
 */
export function resumenVista(evaluaciones = []) {
  const lista = evaluaciones || [];
  const niveles = lista.map((e) => e.nivel).filter((n) => n !== 'sin_datos');
  return {
    dispositivos: lista.length,
    activos: lista.filter((e) => e.activo).length,
    conectados: lista.filter((e) => e.conexion === 'conectado').length,
    sinReporte: lista.filter((e) => ['sin_reporte', 'desconectado', 'sin_datos'].includes(e.conexion)).length,
    bateriaAlerta: lista.filter((e) => e.bateria === 'baja' || e.bateria === 'critica').length,
    sinDatos: lista.filter((e) => e.sinDatos).length,
    nivelMayor: nivelMaximo(niveles),
    etiquetaNivel: ETIQUETA_NIVEL[nivelMaximo(niveles)] || 'Sin datos suficientes',
    alertasPendientes: lista.reduce((s, e) => s + e.alertasPendientes, 0),
    riesgosActivos: lista.reduce((s, e) => s + e.riesgosActivos.length, 0),
    fundos: [...new Set(lista.map((e) => e.fundo).filter((f) => f !== SIN_DATO))].sort(),
    sectores: [...new Set(lista.map((e) => e.sector).filter((s) => s !== SIN_DATO))].sort(),
    simulado: lista.some((e) => e.simulado),
  };
}

/**
 * Filtros de la vista general: fundo, sector, dispositivo, nivel y búsqueda.
 * Los campos vacíos no filtran. `nivel` acepta un nivel o 'con_riesgo'.
 */
export function aplicarFiltros(evaluaciones = [], filtros = {}) {
  const { fundo, sector, dispositivo, nivel, busqueda } = filtros;
  const norm = (s) => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return (evaluaciones || []).filter((e) => {
    if (fundo && e.fundo !== fundo) return false;
    if (sector && e.sector !== sector) return false;
    if (dispositivo && e.id !== dispositivo) return false;
    if (nivel === 'con_riesgo' && !['moderado', 'alto', 'critico'].includes(e.nivel)) return false;
    if (nivel && nivel !== 'con_riesgo' && e.nivel !== nivel) return false;
    if (busqueda) {
      const q = norm(busqueda);
      if (![e.nombre, e.fundo, e.sector].some((x) => norm(x).includes(q))) return false;
    }
    return true;
  });
}

/** Recomendaciones activas (riesgo con nivel > bajo), ordenadas por severidad. */
export function recomendaciones(evaluaciones = []) {
  const salida = [];
  for (const e of evaluaciones || []) {
    for (const r of e.riesgosActivos || []) {
      salida.push({
        dispositivo: e.nombre, fundo: e.fundo, sector: e.sector,
        riesgo: r.nombre, nivel: r.nivel, accion: r.accion,
        explicacion: r.descripcion, factores: r.factores,
      });
    }
  }
  return salida.sort((a, b) => NIVELES.indexOf(b.nivel) - NIVELES.indexOf(a.nivel));
}

/**
 * Métricas de alertas para el panel agronómico.
 * La precisión solo se publica con al menos `minimasValidadas` (10)
 * alertas validadas; con menos se devuelve null (no se inventa un %).
 */
export function metricasAlertas(alertas = [], minimasValidadas = 10) {
  const lista = alertas || [];
  const validadas = lista.filter((a) => ['confirmada', 'descartada'].includes(a.validacion));
  const confirmadas = validadas.filter((a) => a.validacion === 'confirmada').length;
  const descartadas = validadas.filter((a) => a.validacion === 'descartada').length;
  const falsas = lista.filter((a) => a.falsa_alarma).length;
  const precision = validadas.length >= minimasValidadas
    ? +((confirmadas / validadas.length) * 100).toFixed(1)
    : null;
  return {
    total: lista.length,
    pendientes: lista.filter((a) => (a.validacion || 'pendiente') === 'pendiente').length,
    confirmadas, descartadas, falsasAlarma: falsas,
    validadas: validadas.length,
    precision,
    precisionVisible: precision == null
      ? `Se necesitan al menos ${minimasValidadas} alertas validadas (van ${validadas.length}).`
      : `${precision} % de las alertas validadas se confirmaron (${confirmadas}/${validadas.length}).`,
    porNivel: Object.fromEntries(NIVELES.map((n) => [n, lista.filter((a) => a.nivel === n).length])),
  };
}

/**
 * Proyección simple de puntos GPS a un plano 0..1 para el mapa del dashboard.
 * Sin token ni dependencias: sirve aunque el dispositivo no tenga GPS (se
 * excluye del mapa y se lista como «sin coordenadas»).
 */
export function puntosMapa(evaluaciones = []) {
  const conGps = (evaluaciones || []).filter((e) => e.gps_lat != null && e.gps_lon != null);
  const sinGps = (evaluaciones || []).filter((e) => e.gps_lat == null || e.gps_lon == null);
  if (!conGps.length) return { puntos: [], sinGps, rango: null };
  const lats = conGps.map((e) => e.gps_lat);
  const lons = conGps.map((e) => e.gps_lon);
  const latMin = Math.min(...lats), latMax = Math.max(...lats);
  const lonMin = Math.min(...lons), lonMax = Math.max(...lons);
  const spanLat = latMax - latMin || 0.01;
  const spanLon = lonMax - lonMin || 0.01;
  return {
    rango: { latMin, latMax, lonMin, lonMax },
    sinGps,
    puntos: conGps.map((e) => ({
      id: e.id, nombre: e.nombre, fundo: e.fundo, sector: e.sector, nivel: e.nivel,
      // y invertido: el norte arriba
      x: (e.gps_lon - lonMin) / spanLon,
      y: 1 - (e.gps_lat - latMin) / spanLat,
      lat: e.gps_lat, lon: e.gps_lon,
    })),
  };
}

/** Historial WhatsApp para la vista (mensajes ya guardados). */
export function resumenMensajes(mensajes = []) {
  const lista = mensajes || [];
  const porEstado = (est) => lista.filter((m) => m.estado === est).length;
  return {
    total: lista.length,
    enviados: porEstado('enviado'),
    simulados: porEstado('simulado'),
    errores: porEstado('error'),
    pendientes: porEstado('pendiente'),
    ultimos: lista.slice(0, 10),
  };
}

/** Escapa un valor para CSV. */
function celda(v) {
  const s = v == null || v === '' ? SIN_DATO : String(v);
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Exporta filas a CSV (separador «;», UTF-8 con BOM para Excel en español).
 * @param {Array<object>} filas
 * @param {Array<{clave: string, etiqueta: string}>} columnas
 */
export function csvDe(filas, columnas) {
  const cab = columnas.map((c) => celda(c.etiqueta)).join(';');
  const cuerpo = (filas || []).map((f) => columnas.map((c) => celda(f[c.clave])).join(';'));
  return `\uFEFF${[cab, ...cuerpo].join('\r\n')}`;
}

/** Dispara la descarga de un archivo de texto en el navegador. */
export function descargarArchivo(nombre, contenido, tipo = 'text/csv;charset=utf-8') {
  const blob = new Blob([contenido], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Nombre de archivo con fecha local: `sentinel-vista-2026-12-08.csv`. */
export function nombreArchivo(base, extension = 'csv', ahora = new Date()) {
  const f = (n) => String(n).padStart(2, '0');
  return `${base}-${ahora.getFullYear()}-${f(ahora.getMonth() + 1)}-${f(ahora.getDate())}.${extension}`;
}

/**
 * Historial de versiones de una regla (panel agronómico): ordena por versión
 * y marca cuál está aprobada.
 */
export function historialReglas(reglas = [], clave) {
  return (reglas || [])
    .filter((r) => !clave || r.clave === clave)
    .sort((a, b) => (b.version || 0) - (a.version || 0));
}

/** ¿Puede configurar reglas y destinatarios este rol? (espejo de la RLS) */
export function puedeConfigurar(rol) {
  return ['administrador', 'ingeniero'].includes(rol);
}

/** Validación de una regla antes de guardarla (números y rangos). */
export function validarRegla(parametros = {}) {
  const errores = [];
  for (const [k, v] of Object.entries(parametros)) {
    if (v === '' || v == null) errores.push(`Falta el valor de ${k}.`);
    else if (!Number.isFinite(Number(v))) errores.push(`${k} debe ser numérico.`);
  }
  if (Number.isFinite(Number(parametros.temp_min)) && Number.isFinite(Number(parametros.temp_max))
    && Number(parametros.temp_min) >= Number(parametros.temp_max)) {
    errores.push('La temperatura mínima debe ser menor que la máxima.');
  }
  for (const clave of ['humedad_min', 'humedad_max', 'suelo_min', 'suelo_max']) {
    if (parametros[clave] != null && Number.isFinite(Number(parametros[clave]))
      && (Number(parametros[clave]) < 0 || Number(parametros[clave]) > 100)) {
      errores.push(`${clave} debe estar entre 0 y 100.`);
    }
  }
  return { valido: errores.length === 0, errores };
}

export default {
  evaluarDispositivo, resumenVista, aplicarFiltros, recomendaciones, metricasAlertas,
  puntosMapa, resumenMensajes, csvDe, nombreArchivo, historialReglas, puedeConfigurar, validarRegla,
};
