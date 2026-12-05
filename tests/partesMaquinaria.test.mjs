import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fechaHoraParte, prepararParte, listarPartes, presentarParte, revisarParte,
  partesAprobadosParaExcel,
} from '../src/lib/partesMaquinaria.js';

const form = {
  fuente: 'hunter', equipo: 'E-12', dia: '2026-12-03',
  desde: '2026-12-03T08:00', hasta: '2026-12-03T11:00',
  area: 'Campo A', folio: 'P-17', actividad: 'Cosecha', horas: '2,5',
};
const ahora = Date.parse('2026-12-05T12:00:00Z');

test('parte declara solo horas validadas del turno en Perú, no saldo GPS', () => {
  const p = prepararParte(form, ahora);
  assert.equal(p.p_desde, '2026-12-03T13:00:00.000Z');
  assert.equal(p.p_hasta, '2026-12-03T16:00:00.000Z');
  assert.equal(p.p_horas_declaradas_seg, 9000);
  assert.equal(p.p_equipo_id, 'E-12');
});

test('rechaza horas inexistentes, turno futuro, fecha imposible y día ajeno', () => {
  assert.throws(() => prepararParte({ ...form, horas: '4' }, ahora), /superar/);
  assert.throws(() => prepararParte({ ...form, hasta: '2026-12-06T09:00' }, ahora), /turno/);
  assert.throws(() => prepararParte({ ...form, dia: '2026-12-04' }, ahora), /turno/);
  assert.throws(() => fechaHoraParte('2026-02-30T08:00'), /imposible/);
  assert.throws(() => prepararParte({ ...form, horas: '' }, ahora), /horas declaradas/);
});

test('presenta mediante RPC con parámetros explícitos, no INSERT directo', async () => {
  let llamada;
  const sb = { rpc: async (nombre, args) => { llamada = { nombre, args }; return { data: 'parte-1' }; } };
  assert.equal(await presentarParte(sb, 'empresa-1', form), 'parte-1');
  assert.equal(llamada.nombre, 'presentar_parte_maquinaria');
  assert.equal(llamada.args.p_empresa_id, 'empresa-1');
  assert.equal(llamada.args.p_horas_declaradas_seg, 9000);
});

test('revisa exclusivamente pendiente y exige motivo y horas dentro del turno', async () => {
  const parte = {
    id: 'parte-1', estado: 'pendiente',
    desde: '2026-12-03T13:00:00Z', hasta: '2026-12-03T16:00:00Z',
  };
  let llamada;
  const sb = { rpc: async (nombre, args) => { llamada = { nombre, args }; return { error: null }; } };
  await revisarParte(sb, parte, { aprobar: true, horas: '1,25', motivo: 'Validado con campo' });
  assert.equal(llamada.nombre, 'revisar_parte_maquinaria');
  assert.equal(llamada.args.p_horas_aprobadas_seg, 4500);
  await assert.rejects(() => revisarParte(sb, { ...parte, estado: 'aprobado' }, { aprobar: true, horas: 1, motivo: 'Validado' }), /pendiente/);
  await assert.rejects(() => revisarParte(sb, parte, { aprobar: true, horas: 4, motivo: 'Validado' }), /turno/);
  await revisarParte(sb, parte, { aprobar: false, motivo: 'No corresponde al folio' });
  assert.equal(llamada.args.p_horas_aprobadas_seg, null);
});

test('lista páginas sin truncar al límite habitual de PostgREST', async () => {
  const rangos = [];
  const sb = { from: () => ({
    select() { return this; }, eq() { return this; }, order() { return this; },
    range(desde, hasta) {
      rangos.push([desde, hasta]);
      return Promise.resolve({ data: Array.from({ length: desde === 0 ? 500 : 2 }, (_, n) => ({ id: `${desde + n}` })) });
    },
  }) };
  const filas = await listarPartes(sb, 'empresa-1', '2026-12-03');
  assert.equal(filas.length, 502);
  assert.deepEqual(rangos, [[0, 499], [500, 999]]);
});

test('exportación usa solo aprobados auditados, conserva segundos exactos y neutraliza fórmulas', () => {
  const base = {
    id: 'p1', dia: '2026-12-03', estado: 'aprobado',
    fuente: 'hunter', equipo_id: '=1+1', folio: '+A', area: 'Campo A',
    actividad: 'Cosecha', desde: '2026-12-03T13:00:00Z',
    hasta: '2026-12-03T16:00:00Z', horas_aprobadas_seg: 3601,
    presentado_por: 'usuario-1', revisado_por: 'usuario-2',
    revisado_en: '2026-12-04T12:00:00Z', motivo_revision: 'Validado',
  };
  const filas = partesAprobadosParaExcel([base, { ...base, id: 'p2', estado: 'pendiente' },
    { ...base, id: 'p3', revisado_por: null }]);
  assert.equal(filas.length, 1);
  assert.equal(filas[0]['Segundos aprobados'], 3601);
  assert.equal(filas[0]['Horas aprobadas (h)'], 3601 / 3600);
  assert.equal(filas[0]['Equipo ID'], "'=1+1");
  assert.equal(filas[0]['Folio'], "'+A");
});
