/** Texto después de la "/" de la unidad ("T8F-909/APLI.DRON" -> "APLI.DRON"). */
export function codigoArea(unidad, placa = '') {
  const texto = String(unidad || '').trim();
  const i = texto.indexOf('/');
  if (i === -1) return texto && texto !== placa ? texto : '';
  return texto.slice(i + 1).trim();
}
