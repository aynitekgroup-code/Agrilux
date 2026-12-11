/**
 * Motor de riesgos agrícolas — Agrilux Sentinel AI
 * Fuente única: lo usan la Edge Function (cron), el navegador (dashboard) y
 * las pruebas. Puro ESM, sin dependencias ni APIs de Deno.
 *
 * IMPORTANTE: los umbrales son PROVISIONALES y deben ser aprobados por el
 * ing. Benjamín Rey antes de operar. No calculan probabilidades de
 * enfermedad, no diagnostican y no sustituyen una inspección profesional:
 * clasifican condiciones ambientales en bajo / moderado / alto / crítico.
 */

/** Niveles, de menor a mayor severidad. */
export const NIVELES = ['bajo', 'moderado', 'alto', 'critico'];

export const ETIQUETA_NIVEL = {
  bajo: 'Bajo', moderado: 'Moderado', alto: 'Alto', critico: 'Crítico',
  datos_insuficientes: 'Sin datos suficientes',
};

/** Máximo de minutos sin lecturas antes de declarar datos insuficientes. */
const ANTIGUEDAD_MAX_MIN = 90;
/** Hueco máximo admitido dentro de una racha de condición (2 intervalos de 15 min). */
const HUECO_MAX_MIN = 30;

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Entre dos valores, ¿se mantiene la condición? `op` es '<=' o '>='. */
const pasa = (valor, umbral, op) => (valor == null ? false
  : op === '<=' ? valor <= umbral : valor >= umbral);

/**
 * Definición de los 8 riesgos. `condicion(p, r)` evalúa una lectura `p` con
 * regla `r`; `factores(p, r)` lista qué variables la originan (para la
 * explicación); `accion` es la recomendación preventiva por defecto.
 * Sin pesticidas ni dosis: eso requiere protocolo agronómico validado.
 */
