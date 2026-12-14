import { test } from 'node:test';
import assert from 'node:assert/strict';
import { geocercasPuntoHunter } from '../src/lib/hunterGeocercasEstimadas.js';
import { generarDetalleGeocercasCsv } from '../agentes/hunter/reportes.mjs';

const geometria = { type: 'Polygon', coordinates: [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]] };

test('el punto conserva todas las geocercas superpuestas y no inventa coordenadas', () => {
  const geocercas = [{ nombre: 'Campo A', geometria }, { nombre: 'Campo B', geometria }];
  assert.deepEqual(geocercasPuntoHunter({ latitud: 1, longitud: 1 }, geocercas), ['Campo A', 'Campo B']);
  assert.deepEqual(geocercasPuntoHunter({ latitud: 3, longitud: 3 }, geocercas), []);
  assert.deepEqual(geocercasPuntoHunter({ latitud: null, longitud: 1 }, geocercas), []);
});

test('el CSV incluye coordenadas y geocerca y neutraliza fórmulas', () => {
  const csv = generarDetalleGeocercasCsv([{ unidad: '=malicioso', latitud: -6.8, longitud: -79.7, geocerca: 'Campo A' }]);
  assert.match(csv, /Latitud/);
  assert.match(csv, /Geocerca \(según posición\)/);
  assert.match(csv, /"Campo A"/);
  assert.match(csv, /"'=malicioso"/);
  assert.match(csv, /"-6.8"/);
});
