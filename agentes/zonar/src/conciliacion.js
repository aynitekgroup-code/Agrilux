/** Comparación conservadora: no modifica datos ni presume que una diferencia es un fallo. */
const claveEvento = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

export function conciliarPosiciones(proveedor = [], existentes = []) {
  const porInstante = new Map();
  for (const fila of existentes) {
    const t = Date.parse(fila.fecha);
    if (!Number.isFinite(t)) continue;
    const grupo = porInstante.get(t) || [];
    grupo.push(fila);
    porInstante.set(t, grupo);
  }
  const resultado = { recibidas: proveedor.length, coincidentes: 0, sinCoincidencia: 0, dudosas: 0, invalidas: 0 };
  for (const fila of proveedor) {
    const t = Date.parse(fila?.fecha);
    if (!Number.isFinite(t) || !fila?.placa || fila.latitud == null || fila.longitud == null
      || !Number.isFinite(Number(fila.latitud)) || !Number.isFinite(Number(fila.longitud))) {
      resultado.invalidas += 1;
      continue;
    }
    const candidatas = porInstante.get(t) || [];
    if (!candidatas.length) { resultado.sinCoincidencia += 1; continue; }
    const iguales = candidatas.filter((p) =>
      String(p.placa || '').trim().toUpperCase() === String(fila.placa).trim().toUpperCase()
      && claveEvento(p.evento) === claveEvento(fila.evento)
      && p.latitud != null && p.longitud != null
      && Math.abs(Number(p.latitud) - Number(fila.latitud)) <= 0.00001
      && Math.abs(Number(p.longitud) - Number(fila.longitud)) <= 0.00001);
    if (iguales.length === 1) resultado.coincidentes += 1;
    else resultado.dudosas += 1;
  }
  return resultado;
}
