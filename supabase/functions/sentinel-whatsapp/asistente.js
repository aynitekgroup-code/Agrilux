/**
 * Asistente conversacional — Agrilux Sentinel AI
 * Módulo puro: decide la intención del mensaje y arma la respuesta SOLO con
 * datos que recibe de la base (nunca inventa). Distingue tres orígenes:
 *   medido      → lectura de un sensor
 *   estimado    → agregado calculado a partir de lecturas (promedio, máximo)
 *   recomendado → sugerencia preventiva del motor de reglas
 * No recomienda productos ni dosis: eso requiere protocolo validado.
 */

export const INTENCIONES = [
  'saludo', 'estado', 'alertas', 'dispositivos', 'bateria', 'riego',
  'confirmar_alerta', 'descartar_alerta', 'observacion', 'ayuda', 'desconocida',
];

/** Detecta la intención con palabras clave en español (sin IA). */
export function detectarIntencion(texto) {
  const t = String(texto || '').trim().toLowerCase();
  if (!t) return { intencion: 'desconocida', argumento: null };
  if (/^(hola|buenas|buenos dias|buenas tardes|buenas noches|hey)/.test(t)) return { intencion: 'saludo', argumento: null };
  if (/\bayuda\b|\bque puedo\b|menu|menú/.test(t)) return { intencion: 'ayuda', argumento: null };
  if (/\bconfirm[oae]\b|\bconfirmar\b/.test(t)) return { intencion: 'confirmar_alerta', argumento: extraerClave(t) };
  if (/\bdescarto\b|\bdescartar\b|falsa alarma/.test(t)) return { intencion: 'descartar_alerta', argumento: extraerClave(t) };
  if (/observacion|observación|anoto|reporto|reportar/.test(t)) return { intencion: 'observacion', argumento: t };
  if (/bateria|batería|pila/.test(t)) return { intencion: 'bateria', argumento: null };
  if (/dispositivo|sensor|estacion|estación|conexion|conexión|conectado/.test(t)) return { intencion: 'dispositivos', argumento: null };
  if (/alerta|riesgo|peligro/.test(t)) return { intencion: 'alertas', argumento: null };
  if (/riego|riego programado|humedad del suelo/.test(t)) return { intencion: 'riego', argumento: null };
  if (/como estamos|cómo estamos|estado|resumen|que hay|qué hay|general/.test(t)) return { intencion: 'estado', argumento: null };
  return { intencion: 'desconocida', argumento: null };
}

/** Extrae la clave de una alerta mencionada (p. ej. "antracnosis" o "alerta 12"). */
function extraerClave(t) {
  const m = t.match(/alerta\s*(\d+)/);
  if (m) return `id:${m[1]}`;
  for (const nombre of ['antracnosis', 'phytophthora', 'trips', 'ácaros', 'acaros',
    'estrés hídrico', 'estres hidrico', 'estrés térmico', 'estres termico',
    'exceso de riego', 'hongos', 'batería', 'bateria', 'desconexión', 'desconexion']) {
    if (t.includes(nombre)) return nombre;
  }
  // Si el usuario nombró algo que no coincide con ninguna alerta conocida,
  // devolvemos el texto residual para que la búsqueda falle y se declare.
  const residual = t.replace(/(confirm[oae]|descart[ae]|alerta\s*\d*|la|el|los|las)\b/g, '').trim();
  return residual || null;
}

/** Agregados marcados como estimados (promedio/máximo de lecturas). */
export function agregar(lecturas, campo) {
  const v = lecturas.map((l) => l[campo]).filter((x) => typeof x === 'number' && Number.isFinite(x));
  if (!v.length) return null;
  return {
    promedio: +(v.reduce((s, x) => s + x, 0) / v.length).toFixed(1),
    minimo: Math.min(...v),
    maximo: Math.max(...v),
    muestras: v.length,
  };
}

const con = (origen, texto) => `[${origen}] ${texto}`;

/**
 * Responde a un mensaje con los datos ya cargados por la base.
 * @param {string} texto mensaje entrante
 * @param {object} datos { fundo, ultimaLectura, lecturasHoy, alertas, dispositivos, reglas }
 * @returns {{intencion: string, texto: string, datos: object|null}}
 */
