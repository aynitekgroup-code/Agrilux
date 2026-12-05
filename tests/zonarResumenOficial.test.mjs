import { test } from 'node:test';
import assert from 'node:assert/strict';
import { interpretarResumenOficial } from '../agentes/zonar/src/resumenOficial.js';
import { aplicarEventosOficiales, coberturaEventosOficiales, totalesEventosResumidos } from '../src/lib/agrotrackEventosResumidos.js';

const html = (fila) => `<h1>Events Summary Report</h1><table>
  <tr><td>Unit: 4303-CK/SEGURIDAD</td><td>Total Stop</td></tr>
  ${fila ? `<tr>${fila.map((v) => `<td>${v}</td>`).join('')}</tr>` : ''}
  </table>`;
const datos = ['12/3/2026', '17:49:40', '74,3%', '02:20:05', '9,7%', '03:50:14', '16,0%', '23:59:59'];

test('lee Stop, Idle y Drive de la misma fila del reporte oficial', () => {
  assert.deepEqual(interpretarResumenOficial(html(datos), '4303-CK', '2026-12-03'), {
    placa: '4303-CK', dia: '2026-12-03', stop_segundos: 64180,
    idle_segundos: 8405, drive_segundos: 13814, total_segundos: 86399,
  });
});
test('sin fila oficial no inventa Stop, ni acepta una suma incompleta', () => {
  assert.equal(interpretarResumenOficial(html(null), '4303-CK', '2026-12-03'), null);
  assert.throws(() => interpretarResumenOficial(html([...datos.slice(0, 5), '03:50:15', ...datos.slice(6)]), '4303-CK', '2026-12-03'), /inconsistentes/);
});
test('solo un día completo acepta el resumen oficial, sin reemplazo estimado', () => {
  const oficial = [interpretarResumenOficial(html(datos), '4303-CK', '2026-12-03')];
  const base = [{ placa: '4303-CK', periodo: '2026-12-03', idle: 10000, stop: 19, total: 86399 }];
  const completo = aplicarEventosOficiales(base, oficial, {
    desde: '2026-12-03T00:00:00-05:00', hasta: '2026-12-03T23:59:59-05:00',
  });
  assert.equal(completo[0].stop, 64180);
  assert.equal(completo[0].origen, 'zonar-oficial');
  const parcial = aplicarEventosOficiales(base, oficial, {
    desde: '2026-12-03T06:00:00-05:00', hasta: '2026-12-03T12:00:00-05:00',
  });
  assert.equal(parcial[0].stop, null);
  assert.equal(parcial[0].idle, null);
  assert.equal(totalesEventosResumidos(parcial).stop, null);
});

test('un día con cierre no implica cobertura de las 44 unidades', () => {
  const filas = [
    ...Array.from({ length: 41 }, (_, i) => ({ placa: `U${i}`, origen: 'zonar-oficial' })),
    ...['3855-CK', 'M6E-859', 'T7V-845'].map((placa) => ({ placa, origen: 'sin-resumen-oficial', stop: null })),
  ];
  assert.deepEqual(coberturaEventosOficiales(filas), { oficiales: 41, sinOficial: 3 });
  assert.equal(filas.filter((f) => f.stop === 0 && f.origen !== 'zonar-oficial').length, 0);
});
