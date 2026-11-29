import test from 'node:test';
import assert from 'node:assert/strict';
import { coordenadasHunter, tramosMapaHunter } from '../src/lib/hunterMapa.js';

test('descarta coordenadas ausentes o inválidas sin convertirlas en cero', () => {
  assert.equal(coordenadasHunter({ latitud: null, longitud: 2 }), null);
  assert.equal(coordenadasHunter({ latitud: 0, longitud: 0 }), null);
  assert.deepEqual(coordenadasHunter({ latitud: '-6.7', longitud: '-79.8' }), [-6.7, -79.8]);
});

test('ordena puntos y no une huecos mayores a cinco minutos', () => {
  const p = (min) => ({ fecha: `2026-11-25T00:${String(min).padStart(2, '0')}:00Z`, latitud: -6.7, longitud: -79.8 });
  const tramos = tramosMapaHunter([p(20), p(1), p(0), p(21)]);
  assert.equal(tramos.length, 2);
  assert.deepEqual(tramos.map((t) => t.length), [2, 2]);
});
