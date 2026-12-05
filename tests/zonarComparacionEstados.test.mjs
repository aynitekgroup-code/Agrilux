import test from 'node:test';
import assert from 'node:assert/strict';
import { coberturaPuntosEstado, compararEstadosZonar } from '../src/lib/zonarComparacionEstados.js';

const dia = '2026-12-03';
const puntos = [
  { fecha: '2026-12-03T08:00:00-05:00', evento: 'Ignición Encendida' },
  { fecha: '2026-12-03T08:01:00-05:00', evento: 'Conduciendo' },
  { fecha: '2026-12-03T13:00:00-05:00', evento: 'Estacionado' },
  { fecha: '2026-12-03T13:01:00-05:00', evento: 'Ignición Apagada' },
];
const oficial = {
  dia, stop_segundos: 60000, idle_segundos: 20000,
  drive_segundos: 6399, total_segundos: 86399,
};

test('no convierte hueco de cinco horas ni bordes asumidos Stop en cobertura observada', () => {
  const c = coberturaPuntosEstado(puntos, dia);
  assert.equal(c.instantes, 4);
  assert.equal(c.tramoCortoSeg, 120);
  assert.equal(c.huecosLargos, 1);
  assert.equal(c.noRespaldadoSeg, 86279);
});

test('compara las tres cifras y conserva errores mayores al 50 %', () => {
  const r = compararEstadosZonar(puntos, dia, oficial);
  assert.equal(r.calculado.total, 86399);
  assert.equal(r.estados.idle.oficial, 20000);
  assert.ok(r.estados.idle.diferenciaPct > 50);
  assert.equal(r.errorRedistribucionSeg,
    (Math.abs(r.estados.stop.diferenciaSeg) + Math.abs(r.estados.idle.diferenciaSeg)
      + Math.abs(r.estados.drive.diferenciaSeg)) / 2);
});

test('sin cierre oficial o dos puntos no inventa comparación ni ceros', () => {
  const sinOficial = compararEstadosZonar(puntos, dia, null);
  assert.equal(sinOficial.errorDelDiaPct, null);
  assert.equal(sinOficial.estados.stop.oficial, null);
  const sinGPS = compararEstadosZonar([], dia, oficial);
  assert.equal(sinGPS.calculado, null);
  assert.equal(sinGPS.estados.stop.calculado, null);
  assert.equal(sinGPS.cobertura.noRespaldadoSeg, 86399);
});

test('cierre de otro día no se compara con el día seleccionado', () => {
  assert.equal(compararEstadosZonar(puntos, dia, { ...oficial, dia: '2026-12-04' }).oficialDisponible, false);
});
