import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filtrarUnidadesHunter } from '../src/lib/hunterFiltroUnidades.js';

const unidades = [
  { equipo_id: 'eq-1', unidad: 'MOTO140G' },
  { equipo_id: 'eq-2', unidad: 'CAMION345' },
  { equipo_id: 'eq-3', unidad: 'MOTO777' },
];
const catalogos = () => ({
  areaPorEquipo: new Map([['eq-1', 'Sur'], ['eq-2', 'Norte'], ['eq-3', 'Sur']]),
  grupoPorEquipo: new Map([['eq-1', 'Cosecha'], ['eq-3', 'Mantenimiento']]),
});

test('sin filtro devuelve el padrón completo (todas las unidades)', () => {
  assert.equal(filtrarUnidadesHunter(unidades, catalogos(), null).length, 3);
  assert.deepEqual(filtrarUnidadesHunter(unidades, catalogos(), {}), unidades);
  assert.deepEqual(filtrarUnidadesHunter(unidades, catalogos(), { unidad: '', grupo: '  ' }), unidades);
});

test('con unidad elegida solo se consulta esa unidad', () => {
  const r = filtrarUnidadesHunter(unidades, catalogos(), { unidad: 'eq-2' });
  assert.deepEqual(r.map((u) => u.equipo_id), ['eq-2']);
});

test('la unidad también se puede escribir con el nombre que ve el usuario', () => {
  const r = filtrarUnidadesHunter(unidades, catalogos(), { unidad: 'MOTO777' });
  assert.deepEqual(r.map((u) => u.equipo_id), ['eq-3']);
});

test('con grupo elegido solo se consultan las unidades de ese grupo', () => {
  const r = filtrarUnidadesHunter(unidades, catalogos(), { grupo: 'Cosecha' });
  assert.deepEqual(r.map((u) => u.equipo_id), ['eq-1']);
});

test('si el grupo no está cargado se usa el área como grupo', () => {
  const r = filtrarUnidadesHunter(unidades, catalogos(), { grupo: 'Norte' });
  assert.deepEqual(r.map((u) => u.equipo_id), ['eq-2']);
});

test('unidad y grupo a la vez se cruzan (intersección)', () => {
  assert.deepEqual(filtrarUnidadesHunter(unidades, catalogos(), { unidad: 'eq-3', grupo: 'Cosecha' }), []);
  assert.deepEqual(
    filtrarUnidadesHunter(unidades, catalogos(), { unidad: 'eq-1', grupo: 'Cosecha' }).map((u) => u.equipo_id),
    ['eq-1'],
  );
});

test('filtro sin coincidencias devuelve vacío: Hunter no se consulta', () => {
  assert.deepEqual(filtrarUnidadesHunter(unidades, catalogos(), { unidad: 'eq-999' }), []);
  assert.deepEqual(filtrarUnidadesHunter(unidades, catalogos(), { grupo: 'No existe' }), []);
});

test('acepta un padrón vacío sin fallar', () => {
  assert.deepEqual(filtrarUnidadesHunter([], catalogos(), { unidad: 'eq-1' }), []);
});
