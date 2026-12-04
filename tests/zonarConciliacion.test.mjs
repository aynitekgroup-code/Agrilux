import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conciliarPosiciones } from '../agentes/zonar/src/conciliacion.js';
import { auditarHistorial } from '../agentes/zonar/src/auditoria.js';
import { evaluarLatidos } from '../agentes/zonar/src/supervision.js';
import { diagnosticarHuecos } from '../agentes/zonar/src/huecos.js';
import { clasificarPosiciones } from '../agentes/zonar/src/conciliacion.js';

const punto = { placa: 'ABC-123', fecha: '2026-12-03T10:00:00-05:00', evento: 'Estacionado', latitud: -6.5, longitud: -79.5 };
test('conciliación no confunde coincidencias, diferencias y ausencia', () => {
  const resultado = conciliarPosiciones([
    punto, { ...punto, evento: 'Conduciendo' },
    { ...punto, fecha: '2026-12-03T11:00:00-05:00' }, { ...punto, latitud: null },
  ], [{ ...punto, latitud: -6.500001 }]);
  assert.deepEqual(resultado, { recibidas: 4, coincidentes: 1, sinCoincidencia: 1, dudosas: 1, invalidas: 1 });
});

test('dos posibles coincidencias permanecen dudosas', () => {
  assert.equal(conciliarPosiciones([punto], [punto, punto]).dudosas, 1);
});

test('marcas diferentes en el mismo instante no se insertan automáticamente', () => {
  const r = clasificarPosiciones([punto, { ...punto, latitud: -6.4 }], []);
  assert.equal(r.faltantes.length, 0);
  assert.equal(r.dudosas.length, 2);
});

test('hueco con velocidad alta se diagnostica sin atribuir geocerca ni tiempo', () => {
  assert.deepEqual(diagnosticarHuecos([
    { fecha: '2026-12-03T10:00:00Z', velocidad: 50 },
    { fecha: '2026-12-03T10:15:00Z', velocidad: 0 },
  ]), { huecos: 1, segundosEntreExtremos: 900, conVelocidadAltaEnAlgunExtremo: 1 });
});

test('auditoría rechaza fecha imposible antes de consultar', async () => {
  await assert.rejects(() => auditarHistorial({ dia: '2026-02-30', placa: 'ABC', unitId: '1' }), /inválido/);
});

test('supervisión informa latido sin confundirlo con señal GPS', () => {
  const estado = evaluarLatidos([{ modo: 'envivo', ultima_lectura: '2026-12-03T12:00:00Z', ok: true, unidades: 44 }], Date.parse('2026-12-03T12:02:00Z'));
  assert.equal(estado[0].segundosDesdeLectura, 120);
  assert.equal(estado[0].unidades, 44);
  assert.equal(estado[0].ejecucionOk, true);
});
