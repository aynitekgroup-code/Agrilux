import { listarGeocercas } from './agrotrackGeocercas';
import { supabase } from './supabase';
import {
  eventosExceso, resumenVelocidades, UMBRAL_VELOCIDAD_DEFECTO, LIMITE_DIAS_VELOCIDADES,
} from './hunterVelocidadesCore';

export { eventosExceso, resumenVelocidades, UMBRAL_VELOCIDAD_DEFECTO, LIMITE_DIAS_VELOCIDADES };

/**
 * Reporte de velocidades de Hunter (equivalente al de Zonar: Rendimiento del
 * Vehículo > Velocidades). Usa la velocidad que ya devuelve cada punto de
 * Hunter (`velocidad` en km/h); no se calcula por distancia/tiempo.
 *
 * Un "exceso" es un tramo de puntos consecutivos por encima del umbral. Se
 * agrupa en un evento con inicio, fin, velocidad máxima y duración.
 */

const ms = (iso) => Date.parse(iso || '');

function dentroAnillo(x, y, anillo) {
  if (!Array.isArray(anillo) || anillo.length < 4) return false;
  let dentro = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i], [xj, yj] = anillo[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}
function contiene(geometria, lat, lon) {
  const p = (poligono) => Array.isArray(poligono) && dentroAnillo(lon, lat, poligono[0]) && !poligono.slice(1).some((a) => dentroAnillo(lon, lat, a));
  if (geometria?.type === 'Polygon') return p(geometria.coordinates);
  if (geometria?.type === 'MultiPolygon') return geometria.coordinates.some(p);
  return false;
}

/** Consulta Hunter por unidad y día, y devuelve el resumen por equipo. */
export async function leerVelocidadesHunter(empresaId, {
  desde, hasta, equipo = '', umbral = UMBRAL_VELOCIDAD_DEFECTO, soloExcesos = false, onProgreso = () => {}, cancelado = () => false,
} = {}) {
  if (!empresaId || !desde || !hasta) return { filas: [], errores: [] };
  const [{ data: unidades, error }, geocercas] = await Promise.all([
    supabase.from('agrotrack_hunter_estado_vivo').select('equipo_id,unidad').eq('empresa_id', empresaId).order('unidad').limit(1000),
    listarGeocercas(empresaId),
  ]);
  if (error) throw new Error('No se pudo cargar el padrón Hunter.');
  const lista = (unidades || []).filter((u) => !equipo || String(u.equipo_id) === String(equipo));
  const validas = (geocercas || []).filter((g) => ['Polygon', 'MultiPolygon'].includes(g.geometria?.type));
  const dias = [...new Set([desde.slice(0, 10), hasta.slice(0, 10)])];
  const tareas = [];
  for (const dia of dias) for (const u of lista) tareas.push({ dia, unidad: u });
  const filas = [];
  const errores = [];
  let hechas = 0;
  let siguiente = 0;
  const total = tareas.length;
  onProgreso(0, total, '');
  const geocercaDe = (lat, lon) => {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    const g = validas.find((x) => contiene(x.geometria, lat, lon));
    return g?.nombre || null;
  };
  async function trabajador() {
    while (!cancelado()) {
      const indice = siguiente++;
      if (indice >= total) return;
      const { dia, unidad } = tareas[indice];
      try {
        const { data, error: fallo } = await supabase.functions.invoke('hunter-recorrido', { body: { equipo: unidad.equipo_id, dia, soloPuntos: true } });
        if (fallo) throw fallo;
        const puntos = (data?.recorrido?.data || [])
          .map((p) => ({
            fecha: `${p.fecha}T${p.hora}-05:00`,
            latitud: p.latitud == null ? null : Number(p.latitud),
            longitud: p.longitud == null ? null : Number(p.longitud),
            velocidad: Number(p.velocidad),
            direccion: p.domicilio || '',
          }))
          .filter((p) => Number.isFinite(ms(p.fecha)) && ms(p.fecha) >= ms(desde) && ms(p.fecha) <= ms(hasta));
        const resumen = resumenVelocidades(puntos, umbral);
        if (resumen.velocidad_max == null && soloExcesos) continue;
        if (resumen.eventos === 0 && soloExcesos) continue;
        const eventos = resumen.detalle.map((e) => ({ ...e, geocerca: e.geocerca || geocercaDe(e.latitud, e.longitud) }));
        const maximo = resumen.velocidad_max;
        const eventoMax = eventos.find((e) => e.velocidad_max === maximo) || null;
        filas.push({
          equipo_id: unidad.equipo_id,
          placa: unidad.equipo_id,
          unidad: unidad.unidad || unidad.equipo_id,
          dia,
          velocidad_max: maximo,
          velocidad_promedio_movimiento: resumen.velocidad_promedio_movimiento,
          eventos: resumen.eventos,
          detalle: eventos,
          segundos_sobre_umbral: resumen.segundos_sobre_umbral,
          geocerca_max: eventoMax?.geocerca || 'Sin dato',
          direccion_max: eventoMax?.direccion || '',
          // OJO: no repetir la clave "eventos" aquí. Un `eventos,` (shorthand)
          // al final pisaba el conteo con el ARREGLO de detalle y la tabla
          // intentaba dibujar objetos como hijos de React.
        });
      } catch {
        errores.push(`${unidad.unidad || unidad.equipo_id} (${dia})`);
      }
      hechas += 1;
      if (!cancelado()) onProgreso(hechas, total, unidad.unidad || unidad.equipo_id || '');
    }
  }
  await Promise.all([trabajador(), trabajador(), trabajador()]);
  return { filas, errores };
}