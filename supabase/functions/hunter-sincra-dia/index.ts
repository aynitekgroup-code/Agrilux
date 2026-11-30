// Sincroniza un día de Hunter (por defecto, el anterior) y acumula los puntos
// en el histórico propio. La usa:
//   * el cron de las 6:30 (x-cron-secret) para recuperar el buffer nocturno;
//   * la web (JWT de usuario) para completar el día antes de calcular el balance.
import { createClient } from 'npm:@supabase/supabase-js@2';
// @ts-ignore
import { sincronizarDiaHunter, diaAnteriorLima } from '../../../agentes/hunter/sincra-dia.mjs';

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ ok: false, error: 'Método no permitido' }, 405);
  const cron = Deno.env.get('CRON_SECRET');
  const esCron = !!cron && req.headers.get('x-cron-secret') === cron;
  let auth = null;
  if (!esCron) {
    auth = req.headers.get('Authorization');
    if (!auth?.startsWith('Bearer ')) return json({ ok: false, error: 'No autorizado' }, 401);
  }
  const empresa = Deno.env.get('EMPRESA_ID');
  const usuario = Deno.env.get('HUNTER_USER');
  const password = Deno.env.get('HUNTER_PASSWORD');
  if (!empresa || !usuario || !password) return json({ ok: false, error: 'Faltan secretos de Hunter' }, 503);
  let dia = diaAnteriorLima();
  let offset = 0;
  let limite = 25;
  if (!esCron) {
    try {
      const { dia: solicitado, offset: pOffset, limite: pLimite } = await req.json();
      if (solicitado) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(solicitado))) return json({ ok: false, error: 'Día inválido' }, 400);
        dia = String(solicitado);
      }
      if (Number.isFinite(pOffset)) offset = Math.max(0, Number(pOffset));
      if (Number.isFinite(pLimite)) limite = Math.min(100, Math.max(1, Number(pLimite)));
    } catch { /* cuerpo vacío: día anterior */ }
  }
  try {
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    if (!esCron) {
      const sbUser = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth! } }, auth: { persistSession: false } });
      const { data: identidad, error: errAuth } = await sbUser.auth.getUser();
      if (errAuth || !identidad.user) return json({ ok: false, error: 'Sesión inválida' }, 401);
      const { data: miembro, error: errMiembro } = await sbUser.rpc('onboarding_es_miembro', { p_empresa_id: empresa });
      if (errMiembro || miembro !== true) return json({ ok: false, error: 'Sin acceso a esta empresa' }, 403);
    }
    const resultado = await sincronizarDiaHunter(sb, empresa, usuario, password, dia, { offset, limite });
    return json({ ok: true, ...resultado });
  } catch (e) {
    // No registrar cuerpos, cookies ni errores inesperados del proveedor.
    console.error('Hunter: fallo al sincronizar el día', e?.codigo || e?.message || 'desconocido');
    return json({ ok: false, error: 'No se pudo sincronizar el día.', detalle: e?.codigo || e?.message || 'desconocido' }, 502);
  }
});