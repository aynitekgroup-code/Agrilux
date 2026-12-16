import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filtrarVisitasPorRango } from '../src/features/agrotrack-geofences/lib/visitasRango.js';
import { METRICAS, armarMatriz } from '../src/features/agrotrack-geofences/lib/matrizGeocercas.js';
import { clasificadorVisitas, segmentosPaso } from '../src/features/agrotrack-geofences/lib/clasificacionPaso.js';
import { partesLima, duracionTexto, horasDecimal } from '../src/shared/lib/tiempoLima.js';
import { codigoArea } from '../src/entities/vehiculo/lib/codigoArea.js';

test('partesLima convierte a hora de Perú', () => {
  assert.deepEqual(partesLima('2026-11-11T04:57:19Z'), { fecha: '2026-11-10', hora: '23:57:19' });
  assert.deepEqual(partesLima('2026-11-11T00:09:31-05:00'), { fecha: '2026-11-11', hora: '00:09:31' });
  assert.deepEqual(partesLima(null), { fecha: '', hora: '' });
});

test('partesLima conserva el cambio de año y rechaza texto inválido', () => {
  assert.deepEqual(partesLima('2026-01-01T04:59:59Z'), { fecha: '2025-12-31', hora: '23:59:59' });
  assert.deepEqual(partesLima('fecha inválida'), { fecha: '', hora: '' });
});

test('duración con el formato de Zonar', () => {
  assert.equal(duracionTexto(170), '00h:02m:50s');
  assert.equal(duracionTexto(10661), '02h:57m:41s');
  assert.equal(horasDecimal(4663), 1.3);
});

test('duracionTexto redondea, limita negativos y conserva su salida inválida actual', () => {
  assert.equal(duracionTexto(null), '');
  assert.equal(duracionTexto(''), '');
  assert.equal(duracionTexto(-1.5), '00h:00m:00s');
  assert.equal(duracionTexto(0.5), '00h:00m:01s');
  // Comportamiento actual: una entrada no numérica no se convierte en vacío.
  assert.equal(duracionTexto('inválido'), 'NaNh:NaNm:NaNs');
});

test('horasDecimal convierte ceros y cadenas numéricas, sin normalizar texto inválido', () => {
  assert.equal(horasDecimal(null), 0);
  assert.equal(horasDecimal('3599.9'), 1);
  assert.equal(horasDecimal(4800), 1.33);
  assert.ok(Number.isNaN(horasDecimal('inválido')));
});

test('código de área desde la unidad de Zonar', () => {
  assert.equal(codigoArea('T8F-909/APLI.DRON', 'T8F-909'), 'APLI.DRON');
  assert.equal(codigoArea('BVO-945', 'BVO-945'), '');
});

test('codigoArea conserva texto distinto a la placa y toma todo después de la primera barra', () => {
  assert.equal(codigoArea(' BVO-945 ', 'OTRA'), 'BVO-945');
  assert.equal(codigoArea(' A / B / C ', 'A'), 'B / C');
  assert.equal(codigoArea(null, 'A'), '');
});

test('filtrarVisitasPorRango incluye bordes y visitas abiertas, y excluye entradas inválidas', () => {
  const filas = [
    { id: 'termina-en-inicio', entrada: '2026-01-01T08:00:00Z', salida: '2026-01-01T09:00:00Z' },
    { id: 'empieza-en-fin', entrada: '2026-01-01T10:00:00Z', salida: '2026-01-01T11:00:00Z' },
    { id: 'abierta', entrada: '2026-01-01T08:00:00Z', salida: null },
    { id: 'abierta-dentro', entrada: '2026-01-01T09:30:00Z', salida: null },
    { id: 'abierta-despues', entrada: '2026-01-01T10:00:01Z', salida: null },
    { id: 'invalida', entrada: 'fecha inválida', salida: null },
    { id: 'fuera', entrada: '2026-01-01T07:00:00Z', salida: '2026-01-01T08:59:59Z' },
  ];
  assert.deepEqual(
    filtrarVisitasPorRango(filas, '2026-01-01T09:00:00Z', '2026-01-01T10:00:00Z').map((f) => f.id),
    ['termina-en-inicio', 'empieza-en-fin', 'abierta', 'abierta-dentro'],
  );
  assert.deepEqual(filtrarVisitasPorRango(filas, 'fecha inválida', '2026-01-01T10:00:00Z'), filas);
});

