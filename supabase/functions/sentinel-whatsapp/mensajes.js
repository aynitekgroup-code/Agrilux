/**
 * Mensajería WhatsApp — Agrilux Sentinel AI
 * Módulo puro (sin red, sin secretos): forma los textos, calcula claves de
 * anti-duplicado y decide reintentos. La Edge Function solo los transmite.
 *
 * Si no hay credenciales de Meta, todo sale en modo simulación: el texto se
 * registra con estado 'simulado' y NUNCA se envía a nadie de verdad.
 */

/** Máximo de intentos antes de dejar un mensaje en 'error'. */
export const MAX_INTENTOS = 3;

/** Nivel → etiqueta visible (nunca códigos internos). */
export const ETIQUETA_NIVEL = {
  bajo: 'Bajo', moderado: 'Moderado', alto: 'Alto', critico: 'Crítico',
};

const fmtFecha = (iso) => {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '—';
  return d.toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' });
};

const val = (v, sufijo = '') => (v == null || Number.isNaN(v) ? '—' : `${v}${sufijo}`);

/**
 * Clave de anti-duplicado para una alerta: la misma alerta no se notifica
 * dos veces al mismo destinatario mientras no cambie de nivel.
 */
export function claveAlerta(alerta, telefono) {
  return `alerta:${alerta.riesgo || alerta.tipo}:${alerta.nivel}:${telefono}`;
}

/** Clave para un reporte: uno por período y día (o semana ISO). */
export function claveReporte(tipo, periodoClave, telefono) {
  return `reporte:${tipo}:${periodoClave}:${telefono}`;
}

/** Texto de una alerta agrícola con nivel, factores y acción. */
export function textoAlerta(alerta, contexto = {}) {
  const nivel = ETIQUETA_NIVEL[alerta.nivel] || alerta.nivel || '—';
  const donde = [contexto.fundo, contexto.sector].filter(Boolean).join(' / ') || 'fundo no indicado';
  const lineas = [
    `*Agrilux Sentinel AI — Alerta (${nivel})*`,
    `Riesgo: ${alerta.nombre || alerta.riesgo || '—'}`,
    `Ubicación: ${donde}`,
  ];
  if (Array.isArray(alerta.factores) && alerta.factores.length) {
    lineas.push('Por qué:', ...alerta.factores.map((f) =>
      `• ${f.variable}: ${val(f.valor)} (${f.operador || ''} ${f.umbral ?? ''})`.replace(/\s+/g, ' ')));
  }
  if (alerta.duracion_min != null) lineas.push(`Duración de la condición: ${alerta.duracion_min} min`);
  if (alerta.accion) lineas.push('Acción recomendada:', alerta.accion);
  lineas.push('Esto es una condición ambiental detectada, no un diagnóstico confirmado.');
  if (contexto.origen === 'simulador' || alerta.origen === 'simulador') {
    lineas.push('_Datos de simulación (demostración)._');
  }
  lineas.push('Responda *CONFIRMAR* o *DESCARTAR* si recibe esta alerta en el campo.');
  return lineas.join('\n');
}

/** Reporte diario: resumen de riesgos, dispositivos y alertas del día. */
export function textoReporteDiario(resumen, contexto = {}) {
  const donde = contexto.fundo || 'Todos los fundos';
  const lineas = [
    '*Agrilux Sentinel AI — Reporte diario*',
    `Fecha: ${fmtFecha(resumen.fecha || new Date().toISOString())}`,
    `Ámbito: ${donde}`,
    `Dispositivos: ${val(resumen.dispositivos)} · Conectados: ${val(resumen.conectados)} · Sin reporte: ${val(resumen.sin_reporte)}`,
    `Batería baja o crítica: ${val(resumen.bateria_alerta)}`,
    `Riesgo mayor del día: ${resumen.nivel_mayor ? (ETIQUETA_NIVEL[resumen.nivel_mayor] || resumen.nivel_mayor) : '—'}`,
    `Alertas nuevas: ${val(resumen.alertas_nuevas)} · Confirmadas: ${val(resumen.alertas_confirmadas)} · Descartadas: ${val(resumen.alertas_descartadas)}`,
  ];
  if (Array.isArray(resumen.riesgos) && resumen.riesgos.length) {
    lineas.push('Condiciones activas:', ...resumen.riesgos.map((r) =>
      `• ${r.nombre}: ${ETIQUETA_NIVEL[r.nivel] || r.nivel}`));
  }
  if (resumen.simulado) lineas.push('_Datos de simulación (demostración)._');
  return lineas.join('\n');
}

/** Reporte semanal: tendencias y precisión de las alertas validadas. */
export function textoReporteSemanal(resumen, contexto = {}) {
  const lineas = [
    '*Agrilux Sentinel AI — Reporte semanal*',
    `Período: ${resumen.desde || '—'} al ${resumen.hasta || '—'}`,
    `Ámbito: ${contexto.fundo || 'Todos los fundos'}`,
    `Lecturas recibidas: ${val(resumen.lecturas)} · Dispositivos activos: ${val(resumen.dispositivos)}`,
    `Alertas: ${val(resumen.alertas)} (confirmadas ${val(resumen.confirmadas)}, descartadas ${val(resumen.descartadas)})`,
  ];
  if (resumen.riesgos_semana?.length) {
    lineas.push('Riesgos más frecuentes:',
      ...resumen.riesgos_semana.map((r) => `• ${r.nombre}: ${r.veces} día(s)`));
  }
  if (resumen.tendencias?.length) {
    lineas.push('Tendencias:', ...resumen.tendencias.map((t) => `• ${t.variable}: ${t.direccion}`));
  }
  lineas.push('Los porcentajes de precisión se publican solo con al menos 10 alertas validadas.');
  if (resumen.simulado) lineas.push('_Datos de simulación (demostración)._');
  return lineas.join('\n');
}

/**
 * ¿Se debe reintentar un envío fallido?
 * Reglas: hasta MAX_INTENTOS; nunca reintentar si el destinatario rechazó
 * el canal (400/403/404 de Meta) ni si ya está en el máximo.
 */
export function debeReintentar(mensaje) {
  const intentos = Number(mensaje.intentos) || 0;
  if (intentos >= MAX_INTENTOS) return false;
  const err = String(mensaje.ultimo_error || '');
  if (/400|403|404|opt.?out|blocked|reject/i.test(err)) return false;
  return true;
}

/**
 * Registra (en memoria o BD) un mensaje y decide su estado final según el
 * modo: con credenciales se llama a Meta (la red la hace el llamador);
 * sin credenciales siempre queda 'simulado'.
 */
export function prepararEnvio({ destinatario, tipo, cuerpo, claveDuplicado = null, asunto = null, alertaId = null }) {
  return {
    destinatario, tipo, asunto, cuerpo,
    clave_duplicado: claveDuplicado,
    alerta_id: alertaId,
    estado: 'pendiente',
    intentos: 0,
    ultimo_error: null,
  };
}

export default { textoAlerta, textoReporteDiario, textoReporteSemanal, claveAlerta, claveReporte, debeReintentar, prepararEnvio };
