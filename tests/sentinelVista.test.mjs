import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluarDispositivo, resumenVista, aplicarFiltros, recomendaciones, metricasAlertas,
  puntosMapa, resumenMensajes, csvDe, nombreArchivo, historialReglas, puedeConfigurar,
  validarRegla, nivelMaximo, fmt, SIN_DATO,
} from '../src/lib/sentinelV2.js';

const AHORA = Date.parse('2026-12-08T12:00:00-05:00');
const min = (n) => new Date(AHORA - n * 60000).toISOString();
const disp = (extra = {}) => ({
  id: 'd1', nombre: 'ESP32-L3', fundo: 'La Vega', sector: 'L-3', cultivo: 'Palta Hass',
  gps_lat: -6.81, gps_lon: -79.77, intervalo_min: 15, activo: true, ...extra,
});
const serie = (extra = {}, n = 30) => {
  const out = [];
  for (let i = n; i >= 0; i -= 1) out.push({ fecha: min(i * 5), temperatura_aire: 25, humedad_relativa: 60, ...extra });
  return out;
};

test('evaluarDispositivo une motor, conexión y batería', () => {
  const e = evaluarDispositivo({ dispositivo: disp(), lecturas: serie({ humedad_foliar: 92, temperatura_aire: 26 }), ahora: AHORA });
  assert.equal(e.nombre, 'ESP32-L3');
  assert.equal(e.fundo, 'La Vega');
  assert.equal(e.nivel, 'moderado'); // condición reciente (racha de 150 min < 240)
  assert.equal(e.conexion, 'conectado');
  assert.ok(e.riesgosActivos.some((r) => r.clave === 'antracnosis'));
  assert.equal(e.sinDatos, false);
});

test('sin lecturas no se inventa nivel ni cero', () => {
  const e = evaluarDispositivo({ dispositivo: disp(), lecturas: [], ahora: AHORA });
  assert.equal(e.nivel, 'sin_datos');
  assert.equal(e.sinDatos, true);
  assert.equal(e.ultima, null);
  assert.equal(e.bateria_v, null);
  assert.equal(e.etiqueta, 'Sin datos suficientes');
});

test('los datos simulados se marcan en la vista', () => {
  const sim = evaluarDispositivo({ dispositivo: disp({ simulado: true }), lecturas: serie(), ahora: AHORA });
  assert.equal(sim.simulado, true);
  const real = evaluarDispositivo({ dispositivo: disp(), lecturas: serie({ origen: 'dispositivo' }), ahora: AHORA });
  assert.equal(real.simulado, false);
  const porOrigen = evaluarDispositivo({ dispositivo: disp(), lecturas: serie({ origen: 'simulador' }), ahora: AHORA });
  assert.equal(porOrigen.simulado, true);
});

test('resumenVista agrega semáforo, conectividad y batería', () => {
  const a = evaluarDispositivo({ dispositivo: disp(), lecturas: serie({ humedad_foliar: 95, temperatura_aire: 26 }), ahora: AHORA });
  const b = evaluarDispositivo({ dispositivo: disp({ id: 'd2', nombre: 'ESP32-L7', gps_lat: null }), lecturas: [], ahora: AHORA });
  const c = evaluarDispositivo({ dispositivo: disp({ id: 'd3', nombre: 'ESP32-L9' }), lecturas: serie({ bateria_v: 3.3 }, 5), ahora: AHORA });
  const r = resumenVista([a, b, c]);
  assert.equal(r.dispositivos, 3);
  assert.equal(r.conectados, 2);
  assert.equal(r.sinReporte, 1);
  assert.equal(r.bateriaAlerta, 1);
  assert.equal(r.sinDatos, 1);
  assert.equal(r.nivelMayor, 'moderado');
  assert.equal(r.etiquetaNivel, 'Moderado');
  assert.deepEqual(r.fundos, ['La Vega']);
  assert.equal(resumenVista([]).nivelMayor, 'sin_datos');
  assert.equal(nivelMaximo(['bajo', 'alto', 'moderado']), 'alto');
  assert.equal(nivelMaximo([]), 'sin_datos');
});

test('los filtros combinan fundo, sector, dispositivo, nivel y búsqueda', () => {
  const lista = [
    evaluarDispositivo({ dispositivo: disp(), lecturas: serie({ humedad_foliar: 92, temperatura_aire: 26 }), ahora: AHORA }),
    evaluarDispositivo({ dispositivo: disp({ id: 'd2', nombre: 'ESP32-L7', fundo: 'Santa Rosa', sector: 'S-1', gps_lat: null }), lecturas: [], ahora: AHORA }),
  ];
  assert.equal(aplicarFiltros(lista, {}).length, 2);
  assert.equal(aplicarFiltros(lista, { fundo: 'Santa Rosa' }).length, 1);
  assert.equal(aplicarFiltros(lista, { sector: 'L-3' }).length, 1);
  assert.equal(aplicarFiltros(lista, { dispositivo: 'd2' }).length, 1);
  assert.equal(aplicarFiltros(lista, { nivel: 'con_riesgo' }).length, 1);
  assert.equal(aplicarFiltros(lista, { nivel: 'sin_datos' }).length, 1);
  assert.equal(aplicarFiltros(lista, { busqueda: 'santa' }).length, 1);
  assert.equal(aplicarFiltros(lista, { fundo: 'La Vega', nivel: 'sin_datos' }).length, 0);
});

