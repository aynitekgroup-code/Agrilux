import test from 'node:test';
import assert from 'node:assert/strict';
import {
  diasLimaDelRango,
  limitesDelDia,
  fusionarEventosGeocerca,
  pivotarLotesDesdeVisitas,
  mapearVisitasAPermanencias,
} from '../src/features/agrotrack-geofences/lib/agrotrackReportesGeocercaHunterPuro.js';

test('diasLimaDelRango devuelve los días de Perú, sin duplicar bordes', () => {
  assert.deepEqual(
    diasLimaDelRango('2026-12-05T00:00:00-05:00', '2026-12-05T23:59:59-05:00'),
    ['2026-12-05'],
  );
  assert.deepEqual(
    diasLimaDelRango('2026-12-05T22:00:00-05:00', '2026-12-07T02:00:00-05:00'),
    ['2026-12-05', '2026-12-06', '2026-12-07'],
  );
  // 02:00 UTC del 06/12 sigue siendo 05/12 en Perú.
  assert.deepEqual(
    diasLimaDelRango('2026-12-06T02:00:00Z', '2026-12-06T03:00:00Z'),
    ['2026-12-05'],
  );
  assert.deepEqual(diasLimaDelRango('2026-12-07', '2026-12-05'), []);
  assert.deepEqual(diasLimaDelRango(null, null), []);
});

test('limitesDelDia recorta el primer y último día al rango pedido', () => {
  const completo = limitesDelDia('2026-12-05', null, null, false, false, Date.parse('2026-12-10T00:00:00Z'));
  assert.equal(completo.desde, '2026-12-05T00:00:00-05:00');
  assert.equal(completo.hasta, '2026-12-05T23:59:59-05:00');

  const parcial = limitesDelDia(
    '2026-12-05',
    '2026-12-05T08:00:00-05:00',
    '2026-12-05T18:00:00-05:00',
    true,
    true,
    Date.parse('2026-12-10T00:00:00Z'),
  );
  assert.equal(parcial.desde, '2026-12-05T08:00:00-05:00');
  assert.equal(parcial.hasta, '2026-12-05T18:00:00-05:00');
});

test('limitesDelDia nunca pide el futuro: corta en el instante actual', () => {
  const ahora = Date.parse('2026-12-06T12:34:56-05:00');
  const corte = limitesDelDia('2026-12-06', null, null, false, false, ahora);
  assert.equal(Date.parse(corte.hasta), ahora);
  assert.equal(Date.parse(corte.desde), Date.parse('2026-12-06T00:00:00-05:00'));
});

test('fusionarEventosGeocerca suma días y no duplica unidades', () => {
  const filas = fusionarEventosGeocerca([
    [
      { grupo: 'Lote I', grupo_tipo: 'geocerca', entradas: 2, salidas: 1, equipos: ['EQ1', 'EQ2'], ultima_entrada: '2026-12-05T10:00:00Z' },
      { grupo: 'Oficina', grupo_tipo: 'geocerca', entradas: 1, salidas: 0, equipos: ['EQ4'], ultima_entrada: '2026-12-04T08:00:00Z' },
    ],
    [
      { grupo: 'Lote I', grupo_tipo: 'geocerca', entradas: 1, salidas: 1, equipos: ['EQ2', 'EQ3'], ultima_entrada: '2026-12-06T09:00:00Z' },
    ],
  ]);

  assert.deepEqual(filas.map((f) => f.grupo), ['Lote I', 'Oficina']);
  const lote = filas[0];
  assert.equal(lote.entradas, 3);
  assert.equal(lote.salidas, 2);
  assert.equal(lote.unidades, 3); // EQ1, EQ2 y EQ3: EQ2 no se cuenta dos veces
  assert.equal(lote.ultima_entrada, '2026-12-06T09:00:00Z');
  assert.equal(lote._equipos, undefined); // el Set técnico no se filtra a la vista
  assert.equal(filas[1].unidades, 1);
});

test('fusionarEventosGeocerca no inventa unidades sin la columna equipos', () => {
  const filas = fusionarEventosGeocerca([[{ grupo: 'Lote I', entradas: 1, salidas: 1 }]]);
  assert.equal(filas[0].unidades, 0);
});

const visitaBase = {
  dia: '2026-12-05',
  placa: 'EQ1',
  unidad: 'EQ1/TRACTO',
  geocerca: 'Lote I',
  division: 'Pomalca 1',
  entrada: '2026-12-05T10:00:00-05:00',
  salida: '2026-12-05T12:00:00-05:00',
  duracion_segundos: 7200,
  apagado_segundos: 3600,
  ralenti_segundos: 1800,
  viaje_segundos: 1800,
  sin_reporte_segundos: 0,
  continua_dia_anterior: false,
  de_paso: false,
};

