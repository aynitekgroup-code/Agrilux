import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SALIDAS_CONTROL,
  areaUnidad,
  etiquetaUnidadControl,
  listaUnidadesControl,
  horaControl,
  crearOrdenControl,
} from '../src/lib/controlRemotoDemo.js';

/*
 * Control remoto con formato Zonar (08/12/2026).
 *
 * Zonar identifica cada unidad como `PLACA/AREA` y expone las salidas
 * «Inhabilitar Ignicion» / «Habilitar Ignicion». Estas pruebas fijan la
 * etiqueta de unidad (sin inventar áreas) y la orden de demostración que se
 * registra al pulsar «Enviar».
 */

const UNIDAD = { placa: '1414-1K', descripcion: 'APSCAMION92' };

test('las dos salidas son las que expone Zonar en la cuenta de Pomalca', () => {
  assert.deepEqual(
    SALIDAS_CONTROL.map((s) => s.etiqueta),
    ['Inhabilitar ignición', 'Habilitar ignición'],
  );
});

test('etiqueta de unidad: PLACA/AREA real y solo placa si no hay área', () => {
  assert.equal(etiquetaUnidadControl(UNIDAD), '1414-1K/APSCAMION92');
  assert.equal(etiquetaUnidadControl({ placa: 'X-1', grupo: 'SEGURIDAD32' }), 'X-1/SEGURIDAD32');
  assert.equal(etiquetaUnidadControl({ placa: 'X-2' }), 'X-2');
  assert.equal(etiquetaUnidadControl({ placa: 'X-3', descripcion: 'X-3' }), 'X-3');
  assert.equal(etiquetaUnidadControl(null), '—');
  assert.equal(areaUnidad({}), '');
});

test('lista de unidades descarta filas sin placa', () => {
  const lista = listaUnidadesControl([UNIDAD, { placa: ' ' }, null, { placa: 'BVP-721' }]);
  assert.deepEqual(lista.map((u) => u.placa), ['1414-1K', 'BVP-721']);
  assert.deepEqual(listaUnidadesControl(undefined), []);
});

test('hora de la bitácora en formato dd/mm · HH:mm', () => {
  assert.equal(horaControl(new Date(2026, 11, 8, 9, 5)), '08/12 · 09:05');
  assert.equal(horaControl(new Date(2026, 0, 2, 18, 40)), '02/01 · 18:40');
});

test('crearOrdenControl registra una solicitud de demostración', () => {
  const orden = crearOrdenControl({
    vehiculo: UNIDAD,
    salida: 'Inhabilitar ignición',
    responsable: 'Juan Deza',
    fecha: new Date(2026, 11, 8, 14, 30),
  });
  assert.equal(orden.unidad, '1414-1K/APSCAMION92');
  assert.equal(orden.placa, '1414-1K');
  assert.equal(orden.accion, 'Inhabilitar ignición');
  assert.equal(orden.origen, 'Juan Deza');
  assert.equal(orden.estado, 'Simulada (demo)');
  assert.equal(orden.hora, '08/12 · 14:30');
  assert.match(orden.id, /^rc-1414-1K-/);
});

test('crearOrdenControl exige unidad y salida', () => {
  assert.throws(() => crearOrdenControl({ salida: 'Habilitar ignición' }), /unidad/i);
  assert.throws(() => crearOrdenControl({ vehiculo: UNIDAD }), /salida/i);
});

test('sin responsable usa el valor por defecto, no un vacío', () => {
  const orden = crearOrdenControl({ vehiculo: UNIDAD, salida: 'Habilitar ignición', responsable: '   ' });
  assert.equal(orden.origen, 'Supervisor de flota');
});
