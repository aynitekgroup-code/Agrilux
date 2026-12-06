/** Un resumen Hunter de duración nula no acredita observación durante el día. */
export function resumenHunterSinDuracion(resumen) {
  const total = resumen?.total;
  if (total == null || String(total).trim() === '') return false;
  const texto = String(total).trim();
  return /^(?:0+(?:[.,]0+)?\s*(?:h|m|s)\s*)+$/i.test(texto)
    || /^0{1,2}:00(?::00)?$/.test(texto);
}
