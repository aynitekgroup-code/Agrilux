/**
 * src/lib/combustibleDemo.js
 * Generadores de filas de DEMOSTRACIÓN para los cinco reportes de
 * combustible que replican el formato de Zonar (Reports → Sensors Reports).
 *
 * No hay una fuente real de nivel de tanque en Supabase, así que estas
 * funciones arman filas deterministas (el mismo filtro produce las mismas
 * filas) con los nombres y unidades que Zonar usa: `PLACA/AREA`, coma
 * decimal, fechas `d/m/aaaa h:mm:ss a. m./p. m.` y el orden de columnas de
 * cada reporte.
 *
 * Se mantienen fuera del componente para poder probarlas con `node --test`
 * sin depender de JSX.
 */
import { vehicles as vehiclesDemo } from '../mocks/agrotrackData.js';

export const AREAS_DEMO = ['APSCAMION92', 'SEGURIDAD32', 'APS31', 'ZAFRA', 'MOLINO', 'RIEGO', 'TALLER'];

export const EVENTOS_DISPONIBILIDAD = [
  'Estacionado',
  'Conduciendo',
  'Ignición Apagada',
  'Ignición Encendida',
  'Viaje detenido',
  'Inmóvil - Detenido',
  'Desplazándose - Ign. apagada',
];