test('las recomendaciones salen ordenadas por severidad y con acción', () => {
  const e = evaluarDispositivo({ dispositivo: disp(), lecturas: serie({ humedad_foliar: 95, temperatura_aire: 26, humedad_suelo: 15 }), ahora: AHORA });
  const r = recomendaciones([e]);
  assert.ok(r.length >= 2);
  assert.ok(r.every((x) => x.accion && x.accion.length > 10));
  for (let i = 1; i < r.length; i += 1) {
    assert.ok(['bajo', 'moderado', 'alto', 'critico'].indexOf(r[i - 1].nivel)
      >= ['bajo', 'moderado', 'alto', 'critico'].indexOf(r[i].nivel));
  }
});

test('la precisión de alertas no se publica con pocas validaciones', () => {
  const pocas = metricasAlertas([
    { validacion: 'confirmada' }, { validacion: 'descartada' }, { validacion: 'pendiente' },
  ]);
  assert.equal(pocas.total, 3);
  assert.equal(pocas.confirmadas, 1);
  assert.equal(pocas.precision, null);
  assert.match(pocas.precisionVisible, /al menos 10/);

  const muchas = metricasAlertas(Array.from({ length: 12 }, (_, i) => ({
    validacion: i < 8 ? 'confirmada' : 'descartada', nivel: 'alto', falsa_alarma: i >= 8,
  })));
  assert.equal(muchas.validadas, 12);
  assert.equal(muchas.precision, 66.7);
  assert.match(muchas.precisionVisible, /66.7 %/);
  assert.equal(muchas.falsasAlarma, 4);
  assert.equal(muchas.porNivel.alto, 12);
});

test('el mapa proyecta el GPS y lista los que no lo tienen', () => {
  const con = evaluarDispositivo({ dispositivo: disp(), lecturas: serie(), ahora: AHORA });
  const sin = evaluarDispositivo({ dispositivo: disp({ id: 'd2', gps_lat: null, gps_lon: null }), lecturas: serie(), ahora: AHORA });
  const m = puntosMapa([con, sin]);
  assert.equal(m.puntos.length, 1);
  assert.equal(m.sinGps.length, 1);
  assert.ok(m.puntos[0].x >= 0 && m.puntos[0].x <= 1);
  assert.ok(m.puntos[0].y >= 0 && m.puntos[0].y <= 1);
  assert.equal(puntosMapa([sin]).puntos.length, 0);
  assert.equal(puntosMapa([]).rango, null);
});

test('el resumen de WhatsApp distingue enviados, simulados y errores', () => {
  const r = resumenMensajes([
    { estado: 'enviado' }, { estado: 'simulado' }, { estado: 'error' }, { estado: 'pendiente' },
  ]);
  assert.deepEqual([r.enviados, r.simulados, r.errores, r.pendientes], [1, 1, 1, 1]);
  assert.equal(r.total, 4);
  assert.equal(r.ultimos.length, 4);
});

test('el CSV usa «;», BOM, comillas y el dato ausente como «—»', () => {
  const csv = csvDe(
    [{ nombre: 'ESP32;L3', nivel: null, valor: 12.5 }],
    [{ clave: 'nombre', etiqueta: 'Nombre' }, { clave: 'nivel', etiqueta: 'Nivel' }, { clave: 'valor', etiqueta: 'Valor' }],
  );
  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv, /Nombre;Nivel;Valor/);
  assert.match(csv, /"ESP32;L3";—;12.5/);
  assert.equal(nombreArchivo('sentinel-vista', 'csv', new Date('2026-12-08T10:00:00')), 'sentinel-vista-2026-12-08.csv');
});

test('el historial de reglas ordena por versión descendente', () => {
  const h = historialReglas([
    { clave: 'trips', version: 1 }, { clave: 'trips', version: 3 }, { clave: 'acaros', version: 1 },
  ], 'trips');
  assert.equal(h.length, 2);
  assert.deepEqual(h.map((r) => r.version), [3, 1]);
});

test('permisos y validación de reglas', () => {
  assert.equal(puedeConfigurar('administrador'), true);
  assert.equal(puedeConfigurar('ingeniero'), true);
  assert.equal(puedeConfigurar('supervisor'), false);
  assert.equal(puedeConfigurar('operario'), false);
  assert.equal(puedeConfigurar(undefined), false);

  assert.equal(validarRegla({ temp_min: 22, temp_max: 30, humedad_min: 85 }).valido, true);
  assert.equal(validarRegla({ temp_min: '', temp_max: 30 }).valido, false);
  assert.equal(validarRegla({ temp_min: 'abc' }).valido, false);
  assert.equal(validarRegla({ temp_min: 30, temp_max: 22 }).valido, false);
  assert.equal(validarRegla({ humedad_min: 120 }).valido, false);
  assert.ok(validarRegla({ humedad_min: 120 }).errores[0].includes('entre 0 y 100'));
});

test('los formatos devuelven «—» y nunca cero fantasma', () => {
  assert.equal(fmt(null, '°C'), SIN_DATO);
  assert.equal(fmt(undefined), SIN_DATO);
  assert.equal(fmt(''), SIN_DATO);
  assert.equal(fmt(0, '°C'), '0 °C');
});