test('METRICAS mantiene las cinco opciones y etiquetas visibles actuales', () => {
  assert.deepEqual(METRICAS, [
    { id: 'duracion_segundos', label: 'Total en geocerca' },
    { id: 'apagado_segundos', label: 'Apagado' },
    { id: 'ralenti_segundos', label: 'Ralentí' },
    { id: 'viaje_segundos', label: 'Viajando' },
    { id: 'sin_reporte_segundos', label: 'Sin reporte' },
  ]);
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

test('armarMatriz conserva columnas vacías y convierte métricas ausentes en cero', () => {
  const vacia = armarMatriz(null);
  assert.deepEqual(vacia, { geocercas: [], filas: [], totales: {}, totalGeneral: 0 });

  const m = armarMatriz([{ placa: 'A', geocerca: '', duracion_segundos: 30 }], {
    A: { unidad: 'CASE 3', area: 'Campo', grupo: 'Cosecha' },
  }, 'metrica_inexistente');
  assert.deepEqual(m.geocercas, ['']);
  assert.deepEqual(m.filas[0], {
    placa: 'A', unidad: 'CASE 3', area: 'Campo', grupo: 'Cosecha', valores: { '': 0 }, total: 0,
  });
  assert.deepEqual(m.totales, { '': 0 });
});

test('armarMatriz ordena por grupo o área y luego por placa', () => {
  const m = armarMatriz([
    { placa: 'B-2', geocerca: 'G', duracion_segundos: 1 },
    { placa: 'A-2', geocerca: 'G', duracion_segundos: 1 },
    { placa: 'C-1', geocerca: 'G', duracion_segundos: 1 },
    { placa: 'A-1', geocerca: 'G', duracion_segundos: 1 },
  ], {
    'B-2': { grupo: 'Beta' },
    'A-2': { area: 'Alfa' },
    'C-1': { grupo: 'Alfa' },
    'A-1': {},
  });
  assert.deepEqual(m.filas.map((f) => [f.placa, f.grupo, f.area]), [
    ['A-2', '', 'Alfa'],
    ['C-1', 'Alfa', ''],
    ['B-2', 'Beta', ''],
    ['A-1', '', ''],
  ]);
});

test('armarMatriz prioriza grupo sobre área al ordenar placas', () => {
  const m = armarMatriz([
    { placa: 'GRUPO-ZETA', geocerca: 'G1', duracion_segundos: 1 },
    { placa: 'GRUPO-ZETA', geocerca: 'G2', duracion_segundos: 1 },
    { placa: 'GRUPO-BETA', geocerca: 'G1', duracion_segundos: 1 },
  ], {
    // La misma placa conserva una fila y su grupo prevalece sobre su área.
    'GRUPO-ZETA': { grupo: 'Zeta', area: 'Alfa' },
    'GRUPO-BETA': { grupo: 'Beta', area: 'Omega' },
  });
  assert.deepEqual(m.filas.map((f) => [f.placa, f.grupo, f.area]), [
    ['GRUPO-BETA', 'Beta', 'Omega'],
    ['GRUPO-ZETA', 'Zeta', 'Alfa'],
  ]);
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

test('clasificadorVisitas normaliza placa, incluye extremos y exige de_paso booleano', () => {
  const clase = clasificadorVisitas([
    { placa: ' A ', entrada: '2026-01-01T00:00:00Z', salida: 'fecha inválida', de_paso: 'sí' },
    { placa: 'B', entrada: '2026-01-01T01:00:00Z', salida: '2026-01-01T02:00:00Z', de_paso: true },
  ]);
  assert.equal(clase('A', '2026-01-01T00:00:00Z'), 'trabajo');
  assert.equal(clase('A', '2026-01-01T00:00:01Z'), null);
  assert.equal(clase('B', '2026-01-01T02:00:00Z'), 'paso');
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

test('segmentosPaso no corta en el límite exacto y separa placas aunque mantengan la clase', () => {
  const seg = segmentosPaso([
    { placa: 'A', fecha: '2026-01-01T00:00:00Z', latitud: '1', longitud: '2' },
    { placa: 'A', fecha: '2026-01-01T00:10:00Z', latitud: '3', longitud: '4' },
    { placa: 'B', fecha: '2026-01-01T00:11:00Z', latitud: '5', longitud: '6' },
  ], () => 'paso');
  assert.deepEqual(seg, [
    { placa: 'A', clase: 'paso', puntos: [[1, 2], [3, 4]] },
    { placa: 'B', clase: 'paso', puntos: [[5, 6]] },
  ]);
});

test('segmentosPaso devuelve vacío con puntos vacíos', () => {
  assert.deepEqual(segmentosPaso([], () => 'paso'), []);
});

test('segmentosPaso corta un segmento ante un punto sin clase', () => {
  const seg = segmentosPaso([
    { placa: 'A', fecha: '2026-01-01T00:00:00Z', latitud: 1, longitud: 2 },
    { placa: 'A', fecha: '2026-01-01T00:01:00Z', latitud: 3, longitud: 4 },
    { placa: 'A', fecha: '2026-01-01T00:02:00Z', latitud: 5, longitud: 6 },
  ], (_placa, fecha) => (fecha === '2026-01-01T00:01:00Z' ? null : 'paso'));
  assert.deepEqual(seg, [
    { placa: 'A', clase: 'paso', puntos: [[1, 2]] },
    { placa: 'A', clase: 'paso', puntos: [[5, 6]] },
  ]);
});

test('segmentosPaso aplica corteMs personalizado con comparación estricta', () => {
  const puntos = [
    { placa: 'A', fecha: '2026-01-01T00:00:00Z', latitud: 1, longitud: 2 },
    { placa: 'A', fecha: '2026-01-01T00:03:00Z', latitud: 3, longitud: 4 },
  ];
  assert.equal(segmentosPaso(puntos, () => 'paso', 3 * 60 * 1000).length, 1);
  assert.equal(segmentosPaso(puntos, () => 'paso', 2 * 60 * 1000).length, 2);
});
