import { normalizarDivision } from '../../../entities/geocerca/lib/agrotrackDivisiones.js';

export const METRICAS = [
  { id: 'duracion_segundos', label: 'Total en geocerca' },
  { id: 'apagado_segundos', label: 'Apagado' },
  { id: 'ralenti_segundos', label: 'Ralentí' },
  { id: 'viaje_segundos', label: 'Viajando' },
  { id: 'sin_reporte_segundos', label: 'Sin reporte' },
];

/**
 * Matriz de la tabla dinámica: filas = placa (con su área/grupo),
 * columnas = división o geocerca de campo, valor = horas de la métrica.
 *
 * Zonar solo reporta geocercas de división (Pamp, Pom1, Pom2, Sal-Sip) y no
 * las geocercas de los campos; Agrilux tiene las de campo. Para comparar con
 * Zonar se agrupan los campos en su división (`columnasMode: 'division'`);
 * cargar ambas juntas duplicaría la información, porque una división agrupa
 * varios campos. La geocerca de campo sigue disponible en el detalle.
 *
 * @param {Array} tabla        filas de agrotrack_tabla_geocercas_dia
 * @param {Object} infoPlaca   { placa: { area, grupo } }
 * @param {string} metrica     una de METRICAS[].id
 * @param {{columnasMode?: 'division'|'geocerca', divisionPorGeocerca?: Object}} opciones
 */
export function armarMatriz(tabla, infoPlaca = {}, metrica = 'duracion_segundos', {
  columnasMode = 'geocerca',
  divisionPorGeocerca = {},
} = {}) {
  const nombreColumna = (fila) => {
    const geocerca = String(fila?.geocerca || '').trim();
    if (columnasMode !== 'division') return geocerca;
    const division = divisionPorGeocerca[geocerca] ?? fila?.division;
    return normalizarDivision(division, geocerca) || geocerca;
  };

  const geocercas = [...new Set((tabla || []).map(nombreColumna))].sort((a, b) => a.localeCompare(b, 'es'));
  const porPlaca = new Map();
  for (const f of tabla || []) {
    const fila = porPlaca.get(f.placa) || {
      placa: f.placa,
      // Etiqueta visible: en Zonar es la placa; en Hunter (equipo_id) la unidad.
      unidad: infoPlaca[f.placa]?.unidad || '',
      area: infoPlaca[f.placa]?.area || '',
      grupo: infoPlaca[f.placa]?.grupo || '',
      valores: {},
      total: 0,
    };
    const seg = Number(f[metrica] || 0);
    const columna = nombreColumna(f);
    fila.valores[columna] = (fila.valores[columna] || 0) + seg;
    fila.total += seg;
    porPlaca.set(f.placa, fila);
  }
  const filas = [...porPlaca.values()].sort((a, b) =>
    (a.grupo || a.area || 'zzz').localeCompare(b.grupo || b.area || 'zzz', 'es')
    || a.placa.localeCompare(b.placa, 'es'));
  const totales = {};
  let totalGeneral = 0;
  for (const g of geocercas) {
    totales[g] = filas.reduce((s, f) => s + (f.valores[g] || 0), 0);
    totalGeneral += totales[g];
  }
  return { geocercas, filas, totales, totalGeneral };
}