export const RIESGOS = [
  {
    clave: 'antracnosis', nombre: 'Antracnosis',
    descripcion: 'Condiciones favorables para Colletotrichum (humedad foliar alta con temperatura templada).',
    condicion: (p, r) => ((num(p.humedad_foliar) ?? num(p.humedad_relativa)) != null
      && pasa(num(p.humedad_foliar) ?? num(p.humedad_relativa), r.humedad_min, '>=')
      && pasa(num(p.temperatura_aire), r.temp_min, '>=') && pasa(num(p.temperatura_aire), r.temp_max, '<=')),
    factores: (p, r) => {
      const h = num(p.humedad_foliar) ?? num(p.humedad_relativa);
      const f = [];
      if (h != null) f.push({ variable: p.humedad_foliar != null ? 'Humedad foliar' : 'Humedad relativa', valor: h, umbral: r.humedad_min, operador: '>=' });
      if (num(p.temperatura_aire) != null) f.push({ variable: 'Temperatura del aire', valor: num(p.temperatura_aire), umbral: `${r.temp_min}–${r.temp_max} °C`, operador: 'en rango' });
      return f;
    },
    accion: 'Inspeccionar follaje y frutos; revisar saneamiento y evitar mojar el follaje de noche.',
  },
  {
    clave: 'phytophthora', nombre: 'Phytophthora',
    descripcion: 'Suelo saturado con temperatura de suelo apta para oomicetos.',
    condicion: (p, r) => pasa(num(p.humedad_suelo), r.suelo_min, '>=')
      && pasa(num(p.temperatura_suelo), r.temp_suelo_min, '>='),
    factores: (p, r) => [
      { variable: 'Humedad del suelo', valor: num(p.humedad_suelo), umbral: r.suelo_min, operador: '>=' },
      { variable: 'Temperatura del suelo', valor: num(p.temperatura_suelo), umbral: `≥ ${r.temp_suelo_min} °C`, operador: '>=' },
    ],
    accion: 'Revisar drenaje y evitar riegos prolongados; inspeccionar canopeo y collarete.',
  },
  {
    clave: 'trips', nombre: 'Trips',
    descripcion: 'Aire cálido y seco, condiciones favorables para trips.',
    condicion: (p, r) => pasa(num(p.temperatura_aire), r.temp_min, '>=')
      && pasa(num(p.humedad_relativa), r.humedad_max, '<='),
    factores: (p, r) => [
      { variable: 'Temperatura del aire', valor: num(p.temperatura_aire), umbral: `≥ ${r.temp_min} °C`, operador: '>=' },
      { variable: 'Humedad relativa', valor: num(p.humedad_relativa), umbral: `≤ ${r.humedad_max} %`, operador: '<=' },
    ],
    accion: 'Monitorear yemas y hojas nuevas con lupas; mantener cobertura vegetal entre líneas.',
  },
  {
    clave: 'acaros', nombre: 'Ácaros',
    descripcion: 'Calor extremo con humedad muy baja, favorable para ácaros.',
    condicion: (p, r) => pasa(num(p.temperatura_aire), r.temp_min, '>=')
      && pasa(num(p.humedad_relativa), r.humedad_max, '<='),
    factores: (p, r) => [
      { variable: 'Temperatura del aire', valor: num(p.temperatura_aire), umbral: `≥ ${r.temp_min} °C`, operador: '>=' },
      { variable: 'Humedad relativa', valor: num(p.humedad_relativa), umbral: `≤ ${r.humedad_max} %`, operador: '<=' },
    ],
    accion: 'Inspeccionar el envés de las hojas; evaluar manejo de acarificación con el agrónomo.',
  },
  {
    clave: 'estres_hidrico', nombre: 'Estrés hídrico',
    descripcion: 'Humedad de suelo baja de forma sostenida.',
    condicion: (p, r) => pasa(num(p.humedad_suelo), r.suelo_max, '<='),
    factores: (p, r) => [
      { variable: 'Humedad del suelo', valor: num(p.humedad_suelo), umbral: `≤ ${r.suelo_max} %`, operador: '<=' },
    ],
    accion: 'Verificar programación de riego y calibración del sensor; medir humedad con método de referencia.',
  },
  {
    clave: 'estres_termico', nombre: 'Estrés térmico',
    descripcion: 'Temperatura del aire fuera del rango apto para palta Hass.',
    condicion: (p, r) => pasa(num(p.temperatura_aire), r.temp_alta, '>=')
      || (pasa(num(p.temperatura_aire), r.temp_baja, '<=') && num(p.temperatura_aire) != null),
    factores: (p, r) => [{
      variable: 'Temperatura del aire',
      valor: num(p.temperatura_aire),
      umbral: num(p.temperatura_aire) != null && num(p.temperatura_aire) >= r.temp_alta
        ? `≥ ${r.temp_alta} °C` : `≤ ${r.temp_baja} °C`,
      operador: num(p.temperatura_aire) != null && num(p.temperatura_aire) >= r.temp_alta ? '>=' : '<=',
    }],
    accion: 'Revisar sombra y manejo térmico; verificar calibración del sensor de temperatura.',
  },
  {
    clave: 'exceso_riego', nombre: 'Exceso de riego',
    descripcion: 'Suelo saturado de forma sostenida.',
    condicion: (p, r) => pasa(num(p.humedad_suelo), r.suelo_min, '>='),
    factores: (p, r) => [
      { variable: 'Humedad del suelo', valor: num(p.humedad_suelo), umbral: `≥ ${r.suelo_min} %`, operador: '>=' },
    ],
    accion: 'Revisar tiempo de riego programado y drenaje; confirmar con sensor de referencia.',
  },
  {
    clave: 'hongo_favorable', nombre: 'Condiciones favorables para hongos',
    descripcion: 'Humedad relativa muy alta de forma prolongada con temperatura templada.',
    condicion: (p, r) => pasa(num(p.humedad_relativa), r.humedad_min, '>=')
      && pasa(num(p.temperatura_aire), r.temp_min, '>=')
      && pasa(num(p.temperatura_aire), r.temp_max, '<='),
    factores: (p, r) => [
      { variable: 'Humedad relativa', valor: num(p.humedad_relativa), umbral: `≥ ${r.humedad_min} %`, operador: '>=' },
      { variable: 'Temperatura del aire', valor: num(p.temperatura_aire), umbral: `${r.temp_min}–${r.temp_max} °C`, operador: 'en rango' },
    ],
    accion: 'Ventilar el canopeo, revisar riego nocturno y programar inspección preventiva.',
  },
];

