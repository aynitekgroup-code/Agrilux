import { test } from 'node:test';
import assert from 'node:assert/strict';
import { visitasDesdeEstimacion, tablaDesdeVisitas } from '../src/lib/hunterVisitas.js';

const tramo = (inicio, fin, segundos, geocerca, geocerca_id, estado, extra = {}) => ({
  inicio, fin, segundos, geocerca, geocerca_id, estado, hipotesis: false, ...extra,
});

test('une tramos contiguos de la misma geocerca en una sola visita', () => {
  const e = { intervalos: [
    tramo('2026-11-29T00:00:00-05:00', '2026-11-29T00:00:30-05:00', 30, 'Campo A', 'a', 'movimiento'),
    tramo('2026-11-29T00:00:30-05:00', '2026-11-29T00:01:00-05:00', 30, 'Campo A', 'a', 'movimiento'),
  ] };
  const v = visitasDesdeEstimacion(e, { placa: '123', unidad: 'CASE' });
  assert.equal(v.length, 1);
  assert.equal(v[0].duracion_segundos, 60);
  assert.equal(v[0].viaje_segundos, 60);
  assert.equal(v[0].puntos, 2);
  assert.equal(v[0].entrada, '2026-11-29T00:00:00-05:00');
  assert.equal(v[0].salida, '2026-11-29T00:01:00-05:00');
});

test('separa visitas al cambiar de geocerca y descuenta hipótesis y tiempo fuera', () => {
  const e = { intervalos: [
    tramo('2026-11-29T00:00:00-05:00', '2026-11-29T00:01:00-05:00', 60, 'Campo A', 'a', 'apagado'),
    tramo('2026-11-29T00:01:00-05:00', '2026-11-29T00:02:00-05:00', 60, 'Campo B', 'b', 'apagado'),
    tramo('2026-11-29T00:02:00-05:00', '2026-11-29T00:03:00-05:00', 60, 'Fuera de geocerca', null, 'movimiento'),
    tramo('2026-11-29T00:03:00-05:00', '2026-11-29T00:04:00-05:00', 60, 'Campo A', 'a', 'apagado', { hipotesis: true }),
  ] };
  const v = visitasDesdeEstimacion(e, { placa: '123' });
  assert.equal(v.length, 2);
  assert.deepEqual(v.map((x) => x.geocerca), ['Campo A', 'Campo B']);
  assert.equal(v[0].apagado_segundos, 60);
  assert.equal(v[1].apagado_segundos, 60);
});

test('mapea estados a las tres columnas de Zonar', () => {
  const e = { intervalos: [
    tramo('2026-11-29T00:00:00-05:00', '2026-11-29T00:01:00-05:00', 60, 'A', 'a', 'apagado'),
    tramo('2026-11-29T00:01:00-05:00', '2026-11-29T00:02:00-05:00', 60, 'A', 'a', 'detenido'),
    tramo('2026-11-29T00:02:00-05:00', '2026-11-29T00:03:00-05:00', 60, 'A', 'a', 'ralenti'),
    tramo('2026-11-29T00:03:00-05:00', '2026-11-29T00:04:00-05:00', 60, 'A', 'a', 'movimiento'),
  ] };
  const [v] = visitasDesdeEstimacion(e, { placa: '123' });
  assert.equal(v.apagado_segundos, 60);
  assert.equal(v.ralenti_segundos, 120);
  assert.equal(v.viaje_segundos, 60);
  assert.equal(v.duracion_segundos, 240);
});

test('la tabla dinámica suma por placa y geocerca', () => {
  const visitas = [
    { placa: '123', geocerca: 'A', entrada: '2026-11-29T00:00:00-05:00', salida: '2026-11-29T01:00:00-05:00', duracion_segundos: 3600, apagado_segundos: 3600, ralenti_segundos: 0, viaje_segundos: 0, puntos: 120 },
    { placa: '123', geocerca: 'A', entrada: '2026-11-29T02:00:00-05:00', salida: '2026-11-29T03:00:00-05:00', duracion_segundos: 3600, apagado_segundos: 3600, ralenti_segundos: 0, viaje_segundos: 0, puntos: 120 },
    { placa: '123', geocerca: 'B', entrada: '2026-11-29T04:00:00-05:00', salida: '2026-11-29T05:00:00-05:00', duracion_segundos: 3600, apagado_segundos: 0, ralenti_segundos: 3600, viaje_segundos: 0, puntos: 120 },
  ];
  const t = tablaDesdeVisitas(visitas);
  assert.equal(t.length, 2);
  const a = t.find((f) => f.geocerca === 'A');
  assert.equal(a.visitas, 2);
  assert.equal(a.duracion_segundos, 7200);
  assert.equal(a.primera_visita, '2026-11-29T00:00:00-05:00');
  assert.equal(a.ultima_visita, '2026-11-29T03:00:00-05:00');
});

test('sin intervalos no inventa visitas ni filas', () => {
  assert.deepEqual(visitasDesdeEstimacion(null, { placa: '123' }), []);
  assert.deepEqual(tablaDesdeVisitas([]), []);
});