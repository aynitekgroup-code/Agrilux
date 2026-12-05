import { supabase } from './supabase';
import { prepararRecorrido } from '../../agentes/hunter/parse-core.mjs';
import { unirPosicionesHunter } from './hunterUbicaciones';

/**
 * Adaptador de datos de Hunter para el mapa de flota (`FleetMap` con
 * proveedor="hunter"): vehículos, estado vivo y recorrido con la MISMA forma
 * que usa Zonar, para que el mapa sea idéntico sin duplicar componente.
 *
 * El identificador de la unidad es el equipo de Hunter (no hay placa Zonar).
 */

export const UMBRAL_LATIDO_HUNTER_MIN = 15;

/** Estado del marcador con las mismas etiquetas que Zonar (fleetTokens). */
export function estadoVehiculoHunter({ ignicion, velocidad_kmh, ultima_fecha, ahora = Date.now() } = {}) {
  const ms = ultima_fecha ? Date.parse(ultima_fecha) : NaN;
  const reciente = Number.isFinite(ms) && ms <= ahora + 60000
    && (ahora - ms) <= UMBRAL_LATIDO_HUNTER_MIN * 60000;
  if (!reciente) return 'offline';
  if (ignicion === false) return 'fuera_servicio';
  const velocidad = velocidad_kmh == null ? NaN : Number(velocidad_kmh);
  if (!Number.isFinite(velocidad)) return 'detenido';
  return velocidad > 5 ? 'en_ruta' : 'detenido';
}

/** Vehículos del mapa: una fila por equipo con posición válida. */
export async function leerVehiculosHunter(empresaId) {
  if (!empresaId) return [];
  const [{ data: estado, error }, { data: areas }, { data: grupos }] = await Promise.all([
    supabase.from('agrotrack_hunter_estado_vivo').select('equipo_id,unidad,fecha,latitud,longitud,velocidad_kmh,ignicion,direccion').eq('empresa_id', empresaId).limit(1000),
    supabase.from('agrotrack_hunter_areas').select('equipo_id,area').eq('empresa_id', empresaId).limit(1000),
    supabase.from('agrotrack_hunter_grupos').select('equipo_id,grupo').eq('empresa_id', empresaId).limit(1000),
  ]);
  if (error) throw new Error('No se pudieron cargar las unidades Hunter.');
  const areaPorEquipo = new Map((areas || []).map((a) => [a.equipo_id, a.area]));
  const grupoPorEquipo = new Map();
  (grupos || []).forEach((g) => { if (!grupoPorEquipo.has(g.equipo_id)) grupoPorEquipo.set(g.equipo_id, g.grupo); });
  const ahora = Date.now();
  return (estado || []).map((u) => ({
    id: String(u.equipo_id),
    placa: String(u.equipo_id),
    descripcion: u.unidad || String(u.equipo_id),
    lat: u.latitud == null ? null : Number(u.latitud),
    lng: u.longitud == null ? null : Number(u.longitud),
    ultima_fecha: u.fecha || null,
    ultima_ubicacion: u.direccion || '',
    ultimo_evento: 'No disponible',
    velocidad_kmh: u.velocidad_kmh == null ? null : Number(u.velocidad_kmh),
    ignicion: u.ignicion ?? null,
    area: areaPorEquipo.get(u.equipo_id) || '',
    grupo: grupoPorEquipo.get(u.equipo_id) || '',
    estado: estadoVehiculoHunter({ ignicion: u.ignicion, velocidad_kmh: u.velocidad_kmh, ultima_fecha: u.fecha, ahora }),
  }));
}

/** Última posición por equipo con la forma de `obtenerEstadoVivo` (Zonar). */
export async function leerEstadoHunterVivo(empresaId) {
  const vehiculos = await leerVehiculosHunter(empresaId);
  return vehiculos.map((v) => ({
    placa: v.placa,
    unidad: v.descripcion,
    descripcion: v.descripcion,
    ultima_fecha: v.ultima_fecha,
    ultimo_evento: v.ultimo_evento,
    ultima_velocidad: v.velocidad_kmh,
    direccion: v.ultima_ubicacion,
    latitud: v.lat,
    longitud: v.lng,
    geocerca: null,
    geocerca_division: null,
    geocerca_ultima: null,
    geocerca_ultima_fecha: null,
    estado_vivo: v.estado,
    minutos_sin_reportar: null,
    area: v.area,
    grupo: v.grupo,
  }));
}

