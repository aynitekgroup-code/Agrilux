import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unidadesSinResumenHunter } from '../agentes/hunter/sincra-dia.mjs';

test('consulta solo unidades sin resumen completo para el mismo día y empresa', async () => {
  const filtros = [];
  const consulta = {
    select(c) { filtros.push(['select', c]); return this; },
    eq(c, v) { filtros.push([c, v]); return this; },
    async in(c, v) { filtros.push([c, v]); return { data: [{ equipo_id: '2' }], error: null }; },
  };
  const sb = { from: (t) => { assert.equal(t, 'agrotrack_hunter_reportes'); return consulta; } };
  const unidades = [{ equipo_id: '1' }, { equipo_id: '2' }];
  assert.deepEqual(await unidadesSinResumenHunter(sb, 'empresa', '2026-12-04', unidades), [unidades[0]]);
  assert.ok(filtros.some(([k, v]) => k === 'empresa_id' && v === 'empresa'));
  assert.ok(filtros.some(([k, v]) => k === 'hasta' && v === '2026-12-04T23:59:59-05:00'));
});

test('sin equipos no consulta y un error de lectura no habilita recuperación masiva', async () => {
  assert.deepEqual(await unidadesSinResumenHunter({}, 'empresa', '2026-12-04', []), []);
  const consulta = { select() { return this; }, eq() { return this; }, async in() { return { error: new Error('fallo') }; } };
  await assert.rejects(() => unidadesSinResumenHunter({ from: () => consulta }, 'empresa', '2026-12-04', [{ equipo_id: '1' }]), /fallo/);
});
