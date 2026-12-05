import { test } from 'node:test';
import assert from 'node:assert/strict';
import { datosDemo, evaluarSentinel, minutosFoliar } from '../src/lib/sentinel.js';
import { puedeVerSentinel } from '../src/lib/alcanceNavegacion.js';

test('Sentinel oculto para cualquier membresía activa de Pomalca, incluido admin', () => {
  const user = { uid: 'u', email: 'aynitek.group@gmail.com' };
  const base = { user, empresasCargadasUsuario: 'u', empresa_activa_id: 'otra' };
  assert.equal(puedeVerSentinel({ ...base, empresas_disponibles: [{ id: 'otra', nombre: 'Otra' }, { id: 'p', nombre: ' Pomalca ' }] }), false);
  assert.equal(puedeVerSentinel({ ...base, empresas_disponibles: [{ id: 'otra', nombre: 'Otra' }] }), true);
  assert.equal(puedeVerSentinel({ ...base, empresasCargadasUsuario: null, empresas_disponibles: [{ id: 'otra', nombre: 'Otra' }] }), false);
});
test('datos ausentes o antiguos no se interpretan como normal', () => {
  assert.equal(evaluarSentinel([], {}, 0).estado, 'datos_insuficientes');
  assert.equal(evaluarSentinel([{ fecha: '2026-01-01T00:00:00Z', temperatura_aire: 25, humedad_relativa: 60 }], {}, Date.parse('2026-01-01T01:00:00Z')).estado, 'datos_insuficientes');
});
test('reglas producen vigilancia o inspección sin diagnosticar enfermedad', () => {
  const ahora = Date.parse('2026-01-01T00:00:00Z');
  const datos = [{ fecha: new Date(ahora).toISOString(), temperatura_aire: 36, humedad_relativa: 60, humedad_suelo: 10 }];
  assert.equal(evaluarSentinel(datos, {}, ahora).estado, 'inspeccion_recomendada');
  assert.equal(evaluarSentinel(datos, { temperatura_alta: 40 }, ahora).estado, 'vigilancia');
});
test('mojado foliar no suma huecos ni un único punto', () => {
  const t = Date.parse('2026-01-01T00:00:00Z');
  const p = (n, b) => ({ fecha: new Date(t + n * 60000).toISOString(), foliar_mojado: b });
  assert.equal(minutosFoliar([p(0,true),p(10,true),p(40,true),p(50,false)]), 10);
  assert.equal(minutosFoliar([p(0,true)]), null);
});
test('demostración es explícita y produce lecturas relativas', () => {
  const d = datosDemo(Date.parse('2026-01-01T00:00:00Z'));
  assert.equal(d.length, 145);
  assert.equal(d[0].suelo_tipo, 'relativa');
});
