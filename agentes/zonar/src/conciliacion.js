/** Comparación conservadora: no modifica datos ni presume que una diferencia es un fallo. */
const claveEvento = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

export function conciliarPosiciones(proveedor = [], existentes = []) {
  const { coincidentes, faltantes, dudosas, invalidas } = clasificarPosiciones(proveedor, existentes);
  return { recibidas: proveedor.length, coincidentes, sinCoincidencia: faltantes.length, dudosas: dudosas.length, invalidas: invalidas.length };
}

export function clasificarPosiciones(proveedor = [], existentes = []) {
  const porInstante = new Map();
  for (const fila of existentes) {
    const t = Date.parse(fila.fecha);
    if (!Number.isFinite(t)) continue;
    const grupo = porInstante.get(t) || [];
    grupo.push(fila);
    porInstante.set(t, grupo);
  }
  const resultado = { coincidentes: 0, faltantes: [], dudosas: [], invalidas: [] };
  const vistos = new Set();
  const nuevosPorInstante = new Map();
  for (const fila of proveedor) {
    const t = Date.parse(fila?.fecha);
    if (!Number.isFinite(t) || !fila?.placa || fila.latitud == null || fila.longitud == null
      || !Number.isFinite(Number(fila.latitud)) || !Number.isFinite(Number(fila.longitud))) {
      resultado.invalidas.push(fila);
      continue;
    }
    const firma = [String(fila.placa).trim().toUpperCase(), t, claveEvento(fila.evento),
      Number(fila.latitud).toFixed(5), Number(fila.longitud).toFixed(5)].join('|');
    if (vistos.has(firma)) continue;
    vistos.add(firma);
    const candidatas = porInstante.get(t) || [];
    if (!candidatas.length) {
      const anterior = nuevosPorInstante.get(t);
      if (anterior) {
        if (anterior === firma) continue;
        if (anterior !== 'dudosa') {
          const previa = resultado.faltantes.findIndex((p) => Date.parse(p.fecha) === t);
          if (previa >= 0) resultado.dudosas.push(...resultado.faltantes.splice(previa, 1));
        }
        resultado.dudosas.push(fila);
        nuevosPorInstante.set(t, 'dudosa');
      } else {
        nuevosPorInstante.set(t, firma);
        resultado.faltantes.push(fila);
      }
      continue;
    }
    const iguales = candidatas.filter((p) =>
      String(p.placa || '').trim().toUpperCase() === String(fila.placa).trim().toUpperCase()
      && claveEvento(p.evento) === claveEvento(fila.evento)
      && p.latitud != null && p.longitud != null
      && Math.abs(Number(p.latitud) - Number(fila.latitud)) <= 0.00001
      && Math.abs(Number(p.longitud) - Number(fila.longitud)) <= 0.00001);
    if (iguales.length === 1) resultado.coincidentes += 1;
    else resultado.dudosas.push(fila);
  }
  return resultado;
}
