/**
 * ¿Mejora de verdad el mapeo propuesto o es sobreajuste?
 *
 * Compara, unidad por unidad/día, el módulo actual contra tres variantes:
 *   B) Alerta de Inmovilidad -> idle
 *   C) Ignición Encendida    -> stop
 *   D) ambas
 *
 * Incluye el manejo de "Botón de pánico" del módulo, y verifica que la
 * variante A reproduzca exactamente al módulo (paridad). Solo lectura.
 *
 *   node diag-mapeo-final.mjs
 */
import { cargarConfig } from './src/config.js';
import { conectarAgrilux } from './src/agrilux.js';
import { horasEstadoDesdePuntos } from '../../src/lib/zonarHorasEstado.js';

const cfg = cargarConfig();
const a = await conectarAgrilux(cfg.agrilux);

async function leer(placa, dia) {
  const out = [];
  let desde = `${dia}T00:00:00-05:00`;
  for (let i = 0; i < 40; i += 1) {
    const { data, error } = await a.supabase.from('agrotrack_posiciones')
      .select('fecha,evento').eq('empresa_id', a.empresaId).eq('placa', placa)
      .gt('fecha', desde).lte('fecha', `${dia}T23:59:59-05:00`).order('fecha').limit(1000);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) break;
    desde = data[data.length - 1].fecha;
  }
  return out;
}

/** Misma regla que el módulo, con sobrescrituras puntuales por evento. */
function calcular(filas, dia, cambios = {}) {
  const ini = Date.parse(`${dia}T00:00:00-05:00`);
  const fin = ini + 86400000 - 1000;
  const orden = (filas || []).map((f) => ({ t: Date.parse(f.fecha), ev: String(f.evento || '').trim() }))
    .filter((f) => Number.isFinite(f.t) && f.t >= ini && f.t <= fin)
    .sort((x, y) => x.t - y.t);
  const mapa = {
    'Viaje detenido': 'stop', 'Inicio de Viaje': 'drive', Conduciendo: 'drive',
    'Inmóvil - Detenido': 'idle', 'Ignición Encendida': 'idle', 'Ignición Apagada': 'stop',
    Estacionado: 'stop', 'Alerta de Inmovilidad': 'stop',
    'Botón de pánico': 'stop', PÁNICO: 'stop',
    ...cambios,
  };
  const serie = [];
  let actual = 'stop'; let prev = null;
  for (const p of orden) {
    const evNorm = p.ev.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const clave = Object.keys(mapa).find((k) => {
      const kn = k.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      return evNorm === kn;
    });
    if (clave) actual = mapa[clave];
    if (p.t !== prev) { serie.push({ t: p.t, e: actual }); prev = p.t; } else serie[serie.length - 1].e = actual;
  }
  if (serie.length < 2) return null;
  const r = { stop: 0, idle: 0, drive: 0 };
  for (let i = 1; i < serie.length; i += 1) {
    const dt = (serie[i].t - serie[i - 1].t) / 1000;
    if (dt > 0) r[serie[i - 1].e] += dt;
  }
  r.stop += (serie[0].t - ini) / 1000 + (fin - serie[serie.length - 1].t) / 1000;
  return { stop: Math.round(r.stop), idle: Math.round(r.idle), drive: Math.round(r.drive) };
}

const { data: of, error } = await a.supabase.from('zonar_eventos_oficiales')
  .select('placa,dia,stop_segundos,idle_segundos,drive_segundos')
  .eq('empresa_id', a.empresaId).limit(500);
if (error) throw error;

const VARIANTES = {
  A_actual: {},
  B_alertaIdle: { 'Alerta de Inmovilidad': 'idle' },
  C_encendidaStop: { 'Ignición Encendida': 'stop' },
  D_ambas: { 'Alerta de Inmovilidad': 'idle', 'Ignición Encendida': 'stop' },
};

const filas = [];
let paridadOk = 0;
for (const o of of) {
  const puntos = await leer(o.placa, o.dia);
  if (puntos.length < 2) continue;
  const mod = horasEstadoDesdePuntos(puntos, o.dia);
  if (!mod) continue;
  const aCalc = calcular(puntos, o.dia, {});
  const coincide = aCalc && aCalc.stop === mod.stop && aCalc.idle === mod.idle && aCalc.drive === mod.drive;
  if (coincide) paridadOk += 1;
  const oficial = { stop: o.stop_segundos, idle: o.idle_segundos, drive: o.drive_segundos };
  const errs = {};
  for (const [nombre, cambios] of Object.entries(VARIANTES)) {
    const r = calcular(puntos, o.dia, cambios);
    errs[nombre] = r ? Math.abs(r.stop - oficial.stop) + Math.abs(r.idle - oficial.idle) + Math.abs(r.drive - oficial.drive) : null;
  }
  filas.push({ placa: o.placa, dia: o.dia, ...errs });
}

console.log(`unidad/día: ${filas.length} · paridad A == módulo: ${paridadOk}/${filas.length}`);
const media = (k) => Math.round(filas.reduce((s, f) => s + (f[k] || 0), 0) / filas.length);
const mediana = (k) => { const v = filas.map((f) => f[k] || 0).sort((x, y) => x - y); return v[Math.floor(v.length / 2)]; };
for (const k of Object.keys(VARIANTES)) {
  console.log(`  ${k}: media ${media(k)} s · mediana ${mediana(k)} s`);
}

console.log('\nComparación D vs A (mejora > 0 = D gana):');
const diff = filas.map((f) => ({ placa: f.placa, dia: f.dia, d: f.A_actual - f.D_ambas })).sort((x, y) => y.d - x.d);
console.log(`  D gana en ${diff.filter((x) => x.d > 0).length} · A gana en ${diff.filter((x) => x.d < 0).length} · empate ${diff.filter((x) => x.d === 0).length}`);
console.log('\nD gana más:');
console.log(JSON.stringify(diff.slice(0, 6), null, 1));
console.log('\nA gana más (D perjudica):');
console.log(JSON.stringify(diff.slice(-6), null, 1));

console.log('\nDesglose por variante en los 6 peores de A:');
const peores = [...filas].sort((x, y) => y.A_actual - x.A_actual).slice(0, 6);
for (const f of peores) {
  console.log(`  ${f.placa} ${f.dia}: A=${f.A_actual} B=${f.B_alertaIdle} C=${f.C_encendidaStop} D=${f.D_ambas}`);
}
