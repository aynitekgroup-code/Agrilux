/**
 * Backfill puntual: recupera de Zonar los puntos que el conciliador antiguo
 * descartaba (marcas en el mismo instante) para los días con fila oficial.
 *
 * Usa la misma ruta que `agente.mjs reconciliar --aplicar` (upsert por
 * source_key, jamás sobrescribe lo que ya existe). Idempotente.
 *
 *   node backfill-dias.mjs 2026-12-02,2026-12-03
 */
import { cargarConfig } from './src/config.js';
import { loginZonar, listarUnidades, historialUnidad } from './src/zonar.js';
import { conectarAgrilux } from './src/agrilux.js';
import { reconciliarHistorial } from './src/reconciliar.js';

const hoy = new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);
const dias = (process.argv[2] || '').split(',').map((s) => s.trim()).filter(Boolean);
if (!dias.length || dias.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d) || d >= hoy)) {
  throw new Error('Indica días cerrados en hora de Perú: node backfill-dias.mjs 2026-12-02,2026-12-03');
}

const cfg = cargarConfig();
const sesion = await loginZonar(cfg.zonar);
const unidades = await listarUnidades(cfg.zonar, sesion.token);
const agrilux = await conectarAgrilux(cfg.agrilux);

const { data: oficiales, error } = await agrilux.supabase.from('zonar_eventos_oficiales')
  .select('placa,dia').eq('empresa_id', agrilux.empresaId).limit(500);
if (error) throw error;

const pendientes = oficiales.filter((o) => dias.includes(o.dia));
const porPlaca = new Map(unidades.map((u) => [String(u.nombre || '').split('/')[0].trim().toUpperCase(), u]));
console.log(`Días: ${dias.join(', ')} · unidad/día con fila oficial: ${pendientes.length}`);

let nuevas = 0; let recibidas = 0; let existentes = 0; let dudosas = 0; let fallos = 0;
for (const o of pendientes) {
  const unidad = porPlaca.get(o.placa);
  if (!unidad) { console.log(`  ${o.placa} ${o.dia}: sin unidad en Zonar`); continue; }
  try {
    const r = await reconciliarHistorial({
      ...agrilux, unitId: unidad.unitId, placa: o.placa, dia: o.dia,
      zonar: cfg.zonar, token: sesion.token, historialUnidad,
      fechaModo: cfg.corrida.fecha_modo,
    }, { aplicar: true });
    nuevas += r.nuevas; recibidas += r.recibidas; existentes += r.existentes; dudosas += r.dudosas;
    if (r.nuevas) console.log(`  ${o.placa} ${o.dia}: +${r.nuevas} puntos (Zonar ${r.recibidas} · Agrilux ${r.existentes} → ${r.existentes + r.nuevas})`);
  } catch (e) {
    fallos += 1;
    console.log(`  ${o.placa} ${o.dia}: FALLO ${e.message}`);
  }
}
console.log(`\nListo: +${nuevas} puntos nuevos de ${recibidas} recibidas (antes ${existentes}); dudosas ${dudosas}; fallos ${fallos}.`);
