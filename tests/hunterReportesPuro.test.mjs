import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatearCeldaReporte,
  numeroHunter,
  ordenarFilasReporte,
  totalesReporte,
} from '../src/features/agrotrack-fleet/lib/hunterReportesPuro.js';

test('numeroHunter acepta número, texto con punto/coma y objeto de Hunter', () => {
  assert.equal(numeroHunter(100.52), 100.52);
  assert.equal(numeroHunter('100.52'), 100.52);
  assert.equal(numeroHunter('1,5'), 1.5);
  assert.equal(numeroHunter({ total_hours: 10.27 }), 10.27);
  assert.equal(numeroHunter({ total_hours: '10.27' }), 10.27);
  assert.equal(numeroHunter({ maxSpeed: 88 }), 88);
});

test('numeroHunter no convierte ausencias en 0', () => {
  assert.equal(numeroHunter(null), null);
  assert.equal(numeroHunter(''), null);
  assert.equal(numeroHunter('sin dato'), null);
  assert.equal(numeroHunter({}), null);
  assert.equal(numeroHunter(Number.NaN), null);
});

test('ordenarFilasReporte ordena texto y números con nulos al final', () => {
  const filas = [
    { unidad: 'B', km: 20 },
    { unidad: 'A', km: null },
    { unidad: 'C', km: 5 },
  ];
  const textoAsc = ordenarFilasReporte(filas, { key: 'unidad', tipo: 'texto' }, 'asc');
  assert.deepEqual(textoAsc.map((f) => f.unidad), ['A', 'B', 'C']);

  const numDesc = ordenarFilasReporte(filas, { key: 'km', tipo: 'km' }, 'desc');
  // El nulo queda al final también al ordenar de mayor a menor.
  assert.deepEqual(numDesc.map((f) => f.km), [20, 5, null]);

  const numAsc = ordenarFilasReporte(filas, { key: 'km', tipo: 'km' }, 'asc');
  assert.deepEqual(numAsc.map((f) => f.km), [5, 20, null]);

  // No modifica el arreglo original.
  assert.deepEqual(filas.map((f) => f.unidad), ['B', 'A', 'C']);
});

test('totalesReporte suma o toma el máximo e ignora los vacíos', () => {
  const columnas = [
    { key: 'km', tipo: 'km', total: 'suma' },
    { key: 'vel', tipo: 'num', total: 'max' },
    { key: 'ralenti', tipo: 'hms', total: 'suma' },
    { key: 'unidad', tipo: 'texto' },
  ];
  const totales = totalesReporte([
    { km: 10, vel: 80, ralenti: 100 },
    { km: 5.5, vel: 120, ralenti: null },
    { km: null, vel: null, ralenti: 50 },
  ], columnas);
  assert.equal(totales.km, 15.5);
  assert.equal(totales.vel, 120);
  assert.equal(totales.ralenti, 150);
  assert.equal('unidad' in totales, false);
});

test('totalesReporte devuelve null si ninguna fila tiene dato', () => {
  const totales = totalesReporte([{ km: null }], [{ key: 'km', tipo: 'km', total: 'suma' }]);
  assert.equal(totales.km, null);
});

test('formatearCeldaReporte usa punto decimal y no inventa valores', () => {
  const hms = (s) => `${s}s`;
  assert.equal(formatearCeldaReporte('km', 100.5), '100.50');
  assert.equal(formatearCeldaReporte('horas', 10.27), '10.27 h');
  assert.equal(formatearCeldaReporte('hms', 90, { formatearHMS: hms }), '90s');
  assert.equal(formatearCeldaReporte('num', 120.456), '120.46');
  assert.equal(formatearCeldaReporte('km', null), '—');
  assert.equal(formatearCeldaReporte('km', ''), '—');
  // Una cadena explicativa se conserva (p. ej. «Duplicado: revisar»).
  assert.equal(formatearCeldaReporte('km', 'Duplicado: revisar'), 'Duplicado: revisar');
});
