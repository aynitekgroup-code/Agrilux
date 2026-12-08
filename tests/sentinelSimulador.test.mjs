import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generarLecturas } from '../scripts/sentinel-simulador.mjs';

const AHORA = Date.parse('2026-12-08T12:00:00-05:00');

test('el simulador genera la serie completa cada intervalo', () => {
  const filas = generarLecturas({ horas: 6, intervaloMin: 15, ahora: AHORA });
  assert.equal(filas.length, 24);
  assert.equal(filas[0].fecha, new Date(AHORA - 24 * 15 * 60000).toISOString());
  assert.equal(filas.at(-1).fecha, new Date(AHORA - 15 * 60000).toISOString());
});

test('todas las lecturas se marcan como simulador y traen los 7 sensores', () => {
  const [fila] = generarLecturas({ horas: 1, intervaloMin: 15, ahora: AHORA });
  assert.equal(fila.origen, 'simulador');
  for (const k of ['temperatura_aire', 'humedad_relativa', 'humedad_suelo',
    'temperatura_suelo', 'temperatura_foliar', 'humedad_foliar', 'bateria_v']) {
    assert.equal(typeof fila[k], 'number', `falta ${k}`);
  }
  assert.equal(typeof fila.foliar_mojado, 'boolean');
  assert.match(fila.secuencia, /^sim-/);
});

test('la serie es determinista: mismo inicio → mismas lecturas', () => {
  const a = generarLecturas({ horas: 3, intervaloMin: 15, ahora: AHORA });
  const b = generarLecturas({ horas: 3, intervaloMin: 15, ahora: AHORA });
  assert.deepEqual(a, b);
});

test('incluye escenarios de riesgo para probar el motor', () => {
  const filas = generarLecturas({ horas: 48, intervaloMin: 15, ahora: AHORA });
  assert.ok(filas.some((f) => f.humedad_foliar >= 90), 'sin escenario de humedad foliar alta');
  assert.ok(filas.some((f) => f.humedad_suelo <= 20), 'sin escenario de suelo seco');
  assert.ok(filas.some((f) => f.bateria_v <= 3.3), 'sin escenario de batería baja');
});
