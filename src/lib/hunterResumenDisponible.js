/** Un resumen Hunter de duración nula no acredita observación durante el día. */
export function resumenHunterSinDuracion(resumen) {
  const total = resumen?.total;
  if (total == null || String(total).trim() === '') return false;
  const texto = String(total).trim();
  return /^(?:0+(?:[.,]0+)?\s*(?:h|m|s)\s*)+$/i.test(texto)
    || /^0{1,2}:00(?::00)?$/.test(texto);
}

/**
 * Convierte una duración de Hunter ("23h 59m 59s", "10m", "0s") a segundos.
 * Devuelve null si no se puede interpretar; nunca inventa 0.
 */
export function segundosDuracionHunter(valor) {
  if (valor == null) return null;
  const texto = String(valor).trim();
  if (!texto) return null;
  if (/^\d+(?:[.,]\d+)?$/.test(texto)) return Number(texto.replace(',', '.'));
  const partes = texto.match(/^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?\s*(?:(\d+)\s*s)?$/i);
  if (!partes) return null;
  const [, horas, minutos, segundos] = partes;
  if (horas == null && minutos == null && segundos == null) return null;
  return Number(horas || 0) * 3600 + Number(minutos || 0) * 60 + Number(segundos || 0);
}

/**
 * Equivalencia verificada de los estados Hunter con Stop / Idle / Drive:
 *   Idle  = ralentí
 *   Drive = movimiento
 *   Stop  = detenido − ralentí
 * En los resúmenes guardados se cumple `detenido + movimiento = total`.
 * Si esa comprobación falla o falta un campo, se devuelve null para que la
 * interfaz muestre «—» en vez de repartir el tiempo a la fuerza.
 */
export function estadosResumenHunter(resumen) {
  const total = segundosDuracionHunter(resumen?.total);
  const detenido = segundosDuracionHunter(resumen?.detenido);
  const ralenti = segundosDuracionHunter(resumen?.ralenti);
  const movimiento = segundosDuracionHunter(resumen?.movimiento);
  if ([total, detenido, ralenti, movimiento].some((v) => v == null)) return null;
  const stop = detenido - ralenti;
  if (stop < 0) return null;
  if (Math.abs(detenido + movimiento - total) > 2) return null;
  return { stop, idle: ralenti, drive: movimiento, total };
}
