import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paradasObservadas } from '../src/lib/paradasObservadas.js';

const p = (hora, velocidad) => ({ fecha: `2026-12-03T${hora}:00-05:00`, velocidad });

test('parada usa solo intervalos entre posiciones de velocidad cero', () => {
  const filas = paradasObservadas([p('08:00', 0), p('08:02', 0), p('08:03', 10)]);
  assert.equal(filas.length, 1);
  assert.equal(filas[0].segundos, 120);
});

test('sin velocidad y huecos largos no inventan continuidad', () => {
  assert.deepEqual(paradasObservadas([p('08:00', 0), p('08:01', null), p('08:02', 0)]), []);
  assert.deepEqual(paradasObservadas([p('08:00', 0), p('08:11', 0)]), []);
});
