/**
 * Datos y lógica DE DEMOSTRACIÓN para el mapa tipo semáforo (estilo NAX).
 *
 * IMPORTANTE: los polígonos y los valores de este archivo son SIMULADOS para
 * mostrar la interfaz. No provienen de Sentinel-2 ni de geocercas reales.
 * La estructura imita lo que luego entregará api/sentinel.js + agrotrack_geocercas,
 * para poder sustituir esta fuente por datos reales sin tocar la UI.
 */

// Centro aproximado de la zona cañera de Pomalca (Lambayeque, Perú).
const CENTRO = { lat: -6.7725, lon: -79.735 };

// Hash determinista de una cadena -> entero 32 bits.
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// PRNG determinista (mulberry32) a partir de una semilla.
function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Valor 0..1 determinista para (lote, herramienta, fecha): cambia con la fecha
// como en NAX, pero es reproducible entre recargas.
export function valorDemo(loteId, herramientaId, fechaIdx) {
  const r = rng(hashStr(`${loteId}|${herramientaId}|${fechaIdx}`));
  // Mezcla: una base por lote + variación por fecha.
  const base = rng(hashStr(`${loteId}|${herramientaId}`))();
  const v = 0.6 * base + 0.4 * r();
  return Math.min(1, Math.max(0, v));
}

// Nubosidad simulada por fecha (0..100).
export function nubosidadDemo(fechaIdx) {
  return Math.round(rng(hashStr(`nube|${fechaIdx}`))() * 100);
}

/**
 * Genera una malla de lotes contiguos con forma algo irregular alrededor del
 * centro, saltando algunas celdas para que parezca un mosaico de campos.
 */
export function generarLotesDemo() {
  const cols = 7;
  const filas = 6;
  const cell = 0.0045; // ~0,5 km por celda
  const lotes = [];
  let n = 0;
  for (let f = 0; f < filas; f++) {
    for (let c = 0; c < cols; c++) {
      const r = rng(hashStr(`celda|${f}|${c}`));
      if (r() < 0.22) continue; // hueco (camino / lote vacío)
      n++;
      const lat0 = CENTRO.lat + (f - filas / 2) * cell;
      const lon0 = CENTRO.lon + (c - cols / 2) * cell;
      // jitter por vértice para que no sean cuadrados perfectos.
      const j = (k) => (rng(hashStr(`${f}|${c}|${k}`))() - 0.5) * cell * 0.35;
      const g = cell * 0.92;
      // polígono [lat, lon] (orden Leaflet)
      const coords = [
        [lat0 + j(1), lon0 + j(2)],
        [lat0 + j(3), lon0 + g + j(4)],
        [lat0 + g + j(5), lon0 + g + j(6)],
        [lat0 + g + j(7), lon0 + j(8)],
      ];
      // hectáreas aproximadas (grados -> metros a esta latitud).
      const mLat = g * 111000;
      const mLon = g * 111000 * Math.cos((CENTRO.lat * Math.PI) / 180);
      const hectareas = Math.round(((mLat * mLon) / 10000) * 10) / 10;
      const variedades = ['CG02163', 'H57-5174', 'PCG12-745', 'LRA06-787', 'RB86-7515'];
      lotes.push({
        id: `lote-${f}-${c}`,
        nombre: `Campo ${String.fromCharCode(65 + f)}${c + 1}`,
        division: `División ${1 + (f % 4)}`,
        variedad: variedades[n % variedades.length],
        hectareas,
        coords,
      });
    }
  }
  return lotes;
}

/** Fechas de revisita (demo): 10 fechas cada 5 días hacia atrás. */
export function fechasDemo() {
  const out = [];
  const hoy = new Date('2026-12-20T00:00:00');
  for (let i = 9; i >= 0; i--) {
    const d = new Date(hoy.getTime() - i * 5 * 86400000);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}
