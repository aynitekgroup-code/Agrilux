/**
 * src/features/agrotrack-fleet/lib/hunterAuditoriaPuro.js
 * Lógica pura de la auditoría «oficial Hunter vs cálculo GPS».
 *
 * La RPC `agrotrack_hunter_auditoria_flota` entrega los segundos oficiales y
 * calculados; aquí solo se derivan diferencias, porcentajes y la lectura.
 * No hay red, para poder probarlo con `node --test`.
 *
 * Reglas:
 *   * un resumen de duración cero o inconsistente no acredita oficial (null);
 *   * la diferencia porcentual usa el oficial como denominador y es «—» si es 0;
 *   * el error del día es la mitad de la suma de las diferencias absolutas,
 *     igual que en la auditoría de Zonar;
 *   * los huecos no se reparten ni se convierten en Stop.
 */

export const DIA_SEGUNDOS = 86399;

const num = (v) => (v == null || v === '' ? null : Number(v));

/** Columnas del RPC: [clave, campo oficial, campo calculado]. */
export const CAMPOS_AUDITORIA = [
  ['stop', 'of_stop', 'calc_stop'],
  ['idle', 'of_idle', 'calc_idle'],
  ['drive', 'of_drive', 'calc_drive'],
];

/**
 * Deriva la comparación de una fila del RPC.
 * @param {object} fila fila de `agrotrack_hunter_auditoria_flota`
 * @returns {{equipoId:string, unidad:string, area:string, tieneResumen:boolean,
 *   valido:boolean, estados:object, cobertura:object,
 *   errorRedistribucionSeg:number|null, errorDelDiaPct:number|null}}
 */
export function compararFilaAuditoriaHunter(fila) {
  if (!fila || fila.equipo_id == null) throw new Error('Fila de auditoría sin equipo.');
  const valido = fila.resumen_valido === true;
  const estados = {};
  for (const [clave, campoOficial, campoCalculado] of CAMPOS_AUDITORIA) {
    const oficial = valido ? num(fila[campoOficial]) : null;
    const calculado = num(fila[campoCalculado]);
    const diferenciaSeg = oficial == null || calculado == null ? null : calculado - oficial;
    const diferenciaPct = oficial == null || calculado == null || oficial === 0
      ? null
      : Math.round((1000 * Math.abs(calculado - oficial)) / oficial) / 10;
    estados[clave] = { oficial, calculado, diferenciaSeg, diferenciaPct };
  }
  const errorRedistribucionSeg = valido
    ? CAMPOS_AUDITORIA.reduce((suma, [clave]) => suma + Math.abs(estados[clave].diferenciaSeg), 0) / 2
    : null;
  const errorDelDiaPct = errorRedistribucionSeg == null
    ? null
    : Math.round((1000 * errorRedistribucionSeg) / DIA_SEGUNDOS) / 10;

  const observado = num(fila.observado_seg) || 0;
  const coberturaPct = num(fila.cobertura_pct);
  return {
    equipoId: String(fila.equipo_id),
    unidad: fila.unidad || String(fila.equipo_id),
    area: fila.area || '',
    tieneResumen: fila.tiene_resumen === true,
    valido,
    estados,
    cobertura: {
      puntos: num(fila.puntos) || 0,
      tramoCortoSeg: observado,
      noRespaldadoSeg: Math.max(0, DIA_SEGUNDOS - observado),
      huecosLargos: num(fila.huecos_largos) || 0,
      coberturaPct: coberturaPct == null
        ? Math.round((1000 * observado) / DIA_SEGUNDOS) / 10
        : coberturaPct,
    },
    errorRedistribucionSeg,
    errorDelDiaPct,
  };
}

/** Texto de la columna «Lectura»; no inventa estados. */
export function lecturaAuditoriaHunter(fila) {
  if (!fila?.tieneResumen) return 'Sin cierre oficial Hunter';
  if (!fila.valido) return 'Resumen de duración cero o inconsistente';
  if (!fila.cobertura.puntos) return 'Sin posiciones guardadas';
  if (fila.cobertura.puntos < 2) return 'Un solo punto: no hay tramos';
  if (fila.cobertura.noRespaldadoSeg > 0) return 'Incluye huecos sin respaldo';
  return 'Comparación disponible';
}

/**
 * Un estado solo se muestra calculado si hay al menos un tramo de 10 min o
 * menos. Sin tramos, 0 s sería una medición falsa: se devuelve «—».
 */
export function estadoVisibleAuditoria(fila, estado) {
  if (!estado) return estado;
  if (fila?.cobertura?.tramoCortoSeg > 0) return estado;
  return { ...estado, calculado: null, diferenciaSeg: null, diferenciaPct: null };
}