export function responder(texto, datos = {}) {
  const { intencion, argumento } = detectarIntencion(texto);
  const fundo = datos.fundo || 'su fundo';
  const L = datos.ultimaLectura || null;

  switch (intencion) {
    case 'saludo':
      return { intencion, texto: 'Hola, soy el asistente de Agrilux Sentinel AI. Escriba *estado*, *alertas*, *dispositivos*, *batería* o *ayuda*.', datos: null };

    case 'ayuda':
      return { intencion, texto: [
        'Puede consultarme:',
        '• *estado* — cómo está el fundo ahora',
        '• *alertas* — riesgos activos y su nivel',
        '• *dispositivos* — qué estaciones reportan',
        '• *batería* — voltaje y autonomía',
        '• *riego* — humedad del suelo y recomendación',
        '• *confirmar* / *descartar* + nombre del riesgo — validar una alerta',
        '• cualquier observación de campo, empiece con *observación:*',
      ].join('\n'), datos: null };

    case 'estado': {
      if (!L) return { intencion, texto: 'No tengo lecturas recientes para mostrar el estado. [Sin datos]', datos: null };
      const lineas = [
        `Estado de ${fundo} (${con('medido', 'última lectura')} de ${new Date(L.fecha).toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' })}):`,
        `• Temperatura del aire: ${L.temperatura_aire ?? '—'} °C`,
        `• Humedad relativa: ${L.humedad_relativa ?? '—'} %`,
        `• Humedad del suelo: ${L.humedad_suelo ?? '—'} %`,
        `• Batería: ${L.bateria_v ?? '—'} V`,
      ];
      const riesgo = datos.riesgoActual;
      if (riesgo && riesgo.nivel !== 'bajo') {
        lineas.push(con('recomendado', `Riesgo mayor: ${riesgo.nombre} (${riesgo.nivel}). ${riesgo.accion || ''}`));
      } else {
        lineas.push('Sin condiciones de riesgo activas en la lectura reciente.');
      }
      return { intencion, texto: lineas.join('\n'), datos: { lectura: L } };
    }

    case 'alertas': {
      const activas = (datos.alertas || []).filter((a) => !a.validacion || a.validacion === 'pendiente');
      if (!activas.length) return { intencion, texto: 'No hay alertas pendientes en este momento.', datos: { alertas: [] } };
      const lineas = [`Hay ${activas.length} alerta(s) pendiente(s) en ${fundo}:`];
      for (const a of activas.slice(0, 10)) {
        lineas.push(`• ${a.nombre || a.riesgo} — ${a.nivel}${a.duracion_min != null ? ` (${a.duracion_min} min)` : ''}`);
      }
      lineas.push('Responda *confirmar* o *descartar* con el nombre del riesgo para validarla.');
      return { intencion, texto: lineas.join('\n'), datos: { alertas: activas } };
    }

    case 'dispositivos': {
      const disps = datos.dispositivos || [];
      if (!disps.length) return { intencion, texto: 'No hay dispositivos registrados en su empresa.', datos: { dispositivos: [] } };
      const lineas = [`Dispositivos de ${fundo}:`];
      for (const d of disps.slice(0, 10)) {
        lineas.push(`• ${d.nombre || d.id} — ${d.conexion || '—'} · batería ${d.bateria_v ?? '—'} V${d.ultima_lectura ? ` · última ${new Date(d.ultima_lectura).toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' })}` : ''}`);
      }
      return { intencion, texto: lineas.join('\n'), datos: { dispositivos: disps } };
    }

    case 'bateria': {
      const disps = datos.dispositivos || [];
      if (!disps.length) return { intencion, texto: 'Sin dispositivos para reportar batería.', datos: null };
      const lineas = ['Baterías [medido]:', ...disps.slice(0, 10).map((d) =>
        `• ${d.nombre || d.id}: ${d.bateria_v ?? '—'} V${d.bateria_v != null && d.bateria_v <= 3.4 ? ' (crítica, reemplazar)' : d.bateria_v != null && d.bateria_v <= 3.6 ? ' (baja)' : ''}`)];
      return { intencion, texto: lineas.join('\n'), datos: { dispositivos: disps } };
    }

    case 'riego': {
      const ag = agregar(datos.lecturasHoy || [], 'humedad_suelo');
      const lineas = [];
      if (ag) {
        lineas.push(`Humedad del suelo hoy [estimado sobre ${ag.muestras} lecturas]: promedio ${ag.promedio} %, mínimo ${ag.minimo} %, máximo ${ag.maximo} %.`);
      } else if (L) {
        lineas.push(`Humedad del suelo [medido]: ${L.humedad_suelo ?? '—'} %.`);
      } else {
        lineas.push('Sin lecturas de humedad de suelo. [Sin datos]');
      }
      const regla = (datos.reglas || {}).estres_hidrico;
      const umbral = regla?.suelo_max ?? 25;
      if (ag && ag.promedio <= umbral) {
        lineas.push(con('recomendado', `Por debajo del umbral configurado (≤ ${umbral} %): verificar la programación de riego y la calibración del sensor. No indico dosis ni productos: eso lo define su agrónomo.`));
      } else {
        lineas.push(con('recomendado', 'Sin indicio de estrés hídrico por humedad de suelo en las lecturas de hoy.'));
      }
      return { intencion, texto: lineas.join('\n'), datos: { humedad_suelo: ag } };
    }

    case 'confirmar_alerta':
    case 'descartar_alerta': {
      const alerta = buscarAlerta(datos.alertas || [], argumento);
      if (!alerta) {
        return { intencion, texto: 'No encontré esa alerta pendiente. Escriba *alertas* para ver la lista.', datos: null };
      }
      return {
        intencion,
        texto: intencion === 'confirmar_alerta'
          ? `Registrada su confirmación de la alerta *${alerta.nombre || alerta.riesgo}* (${alerta.nivel}). Un agrónomo revisará el caso. [Acción registrada en el historial]`
          : `Registrado el descarte de la alerta *${alerta.nombre || alerta.riesgo}* (${alerta.nivel}) como falsa alarma. [Acción registrada en el historial]`,
        datos: { alerta, accion: intencion === 'confirmar_alerta' ? 'confirmar' : 'descartar' },
      };
    }

    case 'observacion':
      return {
        intencion,
        texto: 'Observación registrada en el historial de campo. [Se guardó con su número y la fecha]',
        datos: { observacion: texto },
      };

    default:
      return {
        intencion,
        texto: 'No estoy seguro de qué necesita. Escriba *ayuda* para ver lo que puedo consultarle. [Sin datos suficientes para responder]',
        datos: null,
      };
  }
}

function buscarAlerta(alertas, argumento) {
  if (!argumento) return alertas.find((a) => !a.validacion || a.validacion === 'pendiente') || null;
  if (argumento.startsWith('id:')) {
    const id = argumento.slice(3);
    return alertas.find((a) => String(a.id) === id) || null;
  }
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const clave = norm(argumento);
  return alertas.find((a) => norm(a.riesgo || a.nombre).includes(clave)
    || norm(a.nombre || '').includes(clave)) || null;
}

export default { detectarIntencion, responder, agregar };
