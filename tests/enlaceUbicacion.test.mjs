import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enlaceUbicacion } from '../src/lib/enlaceUbicacion.js';

test('el enlace conserva el punto observado', () => {
  const url = new URL(enlaceUbicacion(-6.77, -79.77));
  assert.equal(url.hostname, 'www.google.com');
  assert.equal(url.searchParams.get('query'), '-6.77,-79.77');
});

test('no se crea enlace con coordenadas ausentes o imposibles', () => {
  for (const [lat, lon] of [[null, -79], ['', -79], [0, 0], [91, 1], [1, 181], ['x', 2]]) {
    assert.equal(enlaceUbicacion(lat, lon), null);
  }
});
