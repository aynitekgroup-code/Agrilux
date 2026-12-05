import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estadoDeEvento, serieEstados, horasEstadoDesdePuntos } from '../src/lib/zonarHorasEstado.js';

const DIA = '2026-12-03';
const p = (hora, evento, extra = {}) => ({ fecha: `${DIA}T${hora}-05:00`, evento, ...extra });

test('el mapeo diagnóstico de eventos devuelve estados y deja geocercas neutrales', () => {
  assert.equal(estadoDeEvento('Conduciendo'), 'drive');
  assert.equal(estadoDeEvento('Inicio de Viaje'), 'drive');
  assert.equal(estadoDeEvento('Inmóvil - Detenido'), 'idle');
  assert.equal(estadoDeEvento('Ignición Encendida'), 'idle');
  assert.equal(estadoDeEvento('Estacionado'), 'stop');
  assert.equal(estadoDeEvento('Ignición Apagada'), 'stop');
  assert.equal(estadoDeEvento('Viaje detenido'), 'stop'); // antes que "detenido"
  assert.equal(estadoDeEvento('Alerta de Inmovilidad'), 'stop');
  assert.equal(estadoDeEvento('Botón de pánico'), 'stop');
  // Anotaciones que NO cambian el estado.
  assert.equal(estadoDeEvento('Entrada a Geocerca'), null);
  assert.equal(estadoDeEvento('Salida de Geocerca'), null);
  assert.equal(estadoDeEvento('Alta velocidad'), null);
  assert.equal(estadoDeEvento(null), null);
});

test('los bordes asumidos Stop hacen que el diagnóstico sume 86399 s', () => {
  const r = horasEstadoDesdePuntos([
    p('06:00:00', 'Estacionado'),
    p('08:00:00', 'Conduciendo'),
    p('10:00:00', 'Estacionado'),
  ], DIA);
  // 00:00–06:00 Stop · 06:00–08:00 Stop · 08:00–10:00 Drive · 10:00–23:59:59 Stop
  assert.equal(r.stop, 21600 + 7200 + 50399);
  assert.equal(r.drive, 7200);
  assert.equal(r.idle, 0);
  assert.equal(r.total, 86399);
  assert.equal(r.puntos, 3);
});

test('los eventos de geocerca no cambian el estado del intervalo', () => {
  const conGeocerca = horasEstadoDesdePuntos([
    p('06:00:00', 'Estacionado'),
    p('07:00:00', 'Entrada a Geocerca'),
    p('08:00:00', 'Conduciendo'),
    p('09:00:00', 'Estacionado'),
  ], DIA);
  const sinGeocerca = horasEstadoDesdePuntos([
    p('06:00:00', 'Estacionado'),
    p('08:00:00', 'Conduciendo'),
    p('09:00:00', 'Estacionado'),
  ], DIA);
  // Quitar la anotación de geocerca no cambia NADA en los tiempos: es el
  // mismo fix GPS (solo cambia el conteo de puntos).
  const tiempos = ({ stop, idle, drive, total }) => ({ stop, idle, drive, total });
  assert.deepEqual(tiempos(conGeocerca), tiempos(sinGeocerca));
  assert.equal(conGeocerca.puntos, 4);
  assert.equal(conGeocerca.drive, 3600); // de 08:00 a 09:00
  assert.equal(conGeocerca.stop, 82799); // 21600 + 3600 + 3600 + 53999
  assert.equal(conGeocerca.total, 86399);
});

test('varios eventos en el mismo instante quedan en un solo instante', () => {
  const r = horasEstadoDesdePuntos([
    p('06:00:00', 'Conduciendo'),
    p('06:00:00', 'Entrada a Geocerca'),
    p('06:00:00', 'Salida de Geocerca'),
    p('08:00:00', 'Estacionado'),
  ], DIA);
  assert.equal(r.puntos, 2);
  assert.equal(r.drive, 7200); // de 06:00 a 08:00
  assert.equal(r.stop, 21600 + 57599); // borde + de 08:00 a 23:59:59
  assert.equal(r.total, 86399);
});