/** Grupos Hunter (solo lectura: no se editan desde el mapa). */
export async function cargarGruposHunter(empresaId) {
  if (!empresaId) return { grupos: {}, disponible: false, aviso: '' };
  const { data, error } = await supabase.from('agrotrack_hunter_grupos').select('equipo_id,grupo').eq('empresa_id', empresaId).limit(1000);
  if (error) return { grupos: {}, disponible: false, aviso: 'No se pudieron leer los grupos Hunter.' };
  const grupos = {};
  (data || []).forEach((g) => { if (!grupos[g.equipo_id]) grupos[g.equipo_id] = g.grupo; });
  return { grupos, disponible: false, aviso: 'Los grupos de Hunter son de solo lectura en el mapa.' };
}

const puntoDesdeFila = (f) => ({
  latitud: f.latitud == null ? null : Number(f.latitud),
  longitud: f.longitud == null ? null : Number(f.longitud),
  fecha: f.fecha || null,
  velocidad: f.velocidad_kmh == null ? null : Number(f.velocidad_kmh),
  evento: f.evento || '',
  direccion: f.direccion || '',
  es_alerta: false,
});

/** Recorrido de un equipo en [desde, hasta]: histórico propio o agente Hunter. */
export async function cargarRecorridoHunter(empresaId, { equipo, desde, hasta, avisar }) {
  if (!empresaId || !equipo || !desde || !hasta) return [];
  const ini = Date.parse(desde);
  const fin = Date.parse(hasta);
  if (!Number.isFinite(ini) || !Number.isFinite(fin) || fin <= ini) return [];
  const guardadas = [];
  for (let offset = 0; offset < 50000; offset += 500) {
    const { data, error } = await supabase.from('agrotrack_hunter_posiciones')
      .select('punto_id,fecha,latitud,longitud,velocidad_kmh,direccion')
      .eq('empresa_id', empresaId).eq('equipo_id', String(equipo))
      .gte('fecha', desde).lte('fecha', hasta)
      .order('fecha').order('punto_id').range(offset, offset + 499);
    if (error) throw new Error('No se pudo leer el histórico Hunter.');
    guardadas.push(...(data || []));
    if ((data || []).length < 500) break;
    if (offset + 500 >= 50000) throw new Error('El recorrido Hunter excede el límite seguro; acorta el rango.');
  }
  // Las fechas de la ventana se convierten explícitamente a días de Perú;
  // slice(0,10) sobre ISO UTC escogía a veces el día equivocado.
  const diaPeru = (ms) => new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(ms));
  const dias = [];
  for (let d = Date.parse(`${diaPeru(ini)}T00:00:00-05:00`);
    d <= fin && dias.length < 31; d += 86400000) dias.push(diaPeru(d));
  if (dias.length === 31 && Date.parse(`${dias[30]}T23:59:59-05:00`) < fin) {
    throw new Error('El recorrido Hunter excede 31 días; acorta el rango.');
  }
  const puntos = [];
  const fallos = [];
  for (const dia of dias) {
    const { data, error } = await supabase.functions.invoke('hunter-recorrido', { body: { equipo: String(equipo), dia, soloPuntos: true } });
    if (error) { fallos.push(dia); continue; }
    let recorrido;
    try { recorrido = prepararRecorrido(data); } catch { fallos.push(dia); continue; }
    for (const p of recorrido.puntos) {
      const ms = Date.parse(p.fecha);
      if (!Number.isFinite(ms) || ms < ini || ms > fin) continue;
      puntos.push(p);
    }
  }
  if (fallos.length) {
    const mensaje = `Consulta incompleta en Hunter: ${fallos.join(', ')}.`;
    if (!guardadas.length && !puntos.length) throw new Error(mensaje);
    avisar?.(`${mensaje} Solo se muestran los puntos disponibles.`);
  }
  return unirPosicionesHunter(puntos, guardadas);
}
