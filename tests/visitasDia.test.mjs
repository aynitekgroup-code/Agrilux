import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partesLima, duracionTexto, horasDecimal, codigoArea, armarMatriz, clasificadorVisitas, segmentosPaso } from '../src/lib/agrotrackVisitasDia.js';

test('partesLima convierte a hora de Perú', () => {
  assert.deepEqual(partesLima('2026-11-11T04:57:19Z'), { fecha: '2026-11-10', hora: '23:57:19' });
  assert.deepEqual(partesLima('2026-11-11T00:09:31-05:00'), { fecha: '2026-11-11', hora: '00:09:31' });
  assert.deepEqual(partesLima(null), { fecha: '', hora: '' });
});

test('duración con el formato de Zonar', () => {
  assert.equal(duracionTexto(170), '00h:02m:50s');
  assert.equal(duracionTexto(10661), '02h:57m:41s');
  assert.equal(horasDecimal(4663), 1.3);
});

test('código de área desde la unidad de Zonar', () => {
  assert.equal(codigoArea('T8F-909/APLI.DRON', 'T8F-909'), 'APLI.DRON');
  assert.equal(codigoArea('BVO-945', 'BVO-945'), '');
});

test('matriz placa x geocerca con totales', () => {
  const tabla = [
    { placa: 'A', geocerca: 'Fabrica', duracion_segundos: 3600, apagado_segundos: 1800 },
    { placa: 'A', geocerca: 'Division Pamp', duracion_segundos: 1800, apagado_segundos: 0 },
    { placa: 'B', geocerca: 'Fabrica', duracion_segundos: 900, apagado_segundos: 900 },
  ];
  const m = armarMatriz(tabla, { A: { grupo: 'Seguridad' }, B: { area: 'SEG.IM.' } });
  assert.deepEqual(m.geocercas, ['Division Pamp', 'Fabrica']);
  assert.equal(m.totales.Fabrica, 4500);
  assert.equal(m.totalGeneral, 6300);
  assert.equal(m.filas.find((f) => f.placa === 'A').total, 5400);
  const ap = armarMatriz(tabla, {}, 'apagado_segundos');
  assert.equal(ap.totalGeneral, 2700);
});

test('columnas por división: agrupa los campos como Zonar', () => {
  const tabla = [
    { placa: 'A', geocerca: 'San Carlos A', duracion_segundos: 3600 },
    { placa: 'A', geocerca: 'Boris B', duracion_segundos: 1800 },
    { placa: 'B', geocerca: 'Fabrica', duracion_segundos: 600 },
    { placa: 'B', geocerca: 'Distrito Pomalca', duracion_segundos: 900 },
  ];
  const m = armarMatriz(tabla, {}, 'duracion_segundos', {
    columnasMode: 'division',
    divisionPorGeocerca: {
      'San Carlos A': 'Pomalca 1',
      'Boris B': 'pom1', // alias homologado
      Fabrica: 'Pomalca 2',
      'Distrito Pomalca': '', // sin división: usa su propio nombre
    },
  });

  assert.deepEqual(m.geocercas, ['Distrito Pomalca', 'Division Pom1', 'Division Pom2']);
  assert.equal(m.filas.find((f) => f.placa === 'A').valores['Division Pom1'], 5400);
  assert.equal(m.filas.find((f) => f.placa === 'B').valores['Division Pom2'], 600);
  assert.equal(m.totales['Division Pom1'], 5400);
  assert.equal(m.totales['Division Pom2'], 600);
  assert.equal(m.totales['Distrito Pomalca'], 900);
  assert.equal(m.totalGeneral, 6900);
});

test('sin división conocida la columna usa la geocerca de campo', () => {
  const m = armarMatriz(
    [{ placa: 'A', geocerca: 'Servicentro', duracion_segundos: 120 }],
    {},
    'duracion_segundos',
    { columnasMode: 'division', divisionPorGeocerca: {} },
  );
  assert.deepEqual(m.geocercas, ['Servicentro']);
  assert.equal(m.totales.Servicentro, 120);
});

test('por geocerca de campo no agrupa divisiones (compatibilidad)', () => {
  const tabla = [
    { placa: 'A', geocerca: 'San Carlos A', duracion_segundos: 60 },
    { placa: 'A', geocerca: 'Boris B', duracion_segundos: 60 },
  ];
  const m = armarMatriz(tabla, {}, 'duracion_segundos', {
    columnasMode: 'geocerca',
    divisionPorGeocerca: { 'San Carlos A': 'Pomalca 1', 'Boris B': 'Pomalca 1' },
  });
  assert.deepEqual(m.geocercas, ['Boris B', 'San Carlos A']);
  assert.equal(m.totales['Division Pom1'], undefined);
});

test('clasificador: la posición cae en la visita de su placa y hora', () => {
  const clase = clasificadorVisitas([
    { placa: 'A', entrada: '2026-11-12T14:00:00Z', salida: '2026-11-12T14:10:00Z', de_paso: true },
    { placa: 'A', entrada: '2026-11-12T15:00:00Z', salida: '2026-11-12T16:00:00Z', de_paso: false },
    { placa: 'B', entrada: '2026-11-12T14:00:00Z', salida: null, de_paso: true },
  ]);
  assert.equal(clase('A', '2026-11-12T14:05:00Z'), 'paso');
  assert.equal(clase('A', '2026-11-12T15:30:00Z'), 'trabajo');
  assert.equal(clase('A', '2026-11-12T17:00:00Z'), null);
  assert.equal(clase('B', '2026-11-12T14:00:00Z'), 'paso', 'visita abierta: entrada = salida');
  assert.equal(clase('C', '2026-11-12T14:05:00Z'), null, 'placa sin visitas');
  assert.equal(clase('A', null), null, 'fecha inexistente: no inventa clase');
});

test('segmentosPaso: agrupa por clase y corta en huecos largos', () => {
  const puntos = [
    { placa: 'A', fecha: '2026-11-12T14:00:00Z', latitud: -6.8, longitud: -79.6 },
    { placa: 'A', fecha: '2026-11-12T14:02:00Z', latitud: -6.81, longitud: -79.61 },
    // hueco de 30 min: la visita termina, la siguiente es trabajo
    { placa: 'A', fecha: '2026-11-12T14:32:00Z', latitud: -6.82, longitud: -79.62 },
    { placa: 'A', fecha: '2026-11-12T14:34:00Z', latitud: -6.83, longitud: -79.63 },
    // sin visita: no se dibuja
    { placa: 'A', fecha: '2026-11-12T18:00:00Z', latitud: -6.9, longitud: -79.7 },
  ];
  const clase = (placa, fecha) => {
    const t = Date.parse(fecha);
    if (t < Date.parse('2026-11-12T14:10:00Z')) return 'paso';
    if (t < Date.parse('2026-11-12T15:00:00Z')) return 'trabajo';
    return null;
  };
  const seg = segmentosPaso(puntos, clase);
  assert.equal(seg.length, 2);
  assert.deepEqual(seg.map((s) => s.clase), ['paso', 'trabajo']);
  assert.equal(seg[0].puntos.length, 2);
  assert.deepEqual(seg[0].puntos[0], [-6.8, -79.6]);
});
