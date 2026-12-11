/**
 * Filtro de unidades del reporte Hunter (pura, sin red).
 *
 * Pedido del 08/12/2026 (Ing. Carlos Perez): «Hunter sigue calculando todas
 * las unidades y demora mucho, no es necesario ese cálculo». El filtro se
 * aplica ANTES de consultar a Hunter, sobre el padrón de equipos, de modo que
 * solo se pide lo que el reporte va a mostrar.
 *
 * @param {Array<{equipo_id?: string, unidad?: string}>} unidades padrón Hunter
 * @param {{areaPorEquipo?: Map<string,string>, grupoPorEquipo?: Map<string,string>}} catalogos
 * @param {{unidad?: string, grupo?: string}|null} filtro unidad = equipo_id (o
 *   nombre de la unidad); grupo = grupo de Hunter o, en su defecto, el área.
 * @returns {Array} unidades que cumplen el filtro (todas si no hay filtro)
 */
export function filtrarUnidadesHunter(unidades = [], { areaPorEquipo = new Map(), grupoPorEquipo = new Map() } = {}, filtro = null) {
  if (!filtro) return unidades;
  const unidad = String(filtro.unidad || '').trim();
  const grupo = String(filtro.grupo || '').trim();
  if (!unidad && !grupo) return unidades;
  return unidades.filter((u) => {
    const id = String(u?.equipo_id ?? '');
    if (unidad && id !== unidad && String(u?.unidad || '') !== unidad) return false;
    if (grupo) {
      const asignado = grupoPorEquipo.get(u.equipo_id) || areaPorEquipo.get(u.equipo_id) || '';
      if (asignado !== grupo) return false;
    }
    return true;
  });
}