/** Umbrales provisionales por defecto (pendientes de aprobación). */
export const REGLAS_POR_DEFECTO = {
  antracnosis: { humedad_min: 85, temp_min: 22, temp_max: 30, duracion_alta_min: 240, duracion_critica_min: 720 },
  phytophthora: { suelo_min: 80, temp_suelo_min: 18, duracion_alta_min: 480, duracion_critica_min: 1440 },
  trips: { temp_min: 27, humedad_max: 55, duracion_alta_min: 480, duracion_critica_min: 1440 },
  acaros: { temp_min: 30, humedad_max: 45, duracion_alta_min: 720, duracion_critica_min: 2160 },
  estres_hidrico: { suelo_max: 25, duracion_alta_min: 240, duracion_critica_min: 720 },
  estres_termico: { temp_alta: 35, temp_baja: 10, duracion_alta_min: 60, duracion_critica_min: 240 },
  exceso_riego: { suelo_min: 85, duracion_alta_min: 120, duracion_critica_min: 360 },
  hongo_favorable: { humedad_min: 90, temp_min: 18, temp_max: 28, duracion_alta_min: 360, duracion_critica_min: 1080 },
};

/** Une reglas guardadas (BD) sobre los defectos, validando números. */
export function combinarReglas(reglasGuardadas = {}) {
  const salida = {};
  for (const meta of RIESGOS) {
    const defecto = REGLAS_POR_DEFECTO[meta.clave] || {};
    const guardada = reglasGuardadas[meta.clave] || {};
    const r = { ...defecto };
    for (const [k, v] of Object.entries(guardada)) {
      if (Number.isFinite(Number(v))) r[k] = Number(v);
    }
    salida[meta.clave] = r;
  }
  return salida;
}

const ordenNivel = Object.fromEntries(NIVELES.map((n, i) => [n, i]));

/**
 * Tendencia de una variable en las últimas `ventanaMin` comparando la primera
 * mitad con la segunda: 'sube' | 'baja' | 'estable' | null (sin datos).
 */
export function tendencia(lecturas, clave, ventanaMin = 360, ahora = Date.now()) {
  const desde = ahora - ventanaMin * 60000;
  const v = lecturas.filter((l) => Date.parse(l.fecha) >= desde && num(l[clave]) != null);
  if (v.length < 4) return null;
  const mitad = Math.floor(v.length / 2);
  const a = v.slice(0, mitad), b = v.slice(mitad);
  const media = (xs) => xs.reduce((s, x) => s + num(x[clave]), 0) / xs.length;
  const diff = media(b) - media(a);
  const tolerancia = clave.includes('temp') ? 1.5 : 3;
  if (diff > tolerancia) return 'sube';
  if (diff < -tolerancia) return 'baja';
  return 'estable';
}

/**
 * Duración (min) de la racha activa que termina en la lectura más reciente.
 * Admite huecos de hasta HUECO_MAX_MIN entre lecturas.
 */
function duracionRacha(lecturasOrdenadas, condicion, regla) {
  let inicio = null;
  let anterior = null;
  for (let i = lecturasOrdenadas.length - 1; i >= 0; i -= 1) {
    const p = lecturasOrdenadas[i];
    if (!condicion(p, regla)) break;
    const t = Date.parse(p.fecha);
    if (anterior != null && anterior - t > HUECO_MAX_MIN * 60000) break;
    inicio = t;
    anterior = t;
  }
  if (inicio == null) return 0;
  const ultima = Date.parse(lecturasOrdenadas.at(-1).fecha);
  return Math.max(0, Math.round((ultima - inicio) / 60000));
}

/**
 * Evalúa los 8 riesgos sobre una serie de lecturas de UN dispositivo.
 *
 * @param {Array<{fecha: string, ...}>} lecturas serie cronológica (cualquier orden)
 * @param {object} [reglasGuardadas] reglas por clave desde la BD
 * @param {number} [ahora] instante de evaluación (para pruebas)
 * @returns {{estado: string, nivel: string, riesgos: Array, motivo?: string, resumen: string}}
 *   estado: 'ok' | 'datos_insuficientes'
 *   nivel: máximo entre riesgos activos, o 'bajo' si no hay ninguno.
 */
