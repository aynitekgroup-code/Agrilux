import test from 'node:test';
import assert from 'node:assert/strict';
import { clasificarReporteDia, resumenReporteDia } from '../src/lib/hunterReporteDia.js';

test('una unidad sin posiciones del día se marca Sin reporte, no 0 h de actividad', () => {
  const r = clasificarReporteDia({ estado: 'listo', puntos: 0 });
  assert.equal(r.codigo, 'sin-reporte');
  assert.equal(r.reporto, false);
  assert.match(r.detalle, /no devolvió posiciones/);
});

test('una unidad con una sola posición reportó pero no alcanza para estimar', () => {
  const r = clasificarReporteDia({ estado: 'listo', puntos: 1 });
  assert.equal(r.codigo, 'insuficiente');
  assert.equal(r.reporto, true);
  assert.equal(r.etiqueta, 'Puntos insuficientes');
});

test('dos o más posiciones cuentan como reporte del día', () => {
  assert.equal(clasificarReporteDia({ estado: 'listo', puntos: 2 }).codigo, 'reporto');
  assert.equal(clasificarReporteDia({ estado: 'listo', puntos: 137 }).reporto, true);
});

test('pendiente y error no concluyen nada sobre el reporte', () => {
  assert.equal(clasificarReporteDia({ estado: 'pendiente' }).codigo, 'consultando');
  assert.equal(clasificarReporteDia({ estado: 'error' }).codigo, 'error');
  assert.equal(clasificarReporteDia({ estado: 'error', puntos: 5 }).reporto, null);
  assert.equal(clasificarReporteDia(null).codigo, 'consultando');
});

test('puntos no numéricos no se interpretan como reporte', () => {
  for (const puntos of [undefined, null, NaN, '']) {
    assert.equal(clasificarReporteDia({ estado: 'listo', puntos }).codigo, 'sin-reporte');
  }
});

test('el resumen separa reportaron, sin reportar y sin concluir', () => {
  const r = resumenReporteDia([
    { estado: 'listo', puntos: 12 },
    { estado: 'listo', puntos: 1 },
    { estado: 'listo', puntos: 0 },
    { estado: 'pendiente' },
    { estado: 'error' },
  ]);
  assert.deepEqual(r, { reporto: 2, sinReporte: 1, pendiente: 2, total: 5 });
});

test('el resumen de lista vacía no inventa unidades', () => {
  assert.deepEqual(resumenReporteDia([]), { reporto: 0, sinReporte: 0, pendiente: 0, total: 0 });
});
