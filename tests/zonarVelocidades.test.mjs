import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  diasDelRango, geocercaDe, contieneGeometria, construirFilasZonar, resolverAreaVelocidad,
  UMBRAL_VELOCIDAD_DEFECTO, LIMITE_DIAS_VELOCIDADES,
} from '../src/lib/zonarVelocidadesCore.js';

test('área distingue faltantes, coincidencias y diferencias entre fuentes', () => {
  assert.equal(resolverAreaVelocidad('', 'APS31'), 'APS31');
  assert.equal(resolverAreaVelocidad('APS31', ''), 'APS31');
  assert.equal(resolverAreaVelocidad('APS31', 'aps31'), 'APS31');
  assert.equal(resolverAreaVelocidad('33.PREP', 'APS33'), '33.PREP (padrón) / APS33 (Zonar)');
  assert.equal(resolverAreaVelocidad('', ''), '');
});

// ---------------------------------------------------------------------------
// diasDelRango: una llamada por día, ventanas disjuntas, tope de 7 días.
// ---------------------------------------------------------------------------

test('un día genera UNA ventana de 00:00:00 a 23:59:59.999 de Perú', () => {
  const dias = diasDelRango('2026-11-30T00:00', '2026-11-30T23:59');
  assert.equal(dias.length, 1);
  assert.equal(dias[0].dia, '2026-11-30');
  assert.equal(dias[0].desde, '2026-11-30T00:00:00-05:00');
  assert.equal(dias[0].hasta, '2026-11-30T23:59:59.999-05:00');
});

test('varios días generan ventanas SIN solaparse (el punto de 23:59:59.999 es de su día)', () => {
  const dias = diasDelRango('2026-11-29T00:00', '2026-12-01T23:59');
  assert.equal(dias.length, 3);
  assert.deepEqual(dias.map((d) => d.dia), ['2026-11-29', '2026-11-30', '2026-12-01']);
  for (let i = 1; i < dias.length; i += 1) {
    assert.ok(dias[i - 1].hasta < dias[i].desde,
      `ventana ${i - 1} (${dias[i - 1].hasta}) debe terminar antes de ${i} (${dias[i].desde})`);
  }
  // El primer día arranca en la hora pedida y el último termina en la pedida.
  assert.equal(dias[0].desde, '2026-11-29T00:00:00-05:00');
  assert.equal(dias[2].hasta, '2026-12-01T23:59:59.999-05:00');
});

test('respeta el tope de días del reporte y rechaza rangos inválidos', () => {
  assert.equal(diasDelRango('2026-11-24T00:00', '2026-12-01T23:59').length, 0, '8 días no permitidos');
  assert.equal(diasDelRango('2026-11-30T23:59', '2026-11-30T00:00').length, 0, 'hasta < desde');
  assert.equal(diasDelRango('', '2026-11-30T23:59').length, 0, 'sin desde');
  assert.equal(diasDelRango('2026-11-30T00:00', '2026-11-30T23:59').length, 1, 'un día cabe');
  assert.equal(LIMITE_DIAS_VELOCIDADES, 7, 'el tope es el mismo que Hunter');
  assert.equal(UMBRAL_VELOCIDAD_DEFECTO, 30);
});

test('un rango parcial recorta el primer y el último día', () => {
  const dias = diasDelRango('2026-11-30T08:15', '2026-12-01T17:45');
  assert.equal(dias.length, 2);
  assert.equal(dias[0].desde, '2026-11-30T08:15:00-05:00');
  assert.equal(dias[0].hasta, '2026-11-30T23:59:59.999-05:00');
  assert.equal(dias[1].desde, '2026-12-01T00:00:00-05:00');
  assert.equal(dias[1].hasta, '2026-12-01T17:45:59.999-05:00');
});

// ---------------------------------------------------------------------------
// Geocercas (mismo criterio que el reporte de Hunter).
// ---------------------------------------------------------------------------

const CUADRA = {
  type: 'Polygon',
  coordinates: [[
    [-79.80, -6.50], [-79.70, -6.50], [-79.70, -6.60], [-79.80, -6.60], [-79.80, -6.50],
  ]],
};

