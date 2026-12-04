/** HTML del ReportViewer de Zonar, reporte 4 (Events Summary), un día y unidad. */
const texto = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ')
  .replace(/&amp;/gi, '&').replace(/\s+/g, ' ').trim();
const segundos = (s) => {
  const m = /^(\d{2}):([0-5]\d):([0-5]\d)$/.exec(s || '');
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
};

export function interpretarResumenOficial(html, placa, dia) {
  if (!/Events Summary Report|Reporte de Eventos Resumidos/i.test(html)) {
    throw new Error('Zonar no devolvió el reporte oficial de eventos.');
  }
  const filas = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) =>
    [...r[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)]
      .map((c) => texto(c[1])).filter(Boolean));
  const cabecera = filas.filter((r) => r[0]?.toUpperCase().startsWith('UNIT: '));
  if (cabecera.length !== 1 || cabecera[0][0].slice(6).split('/')[0].toUpperCase() !== placa.toUpperCase()) {
    throw new Error('El reporte oficial no identifica exactamente la unidad solicitada.');
  }
  const [y, m, d] = dia.split('-');
  const fechas = new Set([`${Number(m)}/${Number(d)}/${y}`, `${Number(d)}/${Number(m)}/${y}`]);
  const datos = filas.filter((r) => fechas.has(r[0]) && r.length === 8);
  if (datos.length === 0) return null; // Zonar no generó fila: NO fabricar 24 h de Stop.
  if (datos.length !== 1) throw new Error('Zonar devolvió varias filas de día para la unidad.');
  const fila = datos[0];
  const [stop, idle, drive, total] = [fila[1], fila[3], fila[5], fila[7]].map(segundos);
  if ([stop, idle, drive, total].some((n) => n == null) || total !== 86399
    || stop + idle + drive !== total) throw new Error('Duraciones oficiales incompletas o inconsistentes.');
  return { dia, placa: placa.toUpperCase(), stop_segundos: stop, idle_segundos: idle,
    drive_segundos: drive, total_segundos: total };
}

export async function descargarResumenOficial(zonar, token, { unitId, placa, dia }) {
  const params = { UnitID: unitId, reportid: 4, DateFrom: `${dia} 00:00:00`,
    DateTo: `${dia} 23:59:59`, IsGroup: 0, UTC_Convertion: 0, LevelOfDetail: 0 };
  const url = new URL('/wcf/appnet/reportviewer.aspx', zonar.base);
  url.search = new URLSearchParams({ tkn: token, pt: JSON.stringify(params),
    lan: zonar.lang, channel: 'GPSV6', UICulture: 'es-CO' });
  const respuesta = await fetch(url, { signal: AbortSignal.timeout(90000) });
  if (!respuesta.ok) throw new Error(`Zonar reportviewer HTTP ${respuesta.status}.`);
  const html = await respuesta.text();
  if (html.length > 2000000) throw new Error('Reporte oficial demasiado grande.');
  return interpretarResumenOficial(html, placa, dia);
}

export async function guardarResumenesOficiales(supabase, empresaId, filas) {
  let guardadas = 0;
  for (let i = 0; i < filas.length; i += 100) {
    const lote = filas.slice(i, i + 100).map((f) => ({ ...f, empresa_id: empresaId,
      sincronizado_en: new Date().toISOString() }));
    const { data, error } = await supabase.from('zonar_eventos_oficiales')
      .upsert(lote, { onConflict: 'empresa_id,dia,placa' }).select('placa');
    if (error) throw new Error(`No se guardó el resumen oficial: ${error.message}`);
    guardadas += data?.length || 0;
  }
  return guardadas;
}
