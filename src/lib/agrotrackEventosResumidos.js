/**
 * src/lib/agrotrackEventosResumidos.js
 * Reporte 15 de Zonar ("Eventos resumidos"): Stop / Idle / Drive por unidad.
 *
 * Los segundos de Drive e Idle salen de la RPC agrotrack_actividad_flota
 * (mismo criterio único que el reporte de actividad: viaje = encendido y
 * velocidad > 5 km/h; ralentí = encendido y <= 5 km/h). La RPC no aporta
 * tiempo apagado observado; Stop se incorpora por separado solo entre
 * eventos consecutivos de detención.
 *
 * El total del rango es la duración del periodo consultado, limitada al
 * periodo realmente cargado (intersección con min/max(fecha) de la empresa),
 * para que un mes o un día a medias no inflen el Stop con tiempo en el que
 * todavía no había datos.
 *
 * OJO: esto es un derivado de filas YA agregadas por SQL (una por unidad),
 * nunca de las +100 mil posiciones crudas: el límite de 1000 filas de
 * PostgREST sigue intacto.
 */

/**
 * Duración en segundos del rango consultado, limitada al periodo cargado.
 * @param {{desde: string|null, hasta: string|null}} consulta
 * @param {{desde: string|null, hasta: string|null}|null} periodo
 * @returns {number|null}
 */
export function segundosDelRango(consulta, periodo) {
  const desde = Date.parse(consulta?.desde || '');
  const hasta = Date.parse(consulta?.hasta || '');
  if (!Number.isFinite(desde) || !Number.isFinite(hasta) || hasta <= desde) return null;
  let inicio = desde;
  let fin = hasta;
  const pDesde = Date.parse(periodo?.desde || '');
  const pHasta = Date.parse(periodo?.hasta || '');
  if (Number.isFinite(pDesde)) inicio = Math.max(inicio, pDesde);
  if (Number.isFinite(pHasta)) fin = Math.min(fin, pHasta);
  if (fin <= inicio) return null;
  return Math.round((fin - inicio) / 1000);
}

/** Intersección del rango y un día calendario de Perú, sin ampliar datos. */
export function segundosDelDia(dia, consulta, periodo) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dia || ''))) return null;
  const inicioDia = Date.parse(`${dia}T00:00:00-05:00`);
  const desde = Date.parse(consulta?.desde || '');
  const hasta = Date.parse(consulta?.hasta || '');
  if (![inicioDia, desde, hasta].every(Number.isFinite)) return null;
  const inicio = Math.max(inicioDia, desde);
  const fin = Math.min(inicioDia + 86400000, hasta);
  if (fin <= inicio) return null;
  return segundosDelRango({ desde: new Date(inicio).toISOString(), hasta: new Date(fin).toISOString() }, periodo);
}

/** Segundos -> "HH:MM:SS" (las horas no se limitan a 24: un mes da 720:00:00). */
export function formatearHMS(segundos) {
  const s = Math.max(0, Math.round(Number(segundos || 0)));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const g = s % 60;
  const dd = (n) => String(n).padStart(2, '0');
  return `${dd(h)}:${dd(m)}:${dd(g)}`;
}

function porcentaje(valor, total) {
  return Math.round((valor / total) * 1000) / 10;
}

/**
 * Convierte las filas de agrotrack_actividad_flota en las filas del reporte
 * 15: tiempo y porcentaje de Stop / Idle / Drive / Total por unidad.
 * @param {Array} filas        filas de agrotrack_actividad_flota (agrupar 'unidad')
 * @param {number|null} totalSegundos  segundosDelRango(...)
 * @returns {Array} { placa, unidad, stop, idle, drive, total,
 *                    pct_stop, pct_idle, pct_drive }
 */
export function calcularEventosResumidos(filas, totalSegundos) {
  const total = Number(totalSegundos);
  const valido = Number.isFinite(total) && total > 0;
  return (filas || []).map((f) => {
    if (f.sin_datos_rango || f.sin_telemetria) return {
      ...f, stop: null, idle: null, drive: null, total: null,
      pct_stop: null, pct_idle: null, pct_drive: null,
    };
    const drive = Number(f.viaje_segundos || 0);
    const idle = Number(f.ralenti_segundos || 0);
    // La RPC no entrega tiempo apagado ni cobertura por unidad: el resto del
    // rango incluye huecos sin señal y no puede identificarse como Stop.
    const stop = null;
    const pctDrive = valido ? porcentaje(drive, total) : null;
    const pctIdle = valido ? porcentaje(idle, total) : null;
    const pctStop = null;
    return {
      ...f,
      placa: f.placa,
      unidad: f.unidad || f.placa,
      stop,
      idle,
      drive,
      total: valido ? total : null,
      pct_stop: pctStop,
      pct_idle: pctIdle,
      pct_drive: pctDrive,
    };
  });
}

