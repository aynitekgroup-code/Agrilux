import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resumenHunterSinDuracion } from '../src/lib/hunterResumenDisponible.js';

test('duración total cero no acredita un período observado', () => {
  for (const total of ['0s', '0h 0m 0s', '00:00:00', '0:00']) {
    assert.equal(resumenHunterSinDuracion({ total }), true);
  }
  for (const total of ['23h 59m 59s', '1s', null, '']) {
    assert.equal(resumenHunterSinDuracion({ total }), false);
  }
});
