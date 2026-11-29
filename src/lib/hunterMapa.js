export function coordenadasHunter(punto) {
  if (punto?.latitud == null || punto?.longitud == null || punto.latitud === '' || punto.longitud === '') return null;
  const lat = Number(punto.latitud), lon = Number(punto.longitud);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) return null;
  return [lat, lon];
}

// Los huecos de telemetría no se dibujan como una ruta continua comprobada.
export function tramosMapaHunter(puntos, maxSegundos = 300) {
  const ordenados = (puntos || []).filter((p) => coordenadasHunter(p) && Number.isFinite(Date.parse(p.fecha))).slice().sort((a, b) => Date.parse(a.fecha) - Date.parse(b.fecha));
  const tramos = [];
  let actual = [];
  for (const punto of ordenados) {
    const previo = actual.at(-1);
    if (previo && (Date.parse(punto.fecha) - Date.parse(previo.fecha)) / 1000 > maxSegundos) {
      if (actual.length > 1) tramos.push(actual.map(coordenadasHunter));
      actual = [];
    }
    actual.push(punto);
  }
  if (actual.length > 1) tramos.push(actual.map(coordenadasHunter));
  return tramos;
}
