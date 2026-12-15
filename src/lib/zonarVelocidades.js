/**
 * src/lib/zonarVelocidades.js
 * Reporte "Velocidades · Zonar": lee public.agrotrack_posiciones a través de
 * la RPC agrotrack_velocidades_flota (mismo criterio de excesos que Hunter).
 *
 * SE LLAMA UNA VEZ POR DÍA (máx. 7 días, el mismo tope que Hunter): una
 * semana de golpe son 298 mil puntos y el statement_timeout de Supabase corta
 * a 8 s; un día son ~45 mil puntos y responde en ~1 s. Tres días en paralelo
 * como máximo para no saturar el pool de conexiones.
 *
 * La geocerca de cada máximo se calcula en el cliente con las mismas
 * geocercas que usa Hunter (listarGeocercas + punto en polígono).
 */
import { listarGeocercas } from './agrotrackGeocercas';
import { cargarVehiculosMaestro } from './agrotrackVehiculos';
import { supabase } from './supabase';
import { codigoArea } from '../entities/vehiculo/lib/codigoArea';
import { obtenerActividadFlota } from './agrotrackFlota';
import { construirFilasZonar, diasDelRango, resolverAreaVelocidad, UMBRAL_VELOCIDAD_DEFECTO, LIMITE_DIAS_VELOCIDADES } from './zonarVelocidadesCore';

export { UMBRAL_VELOCIDAD_DEFECTO, LIMITE_DIAS_VELOCIDADES };

const TIMEOUT_RPC_MS = 15000;
const DIAS_SIMULTANEOS = 3;
const REINTENTOS = 1;

async function llamarDia({ empresaId, placa, desde, hasta, umbral }) {
  const controller = new AbortController();
  const reloj = setTimeout(() => controller.abort(), TIMEOUT_RPC_MS);
  let data = null;
  let error = null;
  try {
    ({ data, error } = await supabase
      .rpc('agrotrack_velocidades_flota', {
        p_empresa_id: empresaId,
        p_placa: placa || null,
        p_desde: desde,
        p_hasta: hasta,
        p_umbral: umbral,
      })
      .abortSignal(controller.signal));
  } catch (e) {
    error = controller.signal.aborted ? { message: 'sin respuesta en 15 s' } : e;
  } finally {
    clearTimeout(reloj);
  }
  if (error && controller.signal.aborted) {
    error = { message: 'la consulta excedió 15 s; reintenta o reduce el rango' };
  }
  if (error) throw new Error(error.message || 'No se pudo consultar Zonar.');
  return data || [];
}

/** Reintenta UNA vez solo ante timeout (mismo criterio que rpcReportes). */
async function llamarDiaConReintento(params) {
  for (let intento = 0; ; intento += 1) {
    try {
      return await llamarDia(params);
    } catch (e) {
      const texto = String(e?.message || '');
      const esTimeout = /15 s|statement_timeout|57014|canceling statement/i.test(texto);
      if (intento >= REINTENTOS || !esTimeout) throw e;
      await new Promise((r) => setTimeout(r, 600 * (intento + 1)));
    }
  }
}

/**
 * Filas del reporte de velocidades de Zonar (misma forma que las de Hunter).
 *
 * @param {string} empresaId
 * @param {object} op
 * @param {string} op.desde    'YYYY-MM-DDTHH:MM' (hora de Perú)
 * @param {string} op.hasta    'YYYY-MM-DDTHH:MM' (hora de Perú)
 * @param {string} op.placa    placa vacía = todas las unidades
 * @param {number} op.umbral   km/h
 * @param {boolean} op.soloExcesos
 * @param {function} op.onProgreso (hechas, total, dia) => void
 * @param {function} op.cancelado  () => boolean
 * @returns {Promise<{filas: Array, errores: string[]}>}
 */
export async function leerVelocidadesZonar(empresaId, {
  desde, hasta, placa = '', umbral = UMBRAL_VELOCIDAD_DEFECTO, soloExcesos = false,
  onProgreso = () => {}, cancelado = () => false,
} = {}) {
  if (!empresaId || !desde || !hasta) return { filas: [], errores: [] };
  const dias = diasDelRango(desde, hasta);
  if (!dias.length) return { filas: [], errores: [] };

  const [geocercas, maestro] = await Promise.all([
    listarGeocercas(empresaId).catch(() => []),
    cargarVehiculosMaestro(empresaId).catch(() => ({ unidades: [], disponible: false })),
  ]);

  // Padrón: primero el maestro (placa + área); lo que la RPC traiga y el
  // maestro no tenga se agrega después, con la placa como etiqueta.
  const unidades = [];
  const vistas = new Set();
  const agregar = (placaCruda, etiquetaCruda) => {
    const p = String(placaCruda || '').trim();
    if (!p || (placa && p !== placa) || vistas.has(p)) return;
    vistas.add(p);
    const etiqueta = String(etiquetaCruda || '').trim();
    unidades.push({ placa: p, unidad: etiqueta ? `${p} (${etiqueta})` : p, area: codigoArea(etiqueta, p) });
  };
  for (const u of maestro?.unidades || []) {
    agregar(u.placa, u.area || u.descripcion);
  }

  const porDia = new Map();
  const errores = [];
  let siguiente = 0;
  let completadas = 0;
  onProgreso(0, dias.length, '');

  async function trabajador() {
    while (!cancelado()) {
      const indice = siguiente;
      if (indice >= dias.length) return;
      // El turno se asigna de forma síncrona (sin await de por medio): los
      // tres trabajadores nunca reciben el mismo día.
      siguiente += 1;
      const turno = dias[indice];
      try {
        const filas = await llamarDiaConReintento({
          empresaId, placa, desde: turno.desde, hasta: turno.hasta, umbral: Number(umbral) || UMBRAL_VELOCIDAD_DEFECTO,
        });
        if (!cancelado()) porDia.set(turno.dia, filas);
      } catch {
        errores.push(turno.dia);
      }
      completadas += 1;
      if (!cancelado()) onProgreso(completadas, dias.length, turno.dia);
    }
  }
  await Promise.all(Array.from({ length: DIAS_SIMULTANEOS }, () => trabajador()));

  if (cancelado()) return { filas: [], errores };

  const filasRpc = dias.flatMap((d) => porDia.get(d.dia) || []);
  // El maestro puede ser incompleto; la actividad conserva la etiqueta
  // original placa/área reportada por Zonar en el rango consultado.
  let actividad = [];
  try {
    actividad = await obtenerActividadFlota(empresaId, {
      desde: dias[0].desde, hasta: dias[dias.length - 1].hasta, agrupar: 'unidad',
    });
    if (actividad.length >= 1000) actividad = [];
  } catch {
    // Sin fuente legible no se asigna un área arbitraria.
  }
  const areasPorPlaca = new Map(actividad.map((f) => [String(f.placa || '').trim(), codigoArea(f.unidad, f.placa)]));
  for (const u of unidades) {
    u.area = resolverAreaVelocidad(u.area, areasPorPlaca.get(u.placa));
  }
  // Unidades que reportaron pero no estaban en el maestro.
  for (const f of filasRpc) agregar(f.placa, areasPorPlaca.get(String(f.placa || '').trim()) || '');

  const filas = construirFilasZonar(filasRpc, {
    unidades,
    dias: dias.map((d) => d.dia),
    geocercas,
    soloExcesos,
  });
  return { filas, errores };
}
