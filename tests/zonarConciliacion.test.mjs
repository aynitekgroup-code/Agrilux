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
  // "Conduciendo" está en el mismo instante y con las mismas coordenadas que
  // la fila guardada: es el mismo fix GPS con un evento que falta, se inserta.
  assert.deepEqual(resultado, { recibidas: 4, coincidentes: 1, sinCoincidencia: 2, dudosas: 0, invalidas: 1 });
});

test('la marca ya está representada aunque Agrilux tenga filas repetidas', () => {
  // Mismo instante ya cargado (dos filas idénticas): no se inserta nada y no
  // se reporta como dudoso: el punto del proveedor ya existe.
  assert.deepEqual(conciliarPosiciones([punto], [punto, punto]),
    { recibidas: 1, coincidentes: 1, sinCoincidencia: 0, dudosas: 0, invalidas: 0 });
});

test('marcas en el mismo instante con coordenadas distintas no se insertan solas', () => {
  const r = clasificarPosiciones([punto, { ...punto, latitud: -6.4 }], []);
  assert.equal(r.faltantes.length, 1);
  assert.equal(r.dudosas.length, 1);
});

test('varios eventos de Zonar en el mismo instante con las mismas coordenadas se insertan', () => {
  // Caso real de BPH-767: Zonar emite "Conduciendo + Entrada a Geocerca +
  // Salida de Geocerca" en el mismo segundo. Antes la segunda marca dejaba el
  // instante "dudoso" y los tres eventos se perdían (244 filas/día).
  const r = clasificarPosiciones([
    punto,
    { ...punto, evento: 'Conduciendo' },
    { ...punto, evento: 'Entrada a Geocerca' },
    { ...punto, evento: 'Salida de Geocerca' },
  ], []);
  assert.equal(r.faltantes.length, 4);
  assert.equal(r.dudosas.length, 0);
  assert.equal(r.coincidentes, 0);
});

test('el evento que falta en un fix ya guardado se inserta y el existente no se duplica', () => {
  const r = clasificarPosiciones([
    { ...punto, evento: 'Conduciendo' },
    { ...punto, evento: 'Entrada a Geocerca' },
  ], [{ ...punto, evento: 'Conduciendo' }]);
  assert.equal(r.coincidentes, 1);
  assert.equal(r.faltantes.length, 1); // "Entrada a Geocerca" (mismo fix, source_key distinto)
  assert.equal(r.dudosas.length, 0);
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