test('geocercaDe devuelve el nombre del polígono que contiene el punto', () => {
  const geocercas = [{ nombre: 'Lote 1', geometria: CUADRA }];
  assert.equal(geocercaDe(-6.55, -79.75, geocercas), 'Lote 1');
  assert.equal(geocercaDe(-6.55, -79.65, geocercas), null, 'fuera del polígono');
  assert.equal(geocercaDe(null, -79.75, geocercas), null, 'sin coordenadas → sin dato');
});

test('geocercaDe ignora geocercas que no son polígonos (círculos, sin geometría)', () => {
  const geocercas = [
    { nombre: 'Redonda', geometria: { type: 'Point', coordinates: [-79.75, -6.55] } },
    { nombre: 'Rota', geometria: null },
  ];
  assert.equal(geocercaDe(-6.55, -79.75, geocercas), null);
});

test('geocercas superpuestas: campo antes que oficina y distrito, sin depender del orden', () => {
  const zonas = [
    { nombre: 'Distrito', tipo: 'distrito', geometria: CUADRA },
    { nombre: 'Oficina', tipo: 'oficina', geometria: CUADRA },
    { nombre: 'Zeta', tipo: 'autorizada', geometria: CUADRA },
    { nombre: 'Alfa', tipo: 'autorizada', geometria: CUADRA },
    { nombre: 'A excluida', tipo: 'autorizada', incluir_reportes: false, geometria: CUADRA },
  ];
  assert.equal(geocercaDe(-6.55, -79.75, zonas), 'Alfa');
  assert.equal(geocercaDe(-6.55, -79.75, [...zonas].reverse()), 'Alfa');
  assert.equal(geocercaDe(-6.55, -79.75, zonas.slice(0, 2)), 'Oficina');
});

test('el agujero de un polígono NO cuenta como dentro', () => {
  const conAgujero = {
    type: 'Polygon',
    coordinates: [CUADRA.coordinates[0], [
      [-79.78, -6.54], [-79.76, -6.54], [-79.76, -6.56], [-79.78, -6.56], [-79.78, -6.54],
    ]],
  };
  assert.equal(contieneGeometria(conAgujero, -6.55, -79.77), false, 'en el agujero');
  assert.equal(contieneGeometria(conAgujero, -6.55, -79.79), true, 'en el anillo');
});

// ---------------------------------------------------------------------------
// construirFilasZonar: misma forma de fila que el reporte de Hunter.
// ---------------------------------------------------------------------------

const GEOCERCAS = [{ nombre: 'Pomalca', geometria: CUADRA }];

const rpcFila = (extra = {}) => ({
  placa: 'BVP-721',
  dia: '2026-11-30',
  velocidad_max: '85',
  velocidad_promedio_movimiento: '41.5',
  eventos: 2,
  segundos_sobre_umbral: '180',
  latitud_max: -6.55,
  longitud_max: -79.75,
  direccion_max: 'Panamericana Norte',
  detalle: [
    {
      inicio: '2026-11-30T07:26:00+00:00', fin: '2026-11-30T07:28:00+00:00',
      velocidad_max: '85', segundos: '120', puntos: 3,
      latitud: -6.55, longitud: -79.75, direccion: 'La-111',
    },
    {
      inicio: '2026-11-30T09:10:00+00:00', fin: '2026-11-30T09:11:00+00:00',
      velocidad_max: '44', segundos: '60', puntos: 2,
      latitud: -6.70, longitud: -79.72, direccion: 'Sipán',
    },
  ],
  ...extra,
});