export function evaluarRiesgos(lecturas, reglasGuardadas = {}, ahora = Date.now()) {
  const filas = (Array.isArray(lecturas) ? lecturas : [])
    .filter((l) => Number.isFinite(Date.parse(l.fecha)))
    .sort((a, b) => Date.parse(a.fecha) - Date.parse(b.fecha));
  const ultima = filas.at(-1);
  if (!ultima || ahora - Date.parse(ultima.fecha) > ANTIGUEDAD_MAX_MIN * 60000) {
    return {
      estado: 'datos_insuficientes', nivel: 'datos_insuficientes', riesgos: [],
      motivo: 'Faltan lecturas recientes del dispositivo.',
      resumen: 'Sin datos suficientes para evaluar riesgos.',
    };
  }
  const reglas = combinarReglas(reglasGuardadas);
  const resultados = RIESGOS.map((meta) => {
    const r = reglas[meta.clave];
    const condicionActiva = meta.condicion(ultima, r);
    const duracion = duracionRacha(filas, meta.condicion, r);
    let nivel = 'bajo';
    if (condicionActiva) {
      if (duracion >= r.duracion_critica_min) nivel = 'critico';
      else if (duracion >= r.duracion_alta_min) nivel = 'alto';
      else nivel = 'moderado';
    }
    // Factores solo explican cuando hay condición; si no, se queda vacío.
    const factores = condicionActiva ? meta.factores(ultima, r) : [];
    return {
      clave: meta.clave, nombre: meta.nombre, descripcion: meta.descripcion,
      nivel, condicion: condicionActiva, duracion_min: duracion,
      factores, accion: meta.accion,
      tendencia: tendencia(filas, meta.clave === 'estres_hidrico' || meta.clave === 'exceso_riego'
        || meta.clave === 'phytophthora' ? 'humedad_suelo'
        : meta.clave === 'trips' || meta.clave === 'acaros' || meta.clave === 'hongo_favorable'
          ? 'humedad_relativa' : 'temperatura_aire', 360, ahora),
      regla: r,
    };
  });
  const activos = resultados.filter((x) => x.nivel !== 'bajo');
  const nivel = activos.length
    ? activos.reduce((max, x) => (ordenNivel[x.nivel] > ordenNivel[max] ? x.nivel : max), 'bajo')
    : 'bajo';
  const resumen = activos.length
    ? `${activos.length} condición(es) activa(s); mayor nivel: ${ETIQUETA_NIVEL[nivel]} (${activos
      .filter((x) => x.nivel === nivel).map((x) => x.nombre).join(', ')}).`
    : 'Sin condiciones de riesgo activas en la lectura reciente.';
  return { estado: 'ok', nivel, riesgos: resultados, resumen };
}

/**
 * Estado del dispositivo: conexión y batería (para el dashboard y alertas).
 * @param {{fecha?: string, bateria_v?: number}} ultima última lectura o null
 * @param {{intervalo_min?: number, activo?: boolean}} [dispositivo]
 */
export function estadoDispositivo(ultima, dispositivo = {}, ahora = Date.now()) {
  const intervalo = Number(dispositivo.intervalo_min) > 0 ? Number(dispositivo.intervalo_min) : 15;
  if (!ultima || !Number.isFinite(Date.parse(ultima.fecha))) {
    return { conexion: 'sin_datos', bateria: 'sin_datos', mensaje: 'Sin lecturas registradas.' };
  }
  const antiguedadMin = Math.round((ahora - Date.parse(ultima.fecha)) / 60000);
  const umbral = Math.max(3 * intervalo, 45);
  const conexion = antiguedadMin <= umbral ? 'conectado'
    : antiguedadMin <= umbral * 4 ? 'sin_reporte' : 'desconectado';
  const b = num(ultima.bateria_v);
  const bateria = b == null ? 'sin_datos' : b <= 3.4 ? 'critica' : b <= 3.6 ? 'baja' : 'ok';
  return { conexion, bateria, bateria_v: b, antiguedad_min: antiguedadMin, umbral_min: umbral };
}

/**
 * Alertas de dispositivo (batería / desconexión) generadas desde la última
 * lectura. No son riesgos agrícolas: son avisos operativos.
 */
export function alertasDispositivo(ultima, dispositivo = {}, ahora = Date.now()) {
  const e = estadoDispositivo(ultima, dispositivo, ahora);
  const salida = [];
  if (e.bateria === 'critica') salida.push({ tipo: 'bateria_baja', nivel: 'alto', mensaje: `Batería crítica (${e.bateria_v} V). Reemplargar o revisar la estación.` });
  else if (e.bateria === 'baja') salida.push({ tipo: 'bateria_baja', nivel: 'moderado', mensaje: `Batería baja (${e.bateria_v} V). Planificar mantenimiento.` });
  if (e.conexion === 'desconectado') salida.push({ tipo: 'desconexion', nivel: 'alto', mensaje: `Sin reportes desde hace ${e.antiguedad_min} min. Verificar energía y conectividad.` });
  else if (e.conexion === 'sin_reporte') salida.push({ tipo: 'desconexion', nivel: 'moderado', mensaje: `Sin reportes desde hace ${e.antiguedad_min} min.` });
  return salida;
}

export default evaluarRiesgos;
