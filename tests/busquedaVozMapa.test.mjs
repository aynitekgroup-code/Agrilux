import test from 'node:test';
import assert from 'node:assert/strict';
import { sugerenciasVozUnidades } from '../src/lib/busquedaVozMapa.js';

test('sugiere posibles placas similares sin decidir entre varias', () => {
  const unidades = [{ placa: 'BPH-100' }, { placa: 'VPH-200' }, { placa: 'XYZ-999' }];
  assert.deepEqual(sugerenciasVozUnidades(unidades, ['VPH']).map((u) => u.placa), ['BPH-100', 'VPH-200']);
  assert.deepEqual(sugerenciasVozUnidades(unidades, ['VPJ']).map((u) => u.placa), ['BPH-100', 'VPH-200']);
});

test('no sugiere placas por una sílaba ni altera los originales', () => {
  const unidades = [{ placa: 'ABC-123' }];
  assert.deepEqual(sugerenciasVozUnidades(unidades, ['ab']), []);
  assert.equal(unidades[0].placa, 'ABC-123');
});
