/**
 * Conversión de tramos estimados de Hunter a visitas, con la MISMA forma que
 * `agrotrack_visitas_dia_flota` (placa, geocerca, entrada, salida, duración y
 * desglose apagado / ralentí / viaje). Funciones puras: no tocan la red.
 *
 * Diferencias con Zonar, explícitas:
 *   - el estado del tramo es el del punto final (igual que el motor de Zonar);
 *   - «encendido / detenido» y «movimiento lento» van juntos en ralentí, como
 *     Zonar (encendido y no viajando);
 *   - el tiempo fuera de toda geocerca no es una visita: no se inventa geocerca.
 */

const ESTADO_COLUMNA = {
  apagado: 'apagado_segundos',
  detenido: 'ralenti_segundos',
  ralenti: 'ralenti_segundos',
  movimiento: 'viaje_segundos',
};

/** Convierte los tramos de una estimación en visitas contiguas por geocerca. */
export function visitasDesdeEstimacion(estimacion, { placa, unidad = '', area = '' } = {}) {
  const visitas = [];
  let actual = null;
  for (const t of estimacion?.intervalos || []) {
    // Los tramos «fuera de geocerca» y la hipótesis de apagado no son visitas.
    if (!t.geocerca_id || t.hipotesis || !t.estado) continue;
    const contigua = actual
      && actual.geocerca_id === t.geocerca_id
      && Date.parse(actual.salida) === Date.parse(t.inicio);
    if (!contigua) {
      actual = {
        placa: String(placa || ''), unidad, area,
        geocerca: t.geocerca, geocerca_id: t.geocerca_id,
        entrada: t.inicio, salida: t.fin, duracion_segundos: 0,
        apagado_segundos: 0, ralenti_segundos: 0, viaje_segundos: 0,
        puntos: 0, continua_dia_anterior: false,
      };
      visitas.push(actual);
    }
    actual.salida = t.fin;
    actual.duracion_segundos += t.segundos;
    actual[ESTADO_COLUMNA[t.estado] || 'ralenti_segundos'] += t.segundos;
    actual.puntos += 1;
  }
  return visitas;
}

/** Tabla dinámica (placa x geocerca) a partir de las visitas. */
export function tablaDesdeVisitas(visitas) {
  const porPar = new Map();
  for (const v of visitas || []) {
    const placa = String(v?.placa || '').trim();
    const geocerca = String(v?.geocerca || '').trim();
    if (!placa || !geocerca) continue;
    const clave = `${placa}|${geocerca}`;
    const fila = porPar.get(clave) || {
      placa, geocerca, visitas: 0, duracion_segundos: 0,
      apagado_segundos: 0, ralenti_segundos: 0, viaje_segundos: 0,
      puntos: 0, primera_visita: null, ultima_visita: null,
    };
    fila.visitas += 1;
    fila.duracion_segundos += Number(v.duracion_segundos || 0);
    fila.apagado_segundos += Number(v.apagado_segundos || 0);
    fila.ralenti_segundos += Number(v.ralenti_segundos || 0);
    fila.viaje_segundos += Number(v.viaje_segundos || 0);
    fila.puntos += Number(v.puntos || 0);
    if (!fila.primera_visita || v.entrada < fila.primera_visita) fila.primera_visita = v.entrada;
    if (!fila.ultima_visita || v.salida > fila.ultima_visita) fila.ultima_visita = v.salida;
    porPar.set(clave, fila);
  }
  return [...porPar.values()];
}