test('convierte la fila de la RPC a la forma del reporte (números, geocerca, detalle)', () => {
  const [fila] = construirFilasZonar([rpcFila()], {
    unidades: [{ placa: 'BVP-721', unidad: 'BVP-721 (SANIDAD J)' }],
    dias: ['2026-11-30'],
    geocercas: GEOCERCAS,
  });
  assert.equal(fila.unidad, 'BVP-721 (SANIDAD J)');
  assert.equal(fila.dia, '2026-11-30');
  assert.equal(fila.velocidad_max, 85);
  assert.equal(fila.velocidad_promedio_movimiento, 41.5);
  assert.equal(fila.eventos, 2, 'eventos debe ser el CONTEO, no el arreglo');
  assert.equal(typeof fila.eventos, 'number');
  assert.equal(fila.segundos_sobre_umbral, 180);
  assert.equal(fila.geocerca_max, 'Pomalca');
  assert.equal(fila.detalle.length, 2);
  assert.equal(fila.detalle[0].velocidad_max, 85);
  assert.equal(fila.detalle[0].geocerca, 'Pomalca', 'tramo dentro de la geocerca');
  assert.equal(fila.detalle[1].geocerca, null, 'tramo fuera → la UI pinta Sin dato');
  assert.equal(fila.detalle[1].direccion, 'Sipán');
});

test('sin datos no se inventa nada: "Sin dato" y 0 solo donde corresponde', () => {
  const [fila] = construirFilasZonar([rpcFila({
    velocidad_max: null, velocidad_promedio_movimiento: null,
    latitud_max: null, longitud_max: null, detalle: [],
    eventos: 0, segundos_sobre_umbral: 0,
  })], { dias: ['2026-11-30'], geocercas: GEOCERCAS });
  assert.equal(fila.velocidad_max, null, 'la UI pinta "Sin dato", no 0');
  assert.equal(fila.geocerca_max, 'Sin dato');
  assert.equal(fila.eventos, 0);
  assert.equal(fila.detalle.length, 0);
});

test('las unidades sin puntos aparecen con "Sin dato" en cada día del rango', () => {
  const filas = construirFilasZonar([rpcFila()], {
    unidades: [
      { placa: 'BVP-721', unidad: 'BVP-721 (SANIDAD J)' },
      { placa: 'M6E-859', unidad: 'M6E-859' },
    ],
    dias: ['2026-11-29', '2026-11-30'],
    geocercas: GEOCERCAS,
  });
  const sinDato = filas.filter((f) => f.placa === 'M6E-859');
  assert.equal(sinDato.length, 2, 'una fila por día');
  assert.equal(sinDato[0].velocidad_max, null);
  assert.equal(sinDato[0].eventos, 0);
  assert.equal(sinDato[0].geocerca_max, 'Sin dato');
  // BVP solo tiene datos del 30: el 29 también se muestra, como "Sin dato".
  assert.equal(filas.length, 4);
});

test('"Solo excesos" oculta los días sin excesos y no agrega filas "Sin dato"', () => {
  const conCero = construirFilasZonar([rpcFila({ eventos: 0, detalle: [] })], {
    unidades: [{ placa: 'BVP-721', unidad: 'BVP-721' }, { placa: 'M6E-859', unidad: 'M6E-859' }],
    dias: ['2026-11-30'],
    geocercas: GEOCERCAS,
    soloExcesos: true,
  });
  assert.equal(conCero.length, 0, 'sin excesos → sin filas');
  const conExcesos = construirFilasZonar([rpcFila()], {
    unidades: [{ placa: 'BVP-721', unidad: 'BVP-721' }],
    dias: ['2026-11-30'],
    geocercas: GEOCERCAS,
    soloExcesos: true,
  });
  assert.equal(conExcesos.length, 1);
});

test('las filas salen ordenadas por unidad y luego por día', () => {
  const filas = construirFilasZonar([
    rpcFila({ placa: 'BVP-721', dia: '2026-11-30' }),
    rpcFila({ placa: 'BVP-721', dia: '2026-11-29' }),
    rpcFila({ placa: 'AAA-001', dia: '2026-11-30', detalle: [] }),
  ], {
    unidades: [
      { placa: 'BVP-721', unidad: 'BVP-721 (SANIDAD J)' },
      { placa: 'AAA-001', unidad: 'AAA-001' },
    ],
    dias: ['2026-11-29', '2026-11-30'],
    geocercas: GEOCERCAS,
  });
  assert.deepEqual(filas.map((f) => `${f.unidad}|${f.dia}`), [
    'AAA-001|2026-11-29',
    'AAA-001|2026-11-30',
    'BVP-721 (SANIDAD J)|2026-11-29',
    'BVP-721 (SANIDAD J)|2026-11-30',
  ]);
});
