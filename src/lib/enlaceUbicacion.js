/** Enlace a un punto observado; no crea coordenadas para datos ausentes. */
export function enlaceUbicacion(latitud, longitud) {
  if (latitud == null || longitud == null || String(latitud).trim() === '' || String(longitud).trim() === '') return null;
  const lat = Number(latitud);
  const lon = Number(longitud);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lon}`)}`;
}
