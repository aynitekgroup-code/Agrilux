import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leerPosicionesReporte } from '../src/lib/posicionesReporte.js';

function clienteDe(paginas) {
  return { from: () => {
    const q = {};
    for (const metodo of ['select', 'eq', 'gte', 'lte', 'order']) q[metodo] = () => q;
    q.range = async (inicio) => ({ data: paginas[inicio / 500] || [], error: null });
    return q;
  } };
}
const parametros = { empresaId: 'empresa', placa: 'placa', desde: '2026-12-02T00:00:00-05:00', hasta: '2026-12-02T23:59:59-05:00' };

test('página completa se continúa sin muestrear', async () => {
  const filas = await leerPosicionesReporte(clienteDe([Array.from({ length: 500 }, (_, i) => ({ id: i })), [{ id: 500 }]]), parametros);
  assert.equal(filas.length, 501);
});

test('rechaza rangos largos y resultados potencialmente truncados', async () => {
  await assert.rejects(() => leerPosicionesReporte(clienteDe([]), { ...parametros, hasta: '2026-12-04T00:00:00-05:00' }), /24 horas/);
  const pagina = Array.from({ length: 500 }, (_, i) => ({ id: i }));
  await assert.rejects(() => leerPosicionesReporte(clienteDe(Array(10).fill(pagina)), parametros), /5000/);
});
