import { horasEstadoDesdePuntos, serieEstados } from './zonarHorasEstado.js';

const DIA_SEGUNDOS = 86399;
export const MAX_TRAMO_COMPARABLE_SEG = 600;

/**
 * Cuánta parte del día está respaldada por instantes cercanos entre sí.
 * No prueba el estado real de cada segundo. Los extremos y huecos largos
 * siguen siendo desconocidos aunque el diagnóstico antiguo les asigne Stop.
 */
export function coberturaPuntosEstado(puntos, dia) {
  const inicio = Date.parse(`${dia}T00:00:00-05:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || !Number.isFinite(inicio)) {
    throw new Error('Día inválido.');
  }
  const fin = inicio + DIA_SEGUNDOS * 1000;
  const instantes = [...new Set(serieEstados(puntos)
    .map((f) => f.t).filter((t) => t >= inicio && t <= fin))].sort((a, b) => a - b);
  let tramoCorto = 0;
  let huecosLargos = 0;
  for (let i = 1; i < instantes.length; i += 1) {
    const segundos = (instantes[i] - instantes[i - 1]) / 1000;
    if (segundos <= MAX_TRAMO_COMPARABLE_SEG) tramoCorto += segundos;
    else huecosLargos += 1;
  }
  return {
    instantes: instantes.length,
    tramoCortoSeg: tramoCorto,
    noRespaldadoSeg: DIA_SEGUNDOS - tramoCorto,
    coberturaPct: Math.round(tramoCorto / DIA_SEGUNDOS * 1000) / 10,
    huecosLargos,
  };
}

/** Comparación transparente, no calibración contra el resultado oficial. */
export function compararEstadosZonar(puntos, dia, oficial) {
  const cobertura = coberturaPuntosEstado(puntos, dia);
  const calculado = horasEstadoDesdePuntos(puntos, dia);
  const valido = oficial && oficial.dia === dia
    && Number(oficial.total_segundos) === DIA_SEGUNDOS
    && ['stop', 'idle', 'drive'].every((k) => Number.isInteger(Number(oficial[`${k}_segundos`])))
    && ['stop', 'idle', 'drive'].reduce((s, k) => s + Number(oficial[`${k}_segundos`]), 0) === DIA_SEGUNDOS;
  const estados = {};
  for (const k of ['stop', 'idle', 'drive']) {
    const valor = valido ? Number(oficial[`${k}_segundos`]) : null;
    const estimado = calculado?.[k] ?? null;
    estados[k] = {
      oficial: valor,
      calculado: estimado,
      diferenciaSeg: valor == null || estimado == null ? null : estimado - valor,
      diferenciaPct: valor == null || valor === 0 || estimado == null
        ? null : Math.round(1000 * Math.abs(estimado - valor) / valor) / 10,
    };
  }
  const errorRedistribucionSeg = valido && calculado
    ? ['stop', 'idle', 'drive'].reduce((s, k) => s + Math.abs(estados[k].diferenciaSeg), 0) / 2
    : null;
  return {
    dia, cobertura, calculado, estados,
    oficialDisponible: !!valido,
    errorRedistribucionSeg,
    errorDelDiaPct: errorRedistribucionSeg == null ? null
      : Math.round(1000 * errorRedistribucionSeg / DIA_SEGUNDOS) / 10,
  };
}