export const MESES = ['Todos', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** Hoy en hora de Perú (YYYY-MM-DD), sin depender del componente. */
function hoyLimaIso(ahora = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(ahora);
}

/** Generador pseudoaleatorio determinista (mismas filas al mismo filtro). */
export function rng(seedTexto) {
  let h = 2166136261 >>> 0;
  const texto = String(seedTexto);
  for (let i = 0; i < texto.length; i += 1) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Número con coma decimal, como lo imprime Zonar (`0,00`). */
export function numeroZonar(valor, decimales = 2) {
  if (valor === null || valor === undefined || valor === '') return '—';
  const n = Number(valor);
  if (!Number.isFinite(n)) return '—';
  return n.toFixed(decimales).replace('.', ',');
}

/** Fecha/hora en el formato de Zonar: `7/12/2026 4:53:27 p. m.`. */
export function fechaZonar(fecha) {
  const d = fecha.getDate();
  const m = fecha.getMonth() + 1;
  const y = fecha.getFullYear();
  const h = fecha.getHours();
  const ap = h >= 12 ? 'p. m.' : 'a. m.';
  const h12 = h % 12 || 12;
  const mm = String(fecha.getMinutes()).padStart(2, '0');
  const ss = String(fecha.getSeconds()).padStart(2, '0');
  return `${d}/${m}/${y} ${h12}:${mm}:${ss} ${ap}`;
}

export function fechaBaseReporte(consulta) {
  const iso = String(consulta?.hasta || consulta?.desde || hoyLimaIso()).slice(0, 10);
  const fecha = new Date(`${iso}T09:00:00`);
  return Number.isNaN(fecha.getTime()) ? new Date() : fecha;
}

export function listaVehiculos(vehiculos) {
  const lista = Array.isArray(vehiculos) && vehiculos.length ? vehiculos : vehiclesDemo;
  return lista.filter((v) => v && v.placa);
}

export function capacidadGalones(vehiculo, indice) {
  const cap = Number(vehiculo?.capacidad_tanque_gal);
  if (Number.isFinite(cap) && cap > 0) return Math.round(cap);
  return 120 + ((indice * 30) % 90);
}

export function areaVehiculo(vehiculo, indice) {
  const area = String(vehiculo?.area || vehiculo?.grupo || '').trim();
  return area || AREAS_DEMO[indice % AREAS_DEMO.length];
}

/** Zonar identifica cada unidad como `PLACA/AREA` (p. ej. `1414-1K/APS31`). */
export function etiquetaUnidad(vehiculo, indice) {
  return `${vehiculo.placa}/${areaVehiculo(vehiculo, indice)}`;
}

export function filasDisponibilidad(vehiculos, consulta) {
  const base = fechaBaseReporte(consulta);
  return listaVehiculos(vehiculos).map((v, i) => {
    const r = rng(`disp|${v.placa}|${consulta?.desde}|${consulta?.hasta}`);
    const cap = capacidadGalones(v, i);
    const pct = 20 + Math.round(r() * 72);
    const gal = (cap * pct) / 100;
    const fecha = new Date(base.getTime() + Math.round(r() * 420) * 60000);
    return {
      placa: v.placa,
      unidad: etiquetaUnidad(v, i),
      fecha: fechaZonar(fecha),
      evento: EVENTOS_DISPONIBILIDAD[Math.floor(r() * EVENTOS_DISPONIBILIDAD.length)],
      capacidad: `${cap} Gals`,
      galones: numeroZonar(gal),
      nivelPct: `${pct}%`,
      nivelGal: numeroZonar(gal),
    };
  });
}

export function filasHistorial(vehiculos, consulta) {
  return listaVehiculos(vehiculos).map((v, i) => {
    const r = rng(`hist|${v.placa}|${consulta?.desde}|${consulta?.hasta}`);
    const cap = capacidadGalones(v, i);
    const inicial = Number((cap * (0.25 + r() * 0.55)).toFixed(2));
    const vecesSubida = Math.floor(r() * 3);
    const galSubidos = Number((vecesSubida ? cap * (0.12 + r() * 0.3) : 0).toFixed(2));
    const vecesBajada = Math.floor(r() * 3);
    const galBajados = Number((vecesBajada ? cap * (0.02 + r() * 0.06) : 0).toFixed(2));
    const final = Math.max(0, Math.min(cap, inicial + galSubidos - galBajados));
    const consumido = Number((cap * (0.08 + r() * 0.2)).toFixed(2));
    const km = Number((60 + r() * 240).toFixed(2));
    const horas = Number((1 + r() * 8).toFixed(2));
    const kpg = consumido > 0 ? km / consumido : 0;
    const l100 = kpg > 0 ? (100 / kpg) * 3.78541 : 0;
    return {
      placa: v.placa,
      unidad: etiquetaUnidad(v, i),
      km,
      horas,
      cap,
      inicial,
      vecesSubida,
      galSubidos,
      vecesBajada,
      galBajados,
      final,
      consumido,
      kpg,
      l100,
    };
  });
}

export function totalesHistorial(filas) {
  const t = filas.reduce(
    (acc, f) => ({
      km: acc.km + f.km,
      horas: acc.horas + f.horas,
      vecesSubida: acc.vecesSubida + f.vecesSubida,
      galSubidos: acc.galSubidos + f.galSubidos,
      vecesBajada: acc.vecesBajada + f.vecesBajada,
      galBajados: acc.galBajados + f.galBajados,
      consumido: acc.consumido + f.consumido,
    }),
    { km: 0, horas: 0, vecesSubida: 0, galSubidos: 0, vecesBajada: 0, galBajados: 0, consumido: 0 },
  );
  t.kpg = t.consumido > 0 ? t.km / t.consumido : 0;
  t.l100 = t.kpg > 0 ? (100 / t.kpg) * 3.78541 : 0;
  return t;
}

export function filasCambios(vehiculos, consulta) {
  const base = fechaBaseReporte(consulta);
  const filas = [];
  listaVehiculos(vehiculos).forEach((v, i) => {
    const r = rng(`camb|${v.placa}|${consulta?.desde}|${consulta?.hasta}`);
    const cap = capacidadGalones(v, i);
    const eventos = 1 + Math.floor(r() * 3);
    let nivel = cap * (0.4 + r() * 0.3);
    for (let e = 0; e < eventos; e += 1) {
      const subida = r() > 0.45;
      const delta = Number((cap * (subida ? 0.12 + r() * 0.3 : 0.03 + r() * 0.08)).toFixed(2));
      const antes = Number(nivel.toFixed(2));
      const despues = Number(
        Math.max(0, Math.min(cap, subida ? nivel + delta : nivel - delta)).toFixed(2),
      );
      const fecha = new Date(base.getTime() + Math.round(r() * 420) * 60000);
      filas.push({
        id: `${v.placa}-${e}`,
        placa: v.placa,
        unidad: etiquetaUnidad(v, i),
        fecha: fechaZonar(fecha),
        cambio: subida ? 'Subida' : 'Bajada',
        antes: numeroZonar(antes),
        despues: numeroZonar(despues),
        diferencia: `${despues - antes >= 0 ? '+' : '−'}${numeroZonar(Math.abs(despues - antes))} gal`,
        subida,
      });
      nivel = despues;
    }
  });
  return filas;
}

export function filasEconomia(vehiculos, consulta) {
  return listaVehiculos(vehiculos).map((v, i) => {
    const r = rng(`econ|${v.placa}|${consulta?.desde}|${consulta?.hasta}`);
    const cap = capacidadGalones(v, i);
    const inicial = Number((cap * (0.3 + r() * 0.4)).toFixed(2));
    const cargado = Number((cap * (0.2 + r() * 0.5)).toFixed(2));
    const usado = Number((cap * (0.15 + r() * 0.35)).toFixed(2));
    const final = Number(Math.max(0, inicial + cargado - usado).toFixed(2));
    const km = Number((80 + r() * 280).toFixed(2));
    const kpg = usado > 0 ? km / usado : 0;
    return { placa: v.placa, unidad: etiquetaUnidad(v, i), cap, km, inicial, cargado, final, usado, kpg };
  });
}

/**
 * Eficiencia por año/mes. En modo `agrupar` agrupa por área y recalcula el
 * rendimiento con los totales (km / galones usados), como un promedio
 * ponderado; nunca como promedio de promedios.
 */
export function filasEficiencia(vehiculos, { anio, mes, agrupar }) {
  const base = listaVehiculos(vehiculos).map((v, i) => {
    const r = rng(`efic|${v.placa}|${anio}|${mes}`);
    const km = Number((180 + r() * 900).toFixed(2));
    const usado = Number((60 + r() * 280).toFixed(2));
    const kpg = usado > 0 ? km / usado : 0;
    return { placa: v.placa, area: areaVehiculo(v, i), unidad: etiquetaUnidad(v, i), km, usado, kpg };
  });
  if (!agrupar) return base;

  const grupos = new Map();
  base.forEach((f) => {
    const g = grupos.get(f.area) || { area: f.area, km: 0, usado: 0, unidades: 0 };
    g.km += f.km;
    g.usado += f.usado;
    g.unidades += 1;
    grupos.set(f.area, g);
  });
  return [...grupos.values()]
    .map((g) => ({
      placa: g.area,
      unidad: g.area,
      km: Number(g.km.toFixed(2)),
      usado: Number(g.usado.toFixed(2)),
      kpg: g.usado > 0 ? g.km / g.usado : 0,
      unidades: g.unidades,
    }))
    .sort((a, b) => a.unidad.localeCompare(b.unidad));
}
