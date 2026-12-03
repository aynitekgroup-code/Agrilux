import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventosExceso, resumenVelocidades, UMBRAL_VELOCIDAD_DEFECTO } from '../src/lib/hunterVelocidadesCore.js';

const punto = (hora, velocidad, extra = {}) => ({ fecha: `2026-11-30T${hora}-05:00`, velocidad, latitud: -6.7, longitud: -79.7, ...extra });

test('agrupa puntos consecutivos sobre el umbral en un evento', () => {
  const eventos = eventosExceso([
    punto('00:00:00', 10), punto('00:01:00', 40), punto('00:02:00', 55), punto('00:03:00', 20),
  ], 30);
  assert.equal(eventos.length, 1);
  assert.equal(eventos[0].velocidad_max, 55);
  assert.equal(eventos[0].segundos, 60);
});

test('dos tramos separados por un punto bajo el umbral son dos eventos', () => {
  const eventos = eventosExceso([
    punto('00:00:00', 40), punto('00:01:00', 10), punto('00:02:00', 45),
  ], 30);
  assert.equal(eventos.length, 2);
});

test('resumen calcula máximo, promedio en movimiento y tiempo sobre el umbral', () => {
  const r = resumenVelocidades([
    punto('00:00:00', 0), punto('00:01:00', 20), punto('00:02:00', 80), punto('00:03:00', 90), punto('00:04:00', 0),
  ], 30);
  assert.equal(r.velocidad_max, 90);
  assert.equal(r.velocidad_promedio_movimiento, 190 / 3);
  assert.equal(r.eventos, 1);
  assert.equal(r.segundos_sobre_umbral, 60);
});

test('sin puntos no inventa velocidades', () => {
  const r = resumenVelocidades([], UMBRAL_VELOCIDAD_DEFECTO);
  assert.equal(r.velocidad_max, null);
  assert.equal(r.velocidad_promedio_movimiento, null);
  assert.equal(r.eventos, 0);
});

test('velocidad ausente no se convierte en cero medido', () => {
  const r = resumenVelocidades([punto('00:00:00', null), punto('00:01:00', '')]);
  assert.equal(r.velocidad_max, null);
  assert.equal(r.velocidad_promedio_movimiento, null);
});

test('una velocidad ausente interrumpe el tramo de exceso sin inventar continuidad', () => {
  const eventos = eventosExceso([
    punto('00:00:00', 40), punto('00:01:00', null), punto('00:02:00', 45),
  ], 30);
  assert.equal(eventos.length, 2);
  assert.equal(eventos.reduce((s, e) => s + e.segundos, 0), 0);
});