/** NULL conserva la distinción entre Stop observado y ausencia de evidencia. */
export function combinarStopObservado(filas, observaciones) {
  const porClave = new Map(observaciones.map((f) => [`${f.placa}|${f.dia}`, f]));
  return filas.map((fila) => {
    const dato = porClave.get(`${fila.placa}|${fila.periodo}`);
    const segundos = Number(dato?.stop_segundos);
    return { ...fila, origen: 'agrilux-observado',
      stop: dato?.stop_segundos == null || !Number.isFinite(segundos) ? null : segundos,
      pct_stop: dato?.stop_segundos == null || !Number.isFinite(segundos) || !fila.total
        ? null : porcentaje(segundos, fila.total) };
  });
}

/** Anteponer los tiempos oficiales íntegros; no mezclar estados ni prorratear días. */
export function aplicarEventosOficiales(filas, oficiales, consulta) {
  const desde = Date.parse(consulta?.desde || '');
  const hasta = Date.parse(consulta?.hasta || '');
  const presentes = new Map(filas.map((f, i) => [`${String(f.placa).toUpperCase()}|${f.periodo}`, i]));
  const resultado = filas.map((f) => ({
    ...f, origen: 'sin-resumen-oficial', stop: null, idle: null, drive: null,
    total: null, pct_stop: null, pct_idle: null, pct_drive: null,
  }));
  for (const o of oficiales) {
    const inicioDia = Date.parse(`${o.dia}T00:00:00-05:00`);
    if (!Number.isFinite(desde) || !Number.isFinite(hasta)
      || desde > inicioDia || hasta < inicioDia + 86399000) continue;
    const total = Number(o.total_segundos);
    const stop = Number(o.stop_segundos);
    const idle = Number(o.idle_segundos);
    const drive = Number(o.drive_segundos);
    if (total !== 86399 || ![stop, idle, drive].every(Number.isFinite)
      || stop + idle + drive !== total) continue;
    const clave = `${String(o.placa).toUpperCase()}|${o.dia}`;
    const i = presentes.get(clave);
    const previo = i == null ? { placa: o.placa, periodo: o.dia, unidad: o.placa } : resultado[i];
    const fila = { ...previo, sin_datos_rango: false, origen: 'zonar-oficial',
      sincronizado_en: o.sincronizado_en, stop, idle, drive, total,
      pct_stop: porcentaje(stop, total), pct_idle: porcentaje(idle, total),
      pct_drive: porcentaje(drive, total) };
    if (i == null) { presentes.set(clave, resultado.length); resultado.push(fila); }
    else resultado[i] = fila;
  }
  return resultado;
}

/** Cobertura de filas visibles, distinta de la cantidad de días con algún cierre. */
export function coberturaEventosOficiales(filas) {
  const total = (filas || []).length;
  const oficiales = (filas || []).filter((f) => f.origen === 'zonar-oficial').length;
  return { oficiales, sinOficial: total - oficiales };
}

/** Totales del pie (la flota completa): sumas y porcentajes sobre la suma. */
export function totalesEventosResumidos(filas) {
  const suma = (campo) => (filas || []).reduce((s, f) => s + Number(f[campo] || 0), 0);
  const conTotal = (filas || []).filter((f) => f.total != null);
  const stop = conTotal.length && conTotal.every((f) => f.stop != null) ? suma('stop') : null;
  const idle = conTotal.length ? suma('idle') : null;
  const drive = conTotal.length ? suma('drive') : null;
  const total = conTotal.length ? suma('total') : null;
  const valido = total > 0;
  const pctDrive = valido ? porcentaje(drive, total) : null;
  const pctIdle = valido ? porcentaje(idle, total) : null;
  return {
    stop,
    idle,
    drive,
    total,
    pct_stop: stop != null && valido ? porcentaje(stop, total) : null,
    pct_idle: pctIdle,
    pct_drive: pctDrive,
  };
}
