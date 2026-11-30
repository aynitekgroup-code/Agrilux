// Preparación del muestreo periódico de Hunter (cada ~2 minutos).
// Convierte la fotografía de unidades en posiciones listas para guardar en
// Agrilux. No inicia sesión, no consulta al proveedor y no escribe en la base:
// el identificador del punto pertenece exclusivamente a Hunter.

const TOLERANCIA_FUTURO_MS = 5 * 60 * 1000;

function texto(valor) {
  if (valor == null) return '';
  return String(valor).trim();
}

/**
 * @param {Array<Record<string, unknown>>} unidades fotografía normalizada
 * @param {{ ahora?: number }} opciones reloj de referencia (pruebas)
 * @returns {{ posiciones: Array<Record<string, unknown>>, sinFecha: number, total: number }}
 */
export function prepararMuestreoHunter(unidades, { ahora = Date.now() } = {}) {
  if (!Array.isArray(unidades)) {
    throw new Error('Muestreo Hunter inválido: se esperaba una lista de unidades.');
  }
  const posiciones = [];
  const vistos = new Set();
  let sinFecha = 0;
  for (const unidad of unidades) {
    if (!unidad || typeof unidad !== 'object' || Array.isArray(unidad)) continue;
    const equipoId = texto(unidad.equipo_id);
    const fecha = texto(unidad.fecha);
    const instante = fecha ? Date.parse(fecha) : NaN;
    // Sin fecha no hay punto; una fecha claramente futura indica reloj mal
    // calibrado y no debe entrar al histórico (se descarta con el mismo criterio
    // que una unidad sin reporte).
    if (!equipoId || !Number.isFinite(instante) || instante > ahora + TOLERANCIA_FUTURO_MS) {
      sinFecha++;
      continue;
    }
    // El punto es la tupla (equipo, fecha): dos lecturas del mismo instante no
    // se guardan dos veces.
    const puntoId = fecha;
    const clave = `${equipoId}|${puntoId}`;
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    posiciones.push({
      equipo_id: equipoId,
      punto_id: puntoId,
      unidad: texto(unidad.unidad) || null,
      fecha,
      latitud: unidad.latitud ?? null,
      longitud: unidad.longitud ?? null,
      velocidad_kmh: unidad.velocidad_kmh ?? null,
      ignicion: unidad.ignicion ?? null,
      direccion: unidad.direccion ?? null,
      grupo_id: unidad.grupo_id ?? null,
    });
  }
  return { posiciones, sinFecha, total: unidades.length };
}