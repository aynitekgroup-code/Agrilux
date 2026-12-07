import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  estadosResumenHunter,
  resumenHunterSinDuracion,
  segundosDuracionHunter,
} from '../src/lib/hunterResumenDisponible.js';

test('duración total cero no acredita un período observado', () => {
  for (const total of ['0s', '0h 0m 0s', '00:00:00', '0:00']) {
    assert.equal(resumenHunterSinDuracion({ total }), true);
  }
  for (const total of ['23h 59m 59s', '1s', null, '']) {
    assert.equal(resumenHunterSinDuracion({ total }), false);
  }
});

test('convierte duraciones Hunter a segundos sin inventar valores', () => {
  assert.equal(segundosDuracionHunter('23h 59m 59s'), 86399);
  assert.equal(segundosDuracionHunter('10m'), 600);
  assert.equal(segundosDuracionHunter('5s'), 5);
  assert.equal(segundosDuracionHunter('0s'), 0);
  assert.equal(segundosDuracionHunter(null), null);
  assert.equal(segundosDuracionHunter('sin dato'), null);
});

test('Stop / Idle / Drive salen del resumen Hunter y cuadran con el total', () => {
  const estados = estadosResumenHunter({
    total: '23h 59m 59s',
    detenido: '20h 35m 2s',
    ralenti: '6h 57m 43s',
    movimiento: '3h 24m 57s',
    estacionado: '13h 37m 19s',
  });
  assert.deepEqual(estados, {
    stop: 13 * 3600 + 37 * 60 + 19,
    idle: 6 * 3600 + 57 * 60 + 43,
    drive: 3 * 3600 + 24 * 60 + 57,
    total: 86399,
  });
  assert.equal(estados.stop + estados.idle + estados.drive, estados.total);
});

test('si el resumen Hunter no cuadra o falta un campo, no se reparte el tiempo', () => {
  assert.equal(estadosResumenHunter({
    total: '23h 59m 59s',
    detenido: '20h 35m 2s',
    ralenti: '6h 57m 43s',
    movimiento: '1h 0m 0s',
  }), null);
  assert.equal(estadosResumenHunter({
    total: '23h 59m 59s',
    detenido: '20h 35m 2s',
    movimiento: '3h 24m 57s',
  }), null);
  assert.equal(estadosResumenHunter({
    total: '1h',
    detenido: '0s',
    ralenti: '1h',
    movimiento: '0s',
  }), null);
});
