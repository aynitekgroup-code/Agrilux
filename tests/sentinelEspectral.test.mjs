import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EVALSCRIPT_ESTADISTICAS, EVALSCRIPT_GRILLA, decodificarByte, areaAnillo,
  centroCelda, leerEstadisticas, elegirFecha,
} from '../src/lib/sentinelEspectral.js';

const cargar = (src) => new Function(`${src}; return { setup, evaluatePixel };`)();
const px = (extra = {}) => ({ B04: 0.05, B05: 0.1, B08: 0.45, SCL: 4, dataMask: 1, ...extra });

test('las entradas son nombres de banda, sin mezclar objetos y textos', () => {
  for (const src of [EVALSCRIPT_ESTADISTICAS, EVALSCRIPT_GRILLA]) {
    assert.ok(cargar(src).setup().input.every((b) => typeof b === 'string'));
  }
});

test('calcula NDVI, MSAVI2 y NDRE con sus fórmulas', () => {
  const { indices, dataMask } = cargar(EVALSCRIPT_ESTADISTICAS).evaluatePixel(px());
  assert.deepEqual(dataMask, [1]);
  assert.ok(Math.abs(indices[0] - 0.8) < 1e-9);
  assert.ok(Math.abs(indices[1] - (1.9 - Math.sqrt(1.9 ** 2 - 3.2)) / 2) < 1e-9);
  assert.ok(Math.abs(indices[2] - 0.35 / 0.55) < 1e-9);
});

test('descarta nubes, sombras, cirros y píxeles fuera del polígono', () => {
  const e = cargar(EVALSCRIPT_ESTADISTICAS);
  const g = cargar(EVALSCRIPT_GRILLA);
  for (const malo of [{ SCL: 3 }, { SCL: 8 }, { SCL: 9 }, { SCL: 10 }, { dataMask: 0 }]) {
    assert.deepEqual(e.evaluatePixel(px(malo)).dataMask, [0]);
    assert.deepEqual(g.evaluatePixel(px(malo)), [0, 0, 0]);
  }
  assert.deepEqual(e.evaluatePixel(px({ SCL: 5 })).dataMask, [1]); // suelo desnudo sí cuenta
});

test('la grilla distingue un índice 0 de la ausencia de dato', () => {
  assert.equal(decodificarByte(0), null);
  assert.equal(decodificarByte(1), 0);
  assert.equal(decodificarByte(255), 1);
  assert.ok(Math.abs(decodificarByte(cargar(EVALSCRIPT_GRILLA).evaluatePixel(px())[0]) - 0.8) < 0.003);
});

test('la primera fila de la imagen es el norte', () => {
  const caja = { minLat: -7, maxLat: -6, minLon: -80, maxLon: -79 };
  assert.ok(centroCelda(0, 0, 10, 10, caja).lat > centroCelda(0, 9, 10, 10, caja).lat);
  assert.ok(Math.abs(centroCelda(0, 0, 10, 10, caja).lat - -6.05) < 1e-9);
  assert.ok(Math.abs(centroCelda(0, 0, 10, 10, caja).lon - -79.95) < 1e-9);
});

test('el área del anillo no depende del sentido', () => {
  const c = [[0, 0], [100, 0], [100, 50], [0, 50]];
  assert.equal(areaAnillo(c), 5000);
  assert.equal(areaAnillo([...c].reverse()), 5000);
});

const dia = (fecha, mean, sampleCount, noDataCount) => ({
  interval: { from: `${fecha}T00:00:00Z` },
  outputs: { indices: { bands: Object.fromEntries(['B0', 'B1', 'B2'].map((b) => [b, { stats: { mean, sampleCount, noDataCount } }])) } },
});

test('elige la imagen más reciente que esté despejada', () => {
  // Polígono de 100 píxeles dentro de una caja de 200.
  const f = leerEstadisticas({ data: [
    dia('2026-12-01', 0.7, 200, 100), dia('2026-12-11', 0.6, 200, 120),
    dia('2026-12-21', 0.1, 200, 190), dia('2026-12-26', 'NaN', 200, 200),
  ] }, 100);
  assert.equal(f.length, 3);
  assert.equal(elegirFecha(f).fecha, '2026-12-11');
  assert.equal(elegirFecha(f).cobertura, 0.8);
});

test('sin una imagen suficientemente despejada no inventa un valor', () => {
  assert.equal(elegirFecha(leerEstadisticas({ data: [dia('2026-12-21', 0.1, 200, 190)] }, 100)), null);
  assert.equal(elegirFecha(leerEstadisticas({}, 100)), null);
});
