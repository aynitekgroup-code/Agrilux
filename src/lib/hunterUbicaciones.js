/** Fusiona únicamente ubicaciones observadas; jamás interpola una ruta. */
export function unirPosicionesHunter(...fuentes) {
  const mapa = new Map();
  for (const fila of fuentes.flat()) {
    if (!fila) continue;
    const t = Date.parse(fila.fecha || '');
    const lat = Number(fila.latitud);
    const lon = Number(fila.longitud);
    if (!Number.isFinite(t) || fila.latitud == null || fila.longitud == null
      || !Number.isFinite(lat) || !Number.isFinite(lon)
      || Math.abs(lat) > 90 || Math.abs(lon) > 180 || lat === 0 && lon === 0) continue;
    const clave = `${t}|${lat.toFixed(7)}|${lon.toFixed(7)}`;
    const punto = {
      latitud: lat, longitud: lon, fecha: fila.fecha,
      velocidad: fila.velocidad_kmh == null ? null : Number(fila.velocidad_kmh),
      evento: fila.evento || '', direccion: fila.direccion || '', es_alerta: false,
    };
    const anterior = mapa.get(clave);
    if (!anterior) mapa.set(clave, punto);
    else mapa.set(clave, {
      ...anterior,
      velocidad: anterior.velocidad ?? punto.velocidad,
      evento: anterior.evento || punto.evento,
      direccion: anterior.direccion || punto.direccion,
    });
  }
  return [...mapa.values()].sort((a, b) => Date.parse(a.fecha) - Date.parse(b.fecha));
}