test('el estado del intervalo es el del punto anterior, no el del siguiente', () => {
  const r = horasEstadoDesdePuntos([
    p('06:00:00', 'Estacionado'),
    p('12:00:00', 'Conduciendo'),
    p('14:00:00', 'Estacionado'),
  ], DIA);
  // De 06:00 a 12:00 el punto anterior sigue "Estacionado": Stop, no Drive.
  assert.equal(r.stop, 21600 + 21600 + 35999);
  assert.equal(r.drive, 7200); // recién de 12:00 a 14:00
  assert.equal(r.total, 86399);
});

test('sin dos puntos no se calcula nada (nunca un cero inventado)', () => {
  assert.equal(horasEstadoDesdePuntos([], DIA), null);
  assert.equal(horasEstadoDesdePuntos([p('10:00:00', 'Conduciendo')], DIA), null);
  assert.equal(horasEstadoDesdePuntos(null, DIA), null);
  assert.equal(horasEstadoDesdePuntos([p('10:00:00', 'Conduciendo')], 'no-es-fecha'), null);
});

test('los puntos fuera del día no cambian el resultado', () => {
  const conVecino = horasEstadoDesdePuntos([
    { fecha: '2026-12-02T22:00:00-05:00', evento: 'Conduciendo' },
    p('02:00:00', 'Estacionado'),
    p('04:00:00', 'Conduciendo'),
    p('06:00:00', 'Estacionado'),
  ], DIA);
  const soloDia = horasEstadoDesdePuntos([
    p('02:00:00', 'Estacionado'),
    p('04:00:00', 'Conduciendo'),
    p('06:00:00', 'Estacionado'),
  ], DIA);
  // El punto del día anterior no se mezcla: el borde superior es 00:00–02:00.
  assert.deepEqual(conVecino, soloDia);
  assert.equal(conVecino.stop, 7200 + 7200 + 64799);
  assert.equal(conVecino.drive, 7200);
  assert.equal(conVecino.total, 86399);
});

test('las variantes solo cambian las reglas pedidas y dejan el actual intacto', () => {
  assert.equal(estadoDeEvento('Alerta de Inmovilidad', 'alerta-idle'), 'idle');
  assert.equal(estadoDeEvento('Botón de pánico', 'panico-neutral'), null);
  assert.equal(estadoDeEvento('Inmóvil - Detenido', 'panico-neutral'), 'idle');
  // La variante por defecto sigue siendo la de siempre.
  assert.equal(estadoDeEvento('Alerta de Inmovilidad'), 'stop');
  assert.equal(estadoDeEvento('Botón de pánico'), 'stop');
  const puntos = [
    p('06:00:00', 'Estacionado'),
    p('07:00:00', 'Alerta de Inmovilidad'),
    p('08:00:00', 'Conduciendo'),
  ];
  const actual = horasEstadoDesdePuntos(puntos, DIA);
  const alertaIdle = horasEstadoDesdePuntos(puntos, DIA, 'alerta-idle');
  assert.equal(actual.idle, 0);
  assert.equal(alertaIdle.idle, 3600); // 07:00–08:00 ahora es Idle
  assert.equal(alertaIdle.total, 86399);
  assert.deepEqual(serieEstados(puntos, 'alerta-idle').map((s) => s.e), ['stop', 'idle', 'drive']);
});

test('serieEstados devuelve un instante por segundo con el estado final', () => {
  const serie = serieEstados([
    p('06:00:00', 'Estacionado'),
    p('06:00:00', 'Conduciendo'),
    p('07:00:00', 'Entrada a Geocerca'),
  ]);
  assert.deepEqual(serie.map((s) => s.e), ['drive', 'drive']);
});
