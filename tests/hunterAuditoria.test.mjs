import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DIA_SEGUNDOS,
  compararFilaAuditoriaHunter,
  estadoVisibleAuditoria,
  lecturaAuditoriaHunter,
} from '../src/features/agrotrack-fleet/lib/hunterAuditoriaPuro.js';

const filaBase = {
  equipo_id: '4764418258',
  unidad: 'BYQ-745',
  area: 'Camion-trailer',
  of_stop: '49039',
  of_idle: '25063',
  of_drive: '12297',
  of_total: '86399',
  calc_stop: '354',
  calc_idle: '29718',
  calc_drive: '9990',
  observado_seg: '40062',
  huecos_seg: '46335',
  huecos_largos: '19',
  puntos: '1480',
  cobertura_pct: '46.4',
  tiene_resumen: true,
  resumen_valido: true,
};

test('compararFilaAuditoriaHunter deriva diferencias y error del día', () => {
  const f = compararFilaAuditoriaHunter(filaBase);
  assert.equal(f.equipoId, '4764418258');
  assert.equal(f.unidad, 'BYQ-745');
  assert.equal(f.valido, true);
  assert.equal(f.estados.stop.oficial, 49039);
  assert.equal(f.estados.stop.calculado, 354);
  assert.equal(f.estados.stop.diferenciaSeg, 354 - 49039);
  assert.equal(f.estados.stop.diferenciaPct, Math.round((1000 * (49039 - 354)) / 49039) / 10);
  // Idle y Drive usan el oficial como denominador.
  assert.equal(f.estados.idle.diferenciaSeg, 29718 - 25063);
  assert.equal(f.estados.drive.diferenciaSeg, 9990 - 12297);
  const suma = Math.abs(f.estados.stop.diferenciaSeg)
    + Math.abs(f.estados.idle.diferenciaSeg)
    + Math.abs(f.estados.drive.diferenciaSeg);
  assert.equal(f.errorRedistribucionSeg, suma / 2);
  assert.equal(f.errorDelDiaPct, Math.round((1000 * (suma / 2)) / DIA_SEGUNDOS) / 10);
  assert.equal(f.cobertura.puntos, 1480);
  assert.equal(f.cobertura.tramoCortoSeg, 40062);
  assert.equal(f.cobertura.noRespaldadoSeg, DIA_SEGUNDOS - 40062);
  assert.equal(f.cobertura.coberturaPct, 46.4);
  assert.equal(lecturaAuditoriaHunter(f), 'Incluye huecos sin respaldo');
});

test('un resumen inválido no acredita horas oficiales ni error del día', () => {
  const f = compararFilaAuditoriaHunter({
    ...filaBase,
    of_stop: '0',
    of_idle: '0',
    of_drive: '0',
    calc_stop: '0',
    calc_idle: '0',
    calc_drive: '0',
    puntos: '0',
    observado_seg: '0',
    resumen_valido: false,
  });
  assert.equal(f.tieneResumen, true);
  assert.equal(f.valido, false);
  assert.equal(f.estados.stop.oficial, null);
  assert.equal(f.estados.idle.oficial, null);
  assert.equal(f.estados.drive.oficial, null);
  assert.equal(f.errorDelDiaPct, null);
  assert.equal(f.estados.stop.diferenciaPct, null);
  assert.equal(lecturaAuditoriaHunter(f), 'Resumen de duración cero o inconsistente');
});

test('un oficial de 0 segundos no produce porcentaje', () => {
  const f = compararFilaAuditoriaHunter({
    ...filaBase,
    of_stop: '0',
    of_idle: '25063',
    of_drive: '12297',
    calc_stop: '120',
    calc_idle: '25063',
  });
  assert.equal(f.estados.stop.oficial, 0);
  assert.equal(f.estados.stop.diferenciaSeg, 120);
  assert.equal(f.estados.stop.diferenciaPct, null);
  assert.equal(f.estados.idle.diferenciaPct, 0);
});

test('sin resumen oficial lo informa y no inventa oficial', () => {
  const f = compararFilaAuditoriaHunter({
    ...filaBase,
    of_stop: null,
    of_idle: null,
    of_drive: null,
    of_total: null,
    calc_stop: '0',
    calc_idle: '0',
    calc_drive: '0',
    puntos: '0',
    observado_seg: '0',
    cobertura_pct: null,
    tiene_resumen: false,
    resumen_valido: false,
  });
  assert.equal(f.tieneResumen, false);
  assert.equal(f.estados.stop.oficial, null);
  assert.equal(f.cobertura.puntos, 0);
  assert.equal(f.cobertura.coberturaPct, 0);
  assert.equal(lecturaAuditoriaHunter(f), 'Sin cierre oficial Hunter');
});

test('un solo punto no acredita tramos', () => {
  const f = compararFilaAuditoriaHunter({ ...filaBase, puntos: '1', observado_seg: '0', huecos_largos: '0' });
  assert.equal(lecturaAuditoriaHunter(f), 'Un solo punto: no hay tramos');
});

test('rechaza una fila sin equipo', () => {
  assert.throws(() => compararFilaAuditoriaHunter(null), /sin equipo/);
});

test('sin tramos de 10 min o menos no se muestra un cálculo de 0 s como medición', () => {
  const f = compararFilaAuditoriaHunter({ ...filaBase, puntos: '1', observado_seg: '0', huecos_largos: '0' });
  const visible = estadoVisibleAuditoria(f, f.estados.stop);
  assert.equal(visible.calculado, null);
  assert.equal(visible.diferenciaSeg, null);
  assert.equal(visible.diferenciaPct, null);
  // El oficial sigue disponible: solo se oculta el cálculo sin base.
  assert.equal(visible.oficial, 49039);

  // Con muchos puntos pero todos los intervalos >10 min tampoco hay base.
  const sinTramos = compararFilaAuditoriaHunter({ ...filaBase, puntos: '24', observado_seg: '0', huecos_largos: '23' });
  assert.equal(estadoVisibleAuditoria(sinTramos, sinTramos.estados.idle).calculado, null);
});

test('con tramos de 10 min o menos el cálculo se muestra tal cual', () => {
  const f = compararFilaAuditoriaHunter(filaBase);
  const visible = estadoVisibleAuditoria(f, f.estados.stop);
  assert.equal(visible.calculado, 354);
  assert.equal(visible.diferenciaSeg, 354 - 49039);
});
