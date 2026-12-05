import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guardarLotesHunter } from '../agentes/hunter/sincra-dia.mjs';
import { unirPosicionesHunter } from '../src/lib/hunterUbicaciones.js';

test('Hunter guarda 1900 puntos en lotes sin exceder el límite de la RPC', async () => {
  const lotes = [];
  const sb = { rpc: async (_nombre, params) => {
    lotes.push(params.p_unidades);
    return { data: params.p_unidades.length, error: null };
  } };
  const filas = Array.from({ length: 1900 }, (_, i) => ({ punto_id: String(i) }));
  assert.equal(await guardarLotesHunter(sb, 'empresa', filas), 1900);
  assert.deepEqual(lotes.map((l) => l.length), [500, 500, 500, 400]);
  assert.deepEqual(lotes.flat(), filas);
  await assert.rejects(() => guardarLotesHunter(sb, 'empresa', filas, 1001), /lote inválido/);
});

test('la ubicación Hunter une observaciones sin interpolar ni convertir velocidad ausente en cero', () => {
  const a = { fecha: '2026-12-03T10:00:00-05:00', latitud: -6.7, longitud: -79.7, velocidad_kmh: null };
  const b = { ...a, fecha: '2026-12-03T10:03:00-05:00', latitud: -6.8 };
  const r = unirPosicionesHunter([b, a], [a, { ...a, latitud: null }]);
  assert.equal(r.length, 2);
  assert.equal(r[0].velocidad, null);
  assert.equal(r[0].fecha, a.fecha);
  assert.equal(r[1].fecha, b.fecha);
});
