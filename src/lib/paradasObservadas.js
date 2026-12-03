/**
 * Agrupa posiciones consecutivas con velocidad cero observada.
 * Un hueco de más de diez minutos o una velocidad ausente corta el tramo.
 * No se extrapola antes de la primera ni después de la última posición.
 */
export function paradasObservadas(puntos = []) {
  const ordenados = [...puntos].filter((p) => Number.isFinite(Date.parse(p?.fecha || '')))
    .sort((a, b) => Date.parse(a.fecha) - Date.parse(b.fecha));
  const paradas = [];
  let actual = null;
  const cerrar = () => {
    if (actual && actual.puntos >= 2 && Date.parse(actual.fin) > Date.parse(actual.inicio)) {
      paradas.push({ ...actual, segundos: (Date.parse(actual.fin) - Date.parse(actual.inicio)) / 1000 });
    }
    actual = null;
  };
  for (const p of ordenados) {
    const velocidad = p.velocidad == null || String(p.velocidad).trim() === '' ? null : Number(p.velocidad);
    const t = Date.parse(p.fecha);
    if (velocidad !== 0) { cerrar(); continue; }
    if (actual && t - Date.parse(actual.fin) > 600000) cerrar();
    if (!actual) actual = { inicio: p.fecha, fin: p.fecha, puntos: 1, latitud: p.latitud, longitud: p.longitud, direccion: p.direccion || '', evento: p.evento || '' };
    else { actual.fin = p.fecha; actual.puntos += 1; }
  }
  cerrar();
  return paradas;
}
