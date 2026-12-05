import { test } from 'node:test';
import assert from 'node:assert/strict';
import { incorporarCoberturaOficial } from '../src/lib/balanceCobertura.js';
const balance = { placa: '4303-CK', encendido_seg: 30654, apagado_seg: 19400, apagado_hipotesis_seg: 19007, total_seg: 86399, cobertura_pct: 57.9, sin_senal_seg: 36345 };
const oficial = { placa: '4303-CK', dia: '2026-12-03', stop_segundos: 64180, idle_segundos: 8405, drive_segundos: 13814, total_segundos: 86399 };
test('resumen oficial complementa sin inflar cobertura GPS ni reasignar huecos', () => {
  const [r] = incorporarCoberturaOficial([balance], [oficial], oficial.dia);
  assert.equal(r.cobertura_pct, 57.9);
  assert.equal(r.sin_senal_seg, 36345);
  assert.equal(r.cobertura_observada_pct, 35.9);
  assert.equal(r.resumen_oficial.encendido_seg, 22219);
  assert.equal(r.resumen_oficial.apagado_seg, 64180);
});
test('rechaza otro día y resumen incompleto o inconsistente', () => {
  for (const o of [{ ...oficial, dia: '2026-12-02' }, { ...oficial, stop_segundos: null }, { ...oficial, drive_segundos: 1 }]) {
    assert.equal(incorporarCoberturaOficial([balance], [o], '2026-12-03')[0].resumen_oficial, null);
  }
});
