/**
 * Capa de datos REALES para el mapa NAX.
 *
 * - Polígonos: tabla agrotrack_geocercas de la empresa activa (GeoJSON [lon,lat]).
 * - Índices: api/sentinel.js (NDVI/MSAVI2/NDRE Sentinel-2 L2A vía Copernicus;
 *   si no hay OAuth/imagen, el API responde con indices_source='estimated').
 *
 * `real` distingue un valor Sentinel-2 real de uno estimado, para marcarlo en la UI.
 */
import { listarGeocercas } from '../../lib/agrotrackGeocercas';
import { partesDe, anilloAbierto, areaHectareas } from '../../lib/geocercasGeometria';
import { getSentinelNDVI } from '../../lib/externalApis';

/** Convierte una geocerca (GeoJSON) en un lote del mapa, o null si no sirve. */
export function geocercaALote(g) {
  const partes = partesDe(g?.geometria);
  if (!partes.length || !partes[0]?.length) return null;
  const anillo = anilloAbierto(partes[0][0]); // [lon, lat]
  if (anillo.length < 3) return null;
  const coords = anillo.map(([lon, lat]) => [lat, lon]); // Leaflet usa [lat, lon]
  const hectareas = Math.round(areaHectareas(g.geometria) * 10) / 10;
  const lat = anillo.reduce((s, p) => s + p[1], 0) / anillo.length;
  const lon = anillo.reduce((s, p) => s + p[0], 0) / anillo.length;
  return {
    id: g.id,
    nombre: g.nombre || 'Lote',
    division: g.division || null,
    variedad: null,
    hectareas,
    coords,        // [lat, lon] para pintar
    anillo,        // [lon, lat] para el API
    centro: { lat, lon },
  };
}

/**
 * Carga los lotes reales de la empresa. Excluye distritos y geometrías sin área.
 * Ordena por superficie (mayor primero) y limita la cantidad para no saturar.
 */
export async function cargarLotesReales(empresaId, { max = 250 } = {}) {
  const geos = await listarGeocercas(empresaId);
  const lotes = (geos || [])
    .filter((g) => g.tipo !== 'distrito')
    .map(geocercaALote)
    .filter((l) => l && l.hectareas > 0 && l.hectareas < 100000)
    .sort((a, b) => b.hectareas - a.hectareas)
    .slice(0, max);
  return lotes;
}

/** Pide el índice real de un lote a api/sentinel. Devuelve datos + bandera real. */
export async function cargarIndiceReal(lote, { dias = 0 } = {}) {
  const data = await getSentinelNDVI(lote.centro.lat, lote.centro.lon, 1, {
    cultivo: 'caña de azúcar',
    dias,
    parcelaId: lote.id,
    coordenadas: lote.anillo,
  });
  return {
    ndvi: data?.ndvi_promedio ?? null,
    msavi2: data?.msavi2_promedio ?? null,
    ndre: data?.ndre_promedio ?? null,
    source: data?.indices_source || 'estimated',
    real: data?.indices_source === 'sentinel-2-l2a',
    nivel: data?.nivel_salud || null,
    recomendacion: data?.recomendacion || null,
    resolucion_m: data?.resolucion_m ?? null,
  };
}

/** Ejecuta fn sobre items con un máximo de `limit` en paralelo. */
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      try {
        out[idx] = await fn(items[idx], idx);
      } catch (e) {
        out[idx] = { error: e?.message || 'error' };
      }
    }
  });
  await Promise.all(workers);
  return out;
}
