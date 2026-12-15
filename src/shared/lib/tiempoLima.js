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
