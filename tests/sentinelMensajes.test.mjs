import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  textoAlerta, textoReporteDiario, textoReporteSemanal, claveAlerta, claveReporte,
  debeReintentar, prepararEnvio, MAX_INTENTOS,
} from '../supabase/functions/sentinel-whatsapp/mensajes.js';

const ALERTA = {
  riesgo: 'antracnosis', nombre: 'Antracnosis', nivel: 'alto', duracion_min: 300,
  factores: [{ variable: 'Humedad foliar', valor: 92, umbral: 85, operador: '>=' }],
  accion: 'Inspeccionar follaje y frutos.', origen: 'simulador',
};

test('la alerta explica nivel, factores, duración y acción, sin diagnóstico', () => {
  const t = textoAlerta(ALERTA, { fundo: 'La Vega', sector: 'L-3' });
  assert.match(t, /Alerta \(Alto\)/);
  assert.match(t, /Antracnosis/);
  assert.match(t, /La Vega \/ L-3/);
  assert.match(t, /Humedad foliar: 92/);
  assert.match(t, /300 min/);
  assert.match(t, /Inspeccionar follaje/);
  assert.match(t, /no un diagnóstico confirmado/);
  assert.match(t, /simulación/);
  assert.match(t, /CONFIRMAR.*DESCARTAR/s);
});

test('los datos ausentes son «—», nunca cero', () => {
  const t = textoAlerta({ riesgo: 'x', nombre: 'X', nivel: 'bajo', factores: [{ variable: 'v', valor: null }] });
  assert.match(t, /v: —/);
  assert.ok(!/v: 0/.test(t));
});

test('las claves evitan duplicados por alerta, nivel y destinatario', () => {
  assert.equal(claveAlerta(ALERTA, '+51999'), claveAlerta({ ...ALERTA }, '+51999'));
  assert.notEqual(claveAlerta(ALERTA, '+51999'), claveAlerta({ ...ALERTA, nivel: 'critico' }, '+51999'));
  assert.notEqual(claveAlerta(ALERTA, '+51999'), claveAlerta(ALERTA, '+51888'));
  assert.equal(claveReporte('reporte_diario', '2026-12-08', '+51999'),
    claveReporte('reporte_diario', '2026-12-08', '+51999'));
  assert.notEqual(claveReporte('reporte_diario', '2026-12-08', '+51999'),
    claveReporte('reporte_semanal', '2026-12-08', '+51999'));
});

test('el reporte diario resume dispositivos, riesgos y alertas', () => {
  const t = textoReporteDiario({
    fecha: '2026-12-08T12:00:00-05:00', dispositivos: 3, conectados: 2, sin_reporte: 1,
    bateria_alerta: 1, nivel_mayor: 'moderado', alertas_nuevas: 2,
    alertas_confirmadas: 1, alertas_descartadas: 1,
    riesgos: [{ nombre: 'Estrés hídrico', nivel: 'moderado' }], simulado: true,
  }, { fundo: 'La Vega' });
  assert.match(t, /Reporte diario/);
  assert.match(t, /La Vega/);
  assert.match(t, /Dispositivos: 3 · Conectados: 2 · Sin reporte: 1/);
  assert.match(t, /Moderado/);
  assert.match(t, /simulación/);
});

test('el reporte semanal no publica precisión con pocas validaciones', () => {
  const t = textoReporteSemanal({
    desde: '01/12', hasta: '07/12', lecturas: 672, dispositivos: 3, alertas: 12,
    confirmadas: 7, descartadas: 3, riesgos_semana: [{ nombre: 'Trips', veces: 4 }],
    tendencias: [{ variable: 'Humedad del suelo', direccion: 'baja' }],
  });
  assert.match(t, /al menos 10 alertas validadas/);
  assert.match(t, /Trips: 4 día/);
  assert.match(t, /baja/);
});

test('reintentos: máximo fijo y sin reintentar rechazos del canal', () => {
  assert.equal(MAX_INTENTOS, 3);
  assert.equal(debeReintentar({ intentos: 0, ultimo_error: 'timeout' }), true);
  assert.equal(debeReintentar({ intentos: 2, ultimo_error: '500' }), true);
  assert.equal(debeReintentar({ intentos: 3, ultimo_error: 'timeout' }), false);
  assert.equal(debeReintentar({ intentos: 1, ultimo_error: '400 invalid recipient' }), false);
  assert.equal(debeReintentar({ intentos: 1, ultimo_error: 'recipient blocked' }), false);
});

test('prepararEnvio deja el mensaje pendiente y sin secretos', () => {
  const m = prepararEnvio({ destinatario: '+51999', tipo: 'alerta', cuerpo: 'hola', claveDuplicado: 'k' });
  assert.equal(m.estado, 'pendiente');
  assert.equal(m.intentos, 0);
  assert.equal(m.clave_duplicado, 'k');
  assert.ok(!('token' in m) && !('api_key' in m));
});
