import test from 'node:test';
import assert from 'node:assert/strict';
import { describirLatidoHunter, estadoHunter } from '../src/lib/hunterEstado.js';

test('frescura Hunter: reciente se lee hace instantes y no se marca viejo', () => {
  const ahora = new Date();
  const l = describirLatidoHunter(new Date(ahora.getTime() - 30 * 1000).toISOString(), ahora);
  assert.equal(l.texto, 'leído hace instantes');
  assert.equal(l.viejo, false);
});

test('frescura Hunter: pasa de minutos a horas y se marca viejo al superar el umbral', () => {
  const ahora = new Date();
  const min = describirLatidoHunter(new Date(ahora.getTime() - 12 * 60000).toISOString(), ahora);
  assert.equal(min.texto, 'leído hace 12 min');
  assert.equal(min.viejo, false);

  const viejo = describirLatidoHunter(new Date(ahora.getTime() - 95 * 60000).toISOString(), ahora);
  assert.equal(viejo.texto, 'leído hace 1 h 35 min');
  assert.equal(viejo.viejo, true);
});

test('sin sincronización Hunter no promete lectura en vivo', () => {
  for (const valor of [null, undefined, '', 'no-es-fecha']) {
    const l = describirLatidoHunter(valor, new Date());
    assert.equal(l.viejo, true);
    assert.match(l.texto, /aún no ha enviado/);
  }
});

test('la clasificación de estado sigue siendo la de la última posición Hunter', () => {
  const ahora = Date.parse('2026-11-29T12:00:00Z');
  assert.equal(estadoHunter({ fecha: '2026-11-29T11:55:00Z', ignicion: true, velocidad_kmh: 20 }, ahora), 'En movimiento');
  assert.equal(estadoHunter({ fecha: '2026-11-29T11:00:00Z', ignicion: true, velocidad_kmh: 20 }, ahora), 'Sin reporte reciente');
});
