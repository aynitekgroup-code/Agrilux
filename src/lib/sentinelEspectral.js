/**
 * Cálculo de índices Sentinel-2 L2A: evalscripts y funciones puras.
 * Lo usa api/sentinel.js (está fuera de api/ para no contar como otra función).
 *
 *   NDVI   = (B08 - B04) / (B08 + B04)
 *   NDRE   = (B08 - B05) / (B08 + B05)
 *   MSAVI2 = (2*B08 + 1 - sqrt((2*B08 + 1)^2 - 8*(B08 - B04))) / 2
 */

/** Días hacia atrás en los que se busca una imagen despejada. */
export const DIAS_BUSQUEDA = 60;
/** Cobertura despejada con la que se acepta la imagen más reciente. */
export const COBERTURA_BUENA = 0.7;
/** Por debajo de esta cobertura no se informa un valor satelital. */
export const COBERTURA_MINIMA = 0.3;

// Clases SCL descartadas: 0 sin dato, 1 defectuoso, 3 sombra de nube,
// 8 y 9 nube, 10 cirro, 11 nieve.
const FUNCIONES = `
function indices(s) {
  var msavi2 = (2 * s.B08 + 1 - Math.sqrt(Math.max(0, Math.pow(2 * s.B08 + 1, 2) - 8 * (s.B08 - s.B04)))) / 2;
  return [(s.B08 - s.B04) / (s.B08 + s.B04), msavi2, (s.B08 - s.B05) / (s.B08 + s.B05)];
}
function valido(s) {
  return s.dataMask === 1 && [0, 1, 3, 8, 9, 10, 11].indexOf(s.SCL) === -1
    && s.B08 + s.B04 > 0 && s.B08 + s.B05 > 0;
}`;

/** Statistical API: índices y máscara por píxel. */
export const EVALSCRIPT_ESTADISTICAS = `//VERSION=3
function setup() {
  return {
    input: ["B04", "B05", "B08", "SCL", "dataMask"],
    output: [
      { id: "indices", bands: 3, sampleType: "FLOAT32" },
      { id: "dataMask", bands: 1 }
    ]
  };
}${FUNCIONES}
function evaluatePixel(s) {
  var ok = valido(s);
  return { indices: ok ? indices(s) : [0, 0, 0], dataMask: [ok ? 1 : 0] };
}`;

/** Process API (PNG de 8 bits): 0 = sin dato; 1..255 = índice de 0 a 1. */
export const EVALSCRIPT_GRILLA = `//VERSION=3
function setup() {
  return {
    input: ["B04", "B05", "B08", "SCL", "dataMask"],
    output: { bands: 3, sampleType: "UINT8" }
  };
}${FUNCIONES}
function evaluatePixel(s) {
  if (!valido(s)) return [0, 0, 0];
  return indices(s).map(function (v) { return 1 + Math.round(Math.max(0, Math.min(1, v)) * 254); });
}`;

/** Valor de 8 bits de EVALSCRIPT_GRILLA a índice, o null si no hay dato. */
export function decodificarByte(b) {
  return b === 0 ? null : (b - 1) / 254;
}

/** Área plana (unidades de la proyección) de un anillo [[x, y], ...]. */
export function areaAnillo(anillo) {
  let s = 0;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    s += anillo[j][0] * anillo[i][1] - anillo[i][0] * anillo[j][1];
  }
  return Math.abs(s / 2);
}

/**
 * La Process API entrega la primera fila al NORTE, así que gy = 0 es el norte.
 * Devuelve el centro de la celda.
 */
export function centroCelda(gx, gy, ancho, alto, caja) {
  return {
    lat: caja.maxLat - ((gy + 0.5) * (caja.maxLat - caja.minLat)) / alto,
    lon: caja.minLon + ((gx + 0.5) * (caja.maxLon - caja.minLon)) / ancho,
  };
}

/** Convierte la respuesta de la Statistical API en fechas con su cobertura despejada. */
export function leerEstadisticas(respuesta, pixelesPoligono) {
  const fechas = [];
  for (const d of respuesta?.data || []) {
    const bandas = d?.outputs?.indices?.bands;
    const st = ['B0', 'B1', 'B2'].map((b) => bandas?.[b]?.stats);
    if (st.some((x) => !x || !Number.isFinite(Number(x.mean)))) continue;
    // noDataCount incluye los píxeles de la caja que quedan fuera del polígono.
    const validos = st[0].sampleCount - st[0].noDataCount;
    if (!(validos > 0)) continue;
    fechas.push({
      fecha: String(d.interval?.from || '').slice(0, 10),
      ndvi: Number(st[0].mean),
      msavi2: Number(st[1].mean),
      ndre: Number(st[2].mean),
      pixeles: validos,
      cobertura: Math.min(1, validos / Math.max(1, pixelesPoligono)),
    });
  }
  return fechas.sort((a, b) => b.fecha.localeCompare(a.fecha));
}

/** La más reciente bien despejada; si no hay, la de mayor cobertura aceptable. */
export function elegirFecha(fechas) {
  const buena = fechas.find((f) => f.cobertura >= COBERTURA_BUENA);
  if (buena) return buena;
  const mejor = [...fechas].sort((a, b) => b.cobertura - a.cobertura)[0];
  return mejor && mejor.cobertura >= COBERTURA_MINIMA ? mejor : null;
}
