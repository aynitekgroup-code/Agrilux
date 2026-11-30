import { supabase } from './supabase';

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
  const reciente = Number.isFinite(ms) && (ahora - ms) <= UMBRAL_LATIDO_HUNTER_MIN * 60000;
  if (!reciente) return 'offline';
  if (ignicion === false) return 'fuera_servicio';
  const velocidad = Number(velocidad_kmh);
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
export async function cargarRecorridoHunter(empresaId, { equipo, desde, hasta }) {
  if (!empresaId || !equipo || !desde || !hasta) return [];
  const ini = Date.parse(desde);
  const fin = Date.parse(hasta);
  if (!Number.isFinite(ini) || !Number.isFinite(fin) || fin <= ini) return [];
  const { data: guardadas } = await supabase
    .from('agrotrack_hunter_posiciones')
    .select('equipo_id,fecha,latitud,longitud,velocidad_kmh,direccion')
    .eq('empresa_id', empresaId)
    .eq('equipo_id', String(equipo))
    .gte('fecha', desde)
    .lte('fecha', hasta)
    .order('fecha', { ascending: true })
    .limit(5000);
  if (guardadas && guardadas.length >= 2) return guardadas.map(puntoDesdeFila);
  // Sin histórico suficiente (día anterior a la activación del muestreo o
  // portal caído): se pide el día al agente y se filtra a la ventana.
  const dias = [...new Set([desde.slice(0, 10), hasta.slice(0, 10)])];
  const puntos = [];
  for (const dia of dias) {
    const { data, error } = await supabase.functions.invoke('hunter-recorrido', { body: { equipo: String(equipo), dia, soloPuntos: true } });
    if (error) continue;
    for (const p of data?.recorrido?.data || []) {
      const ms = Date.parse(`${p.fecha}T${p.hora}-05:00`);
      if (!Number.isFinite(ms) || ms < ini || ms > fin) continue;
      if (p.latitud == null || p.longitud == null) continue;
      puntos.push({
        latitud: Number(p.latitud), longitud: Number(p.longitud), fecha: new Date(ms).toISOString(),
        velocidad: Number(p.velocidad), evento: p.name_tipo_dato_gps || '',
        direccion: p.domicilio || '', es_alerta: false,
      });
    }
  }
  return puntos.sort((a, b) => Date.parse(a.fecha) - Date.parse(b.fecha));
}