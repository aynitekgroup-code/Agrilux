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
      // Instante ausente en Agrilux: la marca es insertable. Zonar emite
      // VARIOS eventos en el mismo segundo con las mismas coordenadas
      // ("Conduciendo + Entrada a Geocerca + Salida de Geocerca"); cada uno
      // tiene su propio source_key, así que todos se insertan. Antes esta
      // segunda marca marcaba el instante como "dudoso" y se perdían.
      const coords = `${Number(fila.latitud).toFixed(5)},${Number(fila.longitud).toFixed(5)}`;
      const enCola = nuevosPorInstante.get(t);
      if (enCola) {
        if (enCola.firmas.has(firma)) continue;
        // Mismo segundo con coordenadas distintas: no es el mismo fix GPS y
        // no se inserta automáticamente (queda para revisión manual).
        if (enCola.coords !== coords) { resultado.dudosas.push(fila); continue; }
        enCola.firmas.add(firma);
      } else {
        nuevosPorInstante.set(t, { firmas: new Set([firma]), coords });
      }
      resultado.faltantes.push(fila);
      continue;
    }
    const iguales = candidatas.filter((p) =>
      String(p.placa || '').trim().toUpperCase() === String(fila.placa).trim().toUpperCase()
      && claveEvento(p.evento) === claveEvento(fila.evento)
      && p.latitud != null && p.longitud != null
      && Math.abs(Number(p.latitud) - Number(fila.latitud)) <= 0.00001
      && Math.abs(Number(p.longitud) - Number(fila.longitud)) <= 0.00001);
    if (iguales.length) { resultado.coincidentes += 1; continue; }
    // El instante existe en Agrilux pero con OTRO evento y las MISMAS
    // coordenadas: es el mismo fix GPS con un evento que a Agrilux le falta
    // ("Conduciendo" guardado, "Entrada a Geocerca" en Zonar). Como el
    // source_key incluye el evento, insertarlo no duplica la fila.
    const mismoFix = candidatas.filter((p) =>
      String(p.placa || '').trim().toUpperCase() === String(fila.placa).trim().toUpperCase()
      && p.latitud != null && p.longitud != null
      && Math.abs(Number(p.latitud) - Number(fila.latitud)) <= 0.00001
      && Math.abs(Number(p.longitud) - Number(fila.longitud)) <= 0.00001);
    if (mismoFix.length) { resultado.faltantes.push(fila); continue; }
    // Mismo segundo con coordenadas distintas: no se puede afirmar que sea el
    // mismo punto, así que no se inserta automáticamente.
    resultado.dudosas.push(fila);
  }
  return resultado;
}
