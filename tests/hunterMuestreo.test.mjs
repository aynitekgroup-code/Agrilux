import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepararMuestreoHunter } from '../agentes/hunter/muestreo.mjs';

const AHORA = Date.parse('2026-11-30T05:58:00Z');

const unidad = (extra = {}) => ({
  fuente: 'hunter360', equipo_id: '4764424306', unidad: 'B2G-821',
  fecha: '2026-11-30T00:56:13-05:00', latitud: -6.809792, longitud: -79.636939,
  velocidad_kmh: 0, ignicion: false, direccion: 'Avenida Tacna 34', grupo_id: 'Katallpa',
  ...extra,
});

test('muestreo Hunter convierte la foto en posiciones con punto propio', () => {
  const r = prepararMuestreoHunter([unidad(), unidad({ equipo_id: '4764433266', fecha: '2026-11-30T00:56:13-05:00' })], { ahora: AHORA });
  assert.equal(r.total, 2);
  assert.equal(r.sinFecha, 0);
  assert.equal(r.posiciones.length, 2);
  assert.equal(r.posiciones[0].punto_id, '2026-11-30T00:56:13-05:00');
  // La marca de origen no se envía a la base: el punto pertenece a Hunter.
  assert.equal('fuente' in r.posiciones[0], false);
  assert.equal(r.posiciones[0].equipo_id, '4764424306');
});

test('muestreo Hunter descarta unidades sin fecha y no las cuenta como posición', () => {
  const r = prepararMuestreoHunter([unidad(), unidad({ equipo_id: '1', fecha: null })], { ahora: AHORA });
  assert.equal(r.posiciones.length, 1);
  assert.equal(r.sinFecha, 1);
});

test('muestreo Hunter no guarda fechas claramente futuras pero tolera desfase de reloj', () => {
  const r = prepararMuestreoHunter([
    unidad({ equipo_id: '1', fecha: '2026-11-30T01:00:00-05:00' }), // +2 min
    unidad({ equipo_id: '2', fecha: '2026-11-30T04:00:00-05:00' }), // +3 h
  ], { ahora: AHORA });
  assert.deepEqual(r.posiciones.map((p) => p.equipo_id), ['1']);
  assert.equal(r.sinFecha, 1);
});

test('muestreo Hunter no duplica el mismo instante de un equipo', () => {
  const r = prepararMuestreoHunter([unidad(), unidad()], { ahora: AHORA });
  assert.equal(r.posiciones.length, 1);
  assert.equal(r.total, 2);
});

test('muestreo Hunter conserva posiciones sin coordenadas válidas (el hueco es real)', () => {
  const r = prepararMuestreoHunter([unidad({ latitud: null, longitud: null })], { ahora: AHORA });
  assert.equal(r.posiciones.length, 1);
  assert.equal(r.posiciones[0].latitud, null);
});

test('muestreo Hunter rechaza una respuesta que no sea lista', () => {
  assert.throws(() => prepararMuestreoHunter(null), /lista de unidades/);
  assert.throws(() => prepararMuestreoHunter({ 123: {} }), /lista de unidades/);
});