test('pivotarLotesDesdeVisitas agrupa por geocerca y suma unidades distintas', () => {
  const filas = pivotarLotesDesdeVisitas([
    visitaBase,
    {
      ...visitaBase,
      placa: 'EQ2',
      unidad: 'EQ2',
      entrada: '2026-12-05T13:00:00-05:00',
      salida: '2026-12-05T14:00:00-05:00',
      duracion_segundos: 3600,
      apagado_segundos: 0,
      ralenti_segundos: 0,
      viaje_segundos: 3600,
    },
    { ...visitaBase, placa: 'EQ3', geocerca: 'Oficina', de_paso: true },
  ], {
    desde: '2026-12-05T00:00:00-05:00',
    hasta: '2026-12-05T23:59:59-05:00',
    ahora: Date.parse('2026-12-06T00:00:00Z'),
  });

  assert.equal(filas.length, 1); // la visita de paso no crea fila
  const lote = filas[0];
  assert.equal(lote.lote, 'Lote I');
  assert.equal(lote.division, 'Pomalca 1');
  assert.equal(lote.unidades, 2);
  assert.equal(lote.visitas, 2);
  assert.equal(lote.permanencia_segundos, 10800);
  assert.equal(lote.apagado_segundos, 3600);
  assert.equal(lote.ralenti_segundos, 1800);
  assert.equal(lote.viaje_segundos, 5400);
  assert.equal(lote.sin_reporte_segundos, 0);
  assert.equal(lote.km_recorridos, null); // no se inventa kilometraje
  assert.equal(lote.puntos, null);
  assert.equal(lote.vel_max_kmh, null);
  assert.equal(lote.primera_visita, '2026-12-05T15:00:00.000Z');
  assert.equal(lote.ultima_visita, '2026-12-05T19:00:00.000Z');
});

test('pivotarLotesDesdeVisitas recorta al rango y prorratea los estados', () => {
  const filas = pivotarLotesDesdeVisitas([visitaBase], {
    desde: '2026-12-05T10:30:00-05:00',
    hasta: '2026-12-05T12:00:00-05:00',
    ahora: Date.parse('2026-12-06T00:00:00Z'),
  });
  const lote = filas[0];
  assert.equal(lote.permanencia_segundos, 5400); // 10:30 -> 12:00
  assert.equal(lote.apagado_segundos, 2700); // 75 % de 3600
  assert.equal(lote.ralenti_segundos, 1350);
  assert.equal(lote.viaje_segundos, 1350);
});

test('pivotarLotesDesdeVisitas no cuenta como visita nueva la que viene de ayer', () => {
  const continua = {
    ...visitaBase,
    entrada: '2026-12-05T00:30:00-05:00',
    salida: '2026-12-05T01:30:00-05:00',
    continua_dia_anterior: true,
  };
  const filas = pivotarLotesDesdeVisitas([continua], {
    desde: '2026-12-05T00:00:00-05:00',
    hasta: '2026-12-05T23:59:59-05:00',
    ahora: Date.parse('2026-12-06T00:00:00Z'),
  });
  assert.equal(filas[0].visitas, 0); // sigue siendo la misma visita de ayer
  assert.equal(filas[0].permanencia_segundos, 3600);
});

test('pivotarLotesDesdeVisitas filtra por placa y respeta el tope', () => {
  const visitas = ['EQ1', 'EQ2', 'EQ3'].map((placa, i) => ({
    ...visitaBase,
    placa,
    geocerca: `Lote ${i}`,
    entrada: `2026-12-05T1${i}:00:00-05:00`,
    salida: `2026-12-05T1${i}:30:00-05:00`,
    duracion_segundos: 1800,
  }));
  const porPlaca = pivotarLotesDesdeVisitas(visitas, {
    desde: '2026-12-05T00:00:00-05:00',
    hasta: '2026-12-05T23:59:59-05:00',
    placas: ['eq1'],
    ahora: Date.parse('2026-12-06T00:00:00Z'),
  });
  assert.deepEqual(porPlaca.map((f) => f.lote), ['Lote 0']);

  const limitadas = pivotarLotesDesdeVisitas(visitas, {
    desde: '2026-12-05T00:00:00-05:00',
    hasta: '2026-12-05T23:59:59-05:00',
    limite: 2,
    ahora: Date.parse('2026-12-06T00:00:00Z'),
  });
  assert.equal(limitadas.length, 2);
});

test('mapearVisitasAPermanencias arma las columnas del Excel de Zonar', () => {
  const filas = mapearVisitasAPermanencias([
    visitaBase,
    { ...visitaBase, placa: 'EQ2', geocerca: 'Oficina', de_paso: true },
  ]);
  assert.equal(filas.length, 1);
  assert.deepEqual(filas[0], {
    fecha_entrada: '2026-12-05',
    hora_entrada: '10:00',
    grupo: 'Lote I',
    area_cod: 'TRACTO',
    placa: 'EQ1',
    nombre: 'EQ1/TRACTO',
    division: 'Pomalca 1',
    duracion_horas_decimal: 2,
  });
});
