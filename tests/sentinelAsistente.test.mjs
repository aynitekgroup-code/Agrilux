import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  detectarIntencion, responder, agregar, INTENCIONES,
} from '../supabase/functions/sentinel-whatsapp/asistente.js';

const AHORA = '2026-12-08T12:00:00-05:00';
const LECTURA = {
  fecha: AHORA, temperatura_aire: 34, humedad_relativa: 48,
  humedad_suelo: 22, temperatura_suelo: 24, bateria_v: 3.55,
};
const ALERTAS = [
  { id: 12, riesgo: 'estres_hidrico', nombre: 'Estrés hídrico', nivel: 'alto', validacion: 'pendiente', duracion_min: 300 },
  { id: 13, riesgo: 'trips', nombre: 'Trips', nivel: 'moderado', validacion: 'confirmada' },
];
const DATOS = {
  fundo: 'La Vega', ultimaLectura: LECTURA, alertas: ALERTAS,
  lecturasHoy: [
    { humedad_suelo: 20 }, { humedad_suelo: 22 }, { humedad_suelo: 24 },
  ],
  dispositivos: [
    { nombre: 'ESP32-L3', conexion: 'conectado', bateria_v: 3.55, ultima_lectura: AHORA },
    { nombre: 'ESP32-L7', conexion: 'desconectado', bateria_v: 3.3, ultima_lectura: '2026-12-08T04:00:00-05:00' },
  ],
  reglas: { estres_hidrico: { suelo_max: 25 } },
  riesgoActual: { nombre: 'Estrés hídrico', nivel: 'alto', accion: 'Verificar programación de riego.' },
};

test('detecta las intenciones principales', () => {
  assert.equal(detectarIntencion('hola buenos días').intencion, 'saludo');
  assert.equal(detectarIntencion('¿cómo estamos?').intencion, 'estado');
  assert.equal(detectarIntencion('muéstrame las alertas').intencion, 'alertas');
  assert.equal(detectarIntencion('¿cómo está la batería?').intencion, 'bateria');
  assert.equal(detectarIntencion('confirme la alerta antracnosis').intencion, 'confirmar_alerta');
  assert.equal(detectarIntencion('descartar trips').intencion, 'descartar_alerta');
  assert.equal(detectarIntencion('ayuda').intencion, 'ayuda');
  assert.equal(detectarIntencion('xyz raro').intencion, 'desconocida');
  assert.ok(INTENCIONES.includes('riego'));
});

test('la respuesta de estado marca medido y recomendado, sin inventar', () => {
  const r = responder('estado', DATOS);
  assert.equal(r.intencion, 'estado');
  assert.match(r.texto, /\[medido\]/);
  assert.match(r.texto, /34 °C/);
  assert.match(r.texto, /\[recomendado\]/);
  assert.match(r.texto, /Estrés hídrico/);
  assert.ok(!/probabilidad|diagnóstico confirmado/i.test(r.texto));
});

test('sin lecturas responde con ausencia de datos, no con ceros', () => {
  const r = responder('estado', { fundo: 'X' });
  assert.match(r.texto, /No tengo lecturas recientes/);
  assert.ok(!/0 °C/.test(r.texto));
});

test('el resumen de riego usa promedio marcado como estimado', () => {
  const r = responder('¿cómo está el riego?', DATOS);
  assert.equal(r.intencion, 'riego');
  assert.match(r.texto, /\[estimado sobre 3 lecturas\]/);
  assert.match(r.texto, /promedio 22 %/);
  assert.match(r.texto, /umbral configurado \(≤ 25 %\)/);
  assert.match(r.texto, /No indico dosis ni productos/);
  assert.equal(agregar([], 'humedad_suelo'), null);
});

test('lista alertas pendientes y pide validación', () => {
  const r = responder('alertas', DATOS);
  assert.match(r.texto, /1 alerta\(s\) pendiente\(s\)/);
  assert.match(r.texto, /Estrés hídrico/);
  assert.ok(!r.texto.includes('Trips —'), 'no debe listar la ya confirmada como pendiente');
  assert.match(r.texto, /\*confirmar\* o \*descartar\*/);
});

test('confirmar y descartar actúan sobre una alerta concreta', () => {
  const c = responder('confirmo estrés hídrico', DATOS);
  assert.equal(c.intencion, 'confirmar_alerta');
  assert.equal(c.datos.accion, 'confirmar');
  assert.match(c.texto, /confirmación/);

  const d = responder('descartar trips', DATOS);
  assert.equal(d.intencion, 'descartar_alerta');
  assert.match(d.texto, /falsa alarma/);

  const no = responder('confirmar volcán', DATOS);
  assert.match(no.texto, /No encontré esa alerta/);
});

test('las baterías y dispositivos muestran estado real', () => {
  const b = responder('batería', DATOS);
  assert.match(b.texto, /ESP32-L3: 3.55 V/);
  assert.match(b.texto, /ESP32-L7: 3.3 V \(crítica, reemplazar\)/);
  const d = responder('dispositivos', DATOS);
  assert.match(d.texto, /desconectado/);
});

test('registra observaciones sin inventar contenido', () => {
  const r = responder('observación: hay frutos caídos en el lote 3', DATOS);
  assert.equal(r.intencion, 'observacion');
  assert.match(r.texto, /Observación registrada/);
  assert.equal(r.datos.observacion, 'observación: hay frutos caídos en el lote 3');
});

test('lo desconocido se declara como tal', () => {
  const r = responder('cuánto vale el dólar', DATOS);
  assert.equal(r.intencion, 'desconocida');
  assert.match(r.texto, /\[Sin datos suficientes para responder\]/);
});
