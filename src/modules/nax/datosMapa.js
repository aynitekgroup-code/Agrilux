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
import { supabase } from '../../lib/supabase';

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
    fecha: data?.fecha_imagen ?? null,
    cobertura: data?.cobertura_despejada ?? null,
  };
}

/**
 * Simplifica un anillo [lon,lat] con Douglas-Peucker (tolerancia en grados).
 * Reduce vértices para que miles de cuarteles se rendericen con fluidez.
 */
export function simplificarAnillo(puntos, tol = 0.00002) {
  if (puntos.length <= 4) return puntos;
  const sq = (x) => x * x;
  const distSeg = (p, a, b) => {
    let x = a[0], y = a[1];
    let dx = b[0] - x, dy = b[1] - y;
    if (dx !== 0 || dy !== 0) {
      const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
      if (t > 1) { x = b[0]; y = b[1]; } else if (t > 0) { x += dx * t; y += dy * t; }
    }
    return sq(p[0] - x) + sq(p[1] - y);
  };
  const tol2 = tol * tol;
  const dp = (pts, first, last, out) => {
    let maxD = tol2, idx = -1;
    for (let i = first + 1; i < last; i++) {
      const d = distSeg(pts[i], pts[first], pts[last]);
      if (d > maxD) { idx = i; maxD = d; }
    }
    if (idx !== -1) { dp(pts, first, idx, out); out.push(pts[idx]); dp(pts, idx, last, out); }
  };
  const out = [puntos[0]];
  dp(puntos, 0, puntos.length - 1, out);
  out.push(puntos[puntos.length - 1]);
  return out.length >= 3 ? out : puntos;
}

/** Convierte una fila de nax_cuarteles en un lote del mapa. */
export function cuartelALote(c) {
  const partes = partesDe(c?.geometria);
  if (!partes.length || !partes[0]?.length) return null;
  const anillo = anilloAbierto(partes[0][0]); // [lon, lat]
  if (anillo.length < 3) return null;
  const coords = simplificarAnillo(anillo).map(([lon, lat]) => [lat, lon]);
  const lat = anillo.reduce((s, p) => s + p[1], 0) / anillo.length;
  const lon = anillo.reduce((s, p) => s + p[0], 0) / anillo.length;
  const seg = c.n_segmento ?? c.enlace ?? '';
  return {
    id: c.id,
    nombre: c.campo ? `${c.campo} · ${seg}`.trim() : (c.enlace || 'Cuartel'),
    division: c.division || null,
    campo: c.campo || null,
    variedad: c.variedad || null,
    estado: c.estado || null,
    hectareas: c.area_ha != null ? Math.round(c.area_ha * 10) / 10 : 0,
    coords,
    anillo,
    centro: { lat, lon },
  };
}

/** Divisiones de cuarteles de la empresa (sin traer geometrías). */
export async function cargarDivisionesCuarteles(empresaId) {
  if (!empresaId) return [];
  const { data, error } = await supabase.rpc('nax_cuarteles_divisiones', { p_empresa_id: empresaId });
  if (error) return [];
  return (data || []).filter((d) => d.division);
}

/** Carga los cuarteles de una división desde nax_cuarteles. */
export async function cargarCuarteles(empresaId, division) {
  if (!empresaId || !division) return [];
  // Supabase devuelve como máximo 1000 filas por consulta: hay que paginar.
  const PAGINA = 1000;
  const filas = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await supabase
      .from('nax_cuarteles')
      .select('id,enlace,n_segmento,division,anexo,campo,variedad,estado,area_ha,geometria')
      .eq('empresa_id', empresaId)
      .eq('division', division)
      .order('id')
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    filas.push(...(data || []));
    if (!data || data.length < PAGINA) break;
  }
  return filas.map(cuartelALote).filter(Boolean);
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
