/**
 * Validación de src/lib/zonarHorasEstado.js contra el reporte 4 oficial de
 * Zonar (zonar_eventos_oficiales) en todos los días con fila oficial.
 *
 * Compara Stop / Idle / Drive calculados SUMANDO LOS INTERVALOS ENTRE PUNTOS
 * con los que devuelve la plataforma Zonar. Solo lectura.
 *
 *   node diag-horas-oficiales.mjs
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
      .gt('fecha', desde).lte('fecha', `${dia}T23:59:59-05:00`)
      .order('fecha').limit(1000);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) break;
    desde = data[data.length - 1].fecha;
  }
  return out;
}

const { data: of, error } = await a.supabase.from('zonar_eventos_oficiales')
  .select('placa,dia,stop_segundos,idle_segundos,drive_segundos')
  .eq('empresa_id', a.empresaId).limit(500);
if (error) throw error;

const filas = [];
for (const o of of) {
  const puntos = await leer(o.placa, o.dia);
  const r = horasEstadoDesdePuntos(puntos, o.dia);
  if (!r) continue;
  const oficial = { stop: o.stop_segundos, idle: o.idle_segundos, drive: o.drive_segundos };
  const err = (k) => r[k] - oficial[k];
  const absTotal = Math.abs(err('stop')) + Math.abs(err('idle')) + Math.abs(err('drive'));
  const encendidoCalc = r.idle + r.drive;
  const encendidoOfi = oficial.idle + oficial.drive;
  filas.push({
    placa: o.placa, dia: o.dia, puntos: puntos.length,
    stop: r.stop, idle: r.idle, drive: r.drive,
    stopOfi: oficial.stop, idleOfi: oficial.idle, driveOfi: oficial.drive,
    errTotal: absTotal,
    errEncendido: encendidoCalc - encendidoOfi,
    errEncendidoPct: +(100 * Math.abs(encendidoCalc - encendidoOfi) / Math.max(encendidoOfi, 1)).toFixed(1),
  });
}

const orden = (v) => [...v].sort((x, y) => x - y);
const mediana = (v) => v[Math.floor(v.length / 2)];
const pct = (v, p) => v[Math.min(v.length - 1, Math.floor(v.length * p))];

const errs = orden(filas.map((f) => f.errTotal));
const errsEnc = orden(filas.map((f) => Math.abs(f.errEncendido)));
const pcts = orden(filas.map((f) => f.errEncendidoPct));

console.log(`días comparados: ${filas.length}`);
console.log(`\nERROR TOTAL (|Δstop|+|Δidle|+|Δdrive|) en segundos:`);
console.log(`  mediana ${mediana(errs)} s · p75 ${pct(errs, 0.75)} s · p90 ${pct(errs, 0.9)} s · peor ${errs[errs.length - 1]} s`);
console.log(`\nERROR EN HORAS ENCENDIDAS (idle+drive):`);
console.log(`  mediana ${mediana(errsEnc)} s · p75 ${pct(errsEnc, 0.75)} s · peor ${errsEnc[errsEnc.length - 1]} s`);
console.log(`  mediana ${mediana(pcts)} % · p75 ${pct(pcts, 0.75)} % · peor ${pcts[pcts.length - 1]} %`);
console.log(`  dentro del 5 %: ${filas.filter((f) => f.errEncendidoPct <= 5).length}/${filas.length}`
  + ` · dentro del 10 %: ${filas.filter((f) => f.errEncendidoPct <= 10).length}/${filas.length}`);
console.log(`\nPEORES por error total:`);
console.log(JSON.stringify([...filas].sort((x, y) => y.errTotal - x.errTotal).slice(0, 8), null, 1));
