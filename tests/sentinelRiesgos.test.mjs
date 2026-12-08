import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RIESGOS, REGLAS_POR_DEFECTO, NIVELES, evaluarRiesgos, combinarReglas,
  estadoDispositivo, alertasDispositivo, tendencia,
} from '../supabase/functions/sentinel-whatsapp/riesgos.js';

const AHORA = Date.parse('2026-12-08T12:00:00-05:00');
const min = (n) => new Date(AHORA - n * 60000).toISOString();
const lectura = (extra = {}, n = 0) => ({ fecha: min(n), temperatura_aire: 25, humedad_relativa: 60, ...extra });

test('cubre los 8 riesgos pedidos con 4 niveles', () => {
  assert.equal(RIESGOS.length, 8);
  assert.deepEqual(NIVELES, ['bajo', 'moderado', 'alto', 'critico']);
  const claves = RIESGOS.map((r) => r.clave);
  for (const c of ['antracnosis', 'phytophthora', 'trips', 'acaros', 'estres_hidrico', 'estres_termico', 'exceso_riego', 'hongo_favorable']) {
    assert.ok(claves.includes(c), `falta riesgo ${c}`);
    assert.ok(REGLAS_POR_DEFECTO[c], `falta regla ${c}`);
  }
});

test('sin condición el nivel es bajo y no inventa factores', () => {
  const r = evaluarRiesgos([lectura()], {}, AHORA);
  assert.equal(r.estado, 'ok');
  assert.equal(r.nivel, 'bajo');
  assert.ok(r.riesgos.every((x) => x.nivel === 'bajo' && x.factores.length === 0));
  assert.match(r.resumen, /Sin condiciones de riesgo/);
});

test('datos ausentes o viejos no se interpretan como bajo', () => {
  assert.equal(evaluarRiesgos([], {}, AHORA).estado, 'datos_insuficientes');
  assert.equal(evaluarRiesgos([lectura({}, 200)], {}, AHORA).estado, 'datos_insuficientes');
});

test('una condición reciente empieza en moderado y sube con la duración', () => {
  // Humedad foliar alta: 1 lectura → moderado; 5 h sostenida → alto.
  const una = evaluarRiesgos([lectura({ humedad_foliar: 92, temperatura_aire: 26 })], {}, AHORA);
  const antr = una.riesgos.find((x) => x.clave === 'antracnosis');
  assert.equal(antr.nivel, 'moderado');
  assert.equal(antr.factores.length > 0, true);

  const serie = [];
  for (let i = 30; i >= 0; i -= 1) serie.push(lectura({ humedad_foliar: 92, temperatura_aire: 26 }, i * 10));
  const larga = evaluarRiesgos(serie, {}, AHORA);
  assert.equal(larga.riesgos.find((x) => x.clave === 'antracnosis').nivel, 'alto');
  assert.equal(larga.nivel, 'alto');
});

test('la duración crítica llega a crítico y el resumen nombra el riesgo', () => {
  const serie = [];
  for (let i = 0; i <= 72; i += 1) serie.push(lectura({ humedad_foliar: 95, temperatura_aire: 26 }, i * 10));
  const r = evaluarRiesgos(serie, {}, AHORA);
  const antr = r.riesgos.find((x) => x.clave === 'antracnosis');
  assert.equal(antr.nivel, 'critico');
  assert.equal(r.nivel, 'critico');
  assert.match(r.resumen, /Antracnosis/);
});

test('las reglas guardadas sobrescriben los umbrales por defecto', () => {
  const serie = [];
  for (let i = 0; i <= 12; i += 1) serie.push(lectura({ temperatura_aire: 36 }, i * 10));
  const defecto = evaluarRiesgos(serie, {}, AHORA);
  assert.equal(defecto.riesgos.find((x) => x.clave === 'estres_termico').nivel, 'alto');
  // Con un umbral más alto, la misma serie deja de ser condición.
  const relajada = evaluarRiesgos(serie, { estres_termico: { temp_alta: 40 } }, AHORA);
  assert.equal(relajada.riesgos.find((x) => x.clave === 'estres_termico').nivel, 'bajo');
  assert.equal(combinarReglas({ trips: { temp_min: 'no-numero' } }).trips.temp_min, REGLAS_POR_DEFECTO.trips.temp_min);
});

test('un hueco largo corta la racha (no acumula duración fantasma)', () => {
  const serie = [lectura({ humedad_foliar: 95, temperatura_aire: 26 }, 400),
    lectura({ humedad_foliar: 95, temperatura_aire: 26 }, 10)];
  const r = evaluarRiesgos(serie, {}, AHORA);
  const antr = r.riesgos.find((x) => x.clave === 'antracnosis');
  // Solo cuenta la lectura reciente: duración 0 (no acumula la de hace 400 min).
  assert.equal(antr.duracion_min, 0);
  assert.equal(antr.nivel, 'moderado');
});

test('estado de dispositivo: conexión y batería sin confundir con riesgo', () => {
  const disp = { intervalo_min: 15 };
  assert.equal(estadoDispositivo(null, disp, AHORA).conexion, 'sin_datos');
  assert.equal(estadoDispositivo(lectura({}, 10), disp, AHORA).conexion, 'conectado');
  assert.equal(estadoDispositivo(lectura({}, 60), disp, AHORA).conexion, 'sin_reporte');
  assert.equal(estadoDispositivo(lectura({}, 600), disp, AHORA).conexion, 'desconectado');
  assert.equal(estadoDispositivo(lectura({ bateria_v: 3.3 }), disp, AHORA).bateria, 'critica');
  const avisos = alertasDispositivo(lectura({ bateria_v: 3.3 }, 600), disp, AHORA);
  assert.ok(avisos.some((a) => a.tipo === 'bateria_baja'));
  assert.ok(avisos.some((a) => a.tipo === 'desconexion'));
  assert.equal(alertasDispositivo(lectura({ bateria_v: 3.9 }, 10), disp, AHORA).length, 0);
});

test('la tendencia compara mitades de la ventana reciente', () => {
  const subiendo = [];
  for (let i = 60; i >= 0; i -= 5) subiendo.push({ fecha: min(i), humedad_relativa: 60 - i });
  assert.equal(tendencia(subiendo, 'humedad_relativa', 360, AHORA), 'sube');
  assert.equal(tendencia([lectura()], 'humedad_relativa', 360, AHORA), null);
});

test('ningún mensaje del motor diagnostica ni promete probabilidades', () => {
  const r = evaluarRiesgos([lectura({ humedad_foliar: 99, temperatura_aire: 26 })], {}, AHORA);
  const texto = JSON.stringify(r).toLowerCase();
  for (const prohibido of ['probabilidad', '% de', 'diagnóstico confirmado', 'infectado', 'enfermo']) {
    assert.ok(!texto.includes(prohibido), `texto prohibido: ${prohibido}`);
  }
  for (const x of r.riesgos) assert.ok(x.accion && x.accion.length > 10, `sin acción: ${x.clave}`);
});
