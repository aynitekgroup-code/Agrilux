import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leerPosicionesReporte } from '../src/lib/posicionesReporte.js';

function clienteDe(filas, alConsultar = () => {}) {
  let consultas = 0;
  return { from: () => {
    const q = {};
    let cursor = null;
    for (const metodo of ['select', 'eq', 'gte', 'lte', 'order']) q[metodo] = () => q;
    q.or = (valor) => { cursor = valor; return q; };
    q.limit = async (limite) => {
      alConsultar(++consultas, filas);
      const m = cursor?.match(/^fecha\.gt\.(.+),and\(fecha\.eq\..+,id\.gt\.(\d+)\)$/);
      const resultado = filas.filter((f) => !m || f.fecha > m[1] || (f.fecha === m[1] && BigInt(f.id) > BigInt(m[2])));
      return { data: resultado.slice(0, limite), error: null };
    };
    return q;
  } };
}
const parametros = { empresaId: 'empresa', placa: 'placa', desde: '2026-12-02T00:00:00-05:00', hasta: '2026-12-02T23:59:59-05:00' };
const crearFilas = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1, fecha: '2026-12-02T12:00:00+00:00' }));

test('página completa se continúa con cursor sin muestrear', async () => {
  const filas = await leerPosicionesReporte(clienteDe(crearFilas(501)), parametros);
  assert.equal(filas.length, 501);
  assert.equal(new Set(filas.map((f) => f.id)).size, 501);
});

test('inserciones antes del cursor no desplazan ni duplican las páginas siguientes', async () => {
  const fuente = crearFilas(501);
  const filas = await leerPosicionesReporte(clienteDe(fuente, (n, datos) => {
    if (n === 2) datos.unshift({ id: 9999, fecha: '2026-12-02T11:00:00+00:00' });
  }), parametros);
  assert.equal(filas.length, 501);
  assert.equal(new Set(filas.map((f) => f.id)).size, 501);
});

test('acepta exactamente 5000 y rechaza un resultado mayor', async () => {
  assert.equal((await leerPosicionesReporte(clienteDe(crearFilas(5000)), parametros)).length, 5000);
  await assert.rejects(() => leerPosicionesReporte(clienteDe(crearFilas(5001)), parametros), /5000/);
});

test('rechaza rangos largos', async () => {
  await assert.rejects(() => leerPosicionesReporte(clienteDe([]), { ...parametros, hasta: '2026-12-04T00:00:00-05:00' }), /24 horas/);
});
