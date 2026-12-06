import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guardarResumenHunter } from '../agentes/hunter/sincra-dia.mjs';

test('solo guarda un resumen agrupado y preserva cero alertas', async () => {
  let guardado;
  const sb = { from: (tabla) => ({ upsert: async (fila, opciones) => { guardado = { tabla, fila, opciones }; return { error: null }; } }) };
  const recorrido = { resumen_agrupado_disponible: true, resumen_hunter: { distancia: '100 km', alertas: 0 }, desde: '2026-12-04T00:00:00-05:00', hasta: '2026-12-04T23:59:59-05:00' };
  assert.equal(await guardarResumenHunter(sb, 'empresa', { equipo_id: '123', unidad: 'BYQ-745' }, recorrido), true);
  assert.equal(guardado.tabla, 'agrotrack_hunter_reportes');
  assert.equal(guardado.fila.resumen.alertas, 0);
  assert.equal(guardado.opciones.onConflict, 'empresa_id,equipo_id,desde,hasta');
  await assert.rejects(() => guardarResumenHunter(sb, 'empresa', { equipo_id: '123' }, { ...recorrido, resumen_agrupado_disponible: false }));
  assert.equal(await guardarResumenHunter(sb, 'empresa', { equipo_id: '123' }, { ...recorrido, resumen_hunter: { distancia: null } }), false);
});
