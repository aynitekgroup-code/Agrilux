import { listarGeocercas } from './agrotrackGeocercas';
import { supabase } from './supabase';
// @ts-ignore — módulo JavaScript compartido con las pruebas Node.
import { prepararRecorrido } from '../../agentes/hunter/parse-core.mjs';
import { estimarHunterPorGeocerca } from './hunterGeocercasEstimadas';
import { visitasDesdeEstimacion, tablaDesdeVisitas } from './hunterVisitas';
import { filtrarUnidadesHunter } from './hunterFiltroUnidades';

/**
 * Visitas de Hunter para el rango de días pedido, consultando a Hunter por
 * equipo y día (el agente `hunter-recorrido`). Devuelve la misma forma que la
 * lectura de Zonar: visitas + tabla dinámica + errores por unidad.
 *
 * No hay cálculo previo en base: cada consulta tarda unos segundos, así que el
 * llamador debe mostrar el progreso (hechas / total).
 *
 * Se exige una unidad concreta antes de consultar; el grupo, si se indica,
 * restringe adicionalmente esa selección. Nunca se consulta todo el padrón.
 */

function diasDe(desdeDia, hastaDia) {
  const dias = [];
  const fin = Date.parse(`${hastaDia}T00:00:00Z`);
  for (let t = Date.parse(`${desdeDia}T00:00:00Z`); t <= fin; t += 86400000) {
    dias.push(new Date(t).toISOString().slice(0, 10));
  }
  return dias;
}

export async function leerVisitasHunterDia(empresaId, { desdeDia, hastaDia, filtro = null, onProgreso = () => {}, cancelado = () => false } = {}) {
  if (!empresaId || !desdeDia || !hastaDia) return { visitas: [], tabla: [], errores: [] };
  if (!String(filtro?.unidad || '').trim()) throw new Error('Selecciona una unidad Hunter antes de calcular el reporte.');
  const [{ data: unidades, error: errUnidades }, geocercas, { data: areas }, { data: gruposEquipo }] = await Promise.all([
    supabase.from('agrotrack_hunter_estado_vivo').select('equipo_id,unidad').eq('empresa_id', empresaId).order('unidad').limit(1000),
    listarGeocercas(empresaId),
    supabase.from('agrotrack_hunter_areas').select('equipo_id,area').eq('empresa_id', empresaId).limit(1000),
    supabase.from('agrotrack_hunter_grupos').select('equipo_id,grupo').eq('empresa_id', empresaId).limit(1000),
  ]);
  if (errUnidades) throw new Error('No se pudo cargar el padrón Hunter.');
  if (!unidades?.length) throw new Error('No hay unidades Hunter disponibles para esta empresa.');
  const validas = (geocercas || []).filter((g) => ['Polygon', 'MultiPolygon'].includes(g.geometria?.type) && Array.isArray(g.geometria?.coordinates));
  if (!validas.length) throw new Error('No hay geocercas activas con geometría disponible.');
  const areaPorEquipo = new Map((areas || []).map((a) => [a.equipo_id, a.area]));
  const grupoPorEquipo = new Map();
  (gruposEquipo || []).forEach((g) => { if (!grupoPorEquipo.has(g.equipo_id)) grupoPorEquipo.set(g.equipo_id, g.grupo); });
  // Acotar el padrón: solo se consulta lo que el reporte va a mostrar.
  const candidatas = filtrarUnidadesHunter(unidades, { areaPorEquipo, grupoPorEquipo }, filtro);
  if (candidatas.length > 1) throw new Error('La unidad seleccionada no identifica un único equipo Hunter.');
  if (!candidatas.length) return { visitas: [], tabla: [], errores: [], filtradas: true };
  const tareas = [];
  for (const dia of diasDe(desdeDia, hastaDia)) {
    for (const u of candidatas) tareas.push({ dia, unidad: u });
  }
  const visitas = [];
  const errores = [];
  let detalle = '';
  const total = tareas.length;
  let hechas = 0;
  let siguiente = 0;
  onProgreso(0, total, '');
  async function trabajador() {
    while (!cancelado()) {
      const indice = siguiente++;
      if (indice >= total) return;
      const { dia, unidad } = tareas[indice];
      try {
        // Reintentos con espera creciente: el portal a veces tarda o corta la
        // sesión (502/timeout). Un fallo puntual no debe dejar la unidad en 0.
        let data = null;
        let ultimoError = null;
        for (let intento = 0; intento < 3 && !data; intento += 1) {
          // eslint-disable-next-line no-await-in-loop
          const r = await supabase.functions.invoke('hunter-recorrido', { body: { equipo: unidad.equipo_id, dia, soloPuntos: true } });
          if (!r.error && r.data) data = r.data;
          else ultimoError = r.error || new Error('Hunter no devolvió datos.');
          if (!data && intento < 2) {
            // eslint-disable-next-line no-await-in-loop
            await new Promise((resolver) => setTimeout(resolver, 500 * (intento + 1)));
          }
        }
        if (!data) throw ultimoError || new Error('Hunter no devolvió datos.');
        const recorrido = prepararRecorrido(data);
        const ahora = Date.now();
        const puntos = recorrido.puntos.filter((p) => Date.parse(p.fecha) <= ahora);
        const estimacion = puntos.length >= 2 ? estimarHunterPorGeocerca(puntos, validas) : null;
        visitas.push(...visitasDesdeEstimacion(estimacion, {
          placa: unidad.equipo_id,
          unidad: unidad.unidad || '',
          area: areaPorEquipo.get(unidad.equipo_id) || '',
        }));
      } catch (e) {
        errores.push(`${unidad.unidad || unidad.equipo_id} (${dia})`);
        if (!detalle) {
          try {
            const cuerpo = await e?.context?.json?.();
            detalle = cuerpo?.codigo || cuerpo?.error || '';
          } catch { /* el cuerpo no siempre está disponible */ }
          if (!detalle) detalle = e?.message || '';
        }
      }
      hechas += 1;
      if (!cancelado()) onProgreso(hechas, total, unidad.unidad || unidad.equipo_id || '');
    }
  }
  await Promise.all([trabajador(), trabajador(), trabajador()]);
  if (cancelado()) return { visitas: [], tabla: [], errores };
  // Si no se pudo consultar ni una unidad, el problema es de configuración
  // (función no desplegada, credenciales o sesión), no de datos.
  if (!visitas.length && errores.length && errores.length >= total) {
    const motivo = ({ timeout: 'Hunter no respondió a tiempo', login: 'Hunter rechazó el inicio de sesión', recorrido: 'Hunter rechazó la consulta del recorrido', proveedor: 'Hunter no está disponible', credenciales: 'faltan credenciales de Hunter' })[detalle] || detalle;
    throw new Error(`Todas las consultas a Hunter fallaron${motivo ? ` (${motivo})` : ''}. Revisa que la Edge Function hunter-recorrido esté desplegada y que la sesión de Hunter siga vigente.`);
  }
  return { visitas, tabla: tablaDesdeVisitas(visitas), errores };
}
