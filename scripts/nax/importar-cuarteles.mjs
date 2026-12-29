/**
 * Importa el shapefile de segmentos (cuarteles) de Pomalca a la tabla
 * public.nax_cuarteles (ver supabase/migrations/202612290001_nax_cuarteles.sql).
 *
 * REQUISITOS (variables de entorno):
 *   SUPABASE_URL                = https://<proyecto>.supabase.co
 *   SUPABASE_SERVICE_ROLE_KEY   = <service_role key del proyecto>  (NO la anon)
 *   EMPRESA                     = nombre de la empresa (por defecto "Pomalca")
 *
 * USO:
 *   node scripts/nax/importar-cuarteles.mjs "C:/ruta/segmentos_261221"
 *   (la ruta es la base del shapefile, SIN extensión; deben estar .shp .dbf .prj juntos)
 *
 * La service_role key ignora RLS. Es idempotente: upsert por (empresa_id, source_key).
 */
import fs from 'fs';

if (typeof globalThis.self === 'undefined') globalThis.self = globalThis;

const { createClient } = await import('@supabase/supabase-js');
const shp = await import('shpjs'); // resuelve shpjs del proyecto (export "import" -> lib/index.js)

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const EMPRESA = process.env.EMPRESA || 'Pomalca';
const baseArg = process.argv[2];

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('Falta SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el entorno.');
  process.exit(1);
}
if (!baseArg) {
  console.error('Pasa la ruta base del shapefile (sin extensión). Ej: node scripts/nax/importar-cuarteles.mjs ./segmentos_261221');
  process.exit(1);
}

const base = baseArg.replace(/\.(shp|dbf|prj|shx)$/i, '');
const toDate = (v) => {
  if (!v) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  const s = String(v);
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
};
const num = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const int = (v) => (v == null || v === '' ? null : parseInt(v, 10));

async function main() {
  console.log('Leyendo shapefile:', base + '.shp');
  const geoms = shp.parseShp(fs.readFileSync(base + '.shp'), fs.readFileSync(base + '.prj', 'utf8'));
  const records = shp.parseDbf(fs.readFileSync(base + '.dbf'), 'UTF-8');
  const fc = shp.combine([geoms, records]);
  const feats = (fc.features || []).filter((f) => f.geometry && f.geometry.coordinates);
  console.log('Features con geometría:', feats.length);

  const sb = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

  const { data: empresas, error: eErr } = await sb
    .from('empresas').select('id, nombre').ilike('nombre', EMPRESA);
  if (eErr) throw eErr;
  if (!empresas?.length) throw new Error(`No se encontró la empresa "${EMPRESA}".`);
  const empresaId = empresas[0].id;
  console.log('Empresa:', empresas[0].nombre, empresaId);

  const filas = feats.map((f) => {
    const p = f.properties || {};
    return {
      empresa_id: empresaId,
      source_key: String(p.OBJECTID_1 ?? p.enlace ?? Math.random()),
      enlace: p.enlace ?? null,
      codigo: p.Codigo ?? p.Cod_Cam_Ba ?? null,
      n_segmento: int(p.N_segmen_1 ?? p.N_segm_bas),
      division: p.Division_ ?? null,
      anexo: p.Anexo ?? null,
      campo: p.Campo_Base ?? p.Campo ?? null,
      variedad: p.Variedad_I ?? p.Varieda_ ?? null,
      estado: p.Estado_Seg ?? p.Stado2_seg ?? null,
      area_ha: num(p.Area_neta ?? p.Area_inv),
      n_corte: int(p.N_Corte),
      f_siembra: toDate(p.F_Siembra),
      f_corte: toDate(p.F_Crte_Sie),
      dist_fabrica: num(p.Dist_Fabr_),
      geometria: f.geometry,
    };
  });

  const LOTE = 300;
  let hechas = 0;
  for (let i = 0; i < filas.length; i += LOTE) {
    const batch = filas.slice(i, i + LOTE);
    const { error } = await sb
      .from('nax_cuarteles')
      .upsert(batch, { onConflict: 'empresa_id,source_key' });
    if (error) throw new Error(`Falló en el lote ${i}-${i + batch.length}: ${error.message}`);
    hechas += batch.length;
    console.log(`  ${hechas}/${filas.length}`);
  }
  console.log('Listo. Cuarteles importados:', hechas);
}

main().catch((e) => { console.error('ERROR:', e.message); process.exit(1); });
