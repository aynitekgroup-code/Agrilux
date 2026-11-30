// Re-consulta diaria del día anterior: recupera los puntos que el chip de Hunter
// bufferizó y sincronizó después de la medianoche. Autenticada con x-cron-secret.
import { createClient } from 'npm:@supabase/supabase-js@2';
// @ts-ignore
import { sincronizarDiaHunter, diaAnteriorLima } from '../../../agentes/hunter/sincra-dia.mjs';

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

function diaAnteriorLima(ahora = new Date()) {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ahora);
  const t = Date.parse(`${hoy}T12:00:00Z`) - 86400000;
  return new Date(t).toISOString().slice(0, 10);
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET');
  if (!secret || req.headers.get('x-cron-secret') !== secret) return json({ ok: false, error: 'No autorizado' }, 401);
  if (req.method !== 'POST') return json({ ok: false, error: 'Método no permitido' }, 405);
  const empresa = Deno.env.get('EMPRESA_ID');
  const usuario = Deno.env.get('HUNTER_USER');
  const password = Deno.env.get('HUNTER_PASSWORD');
  if (!empresa || !usuario || !password) return json({ ok: false, error: 'Faltan secretos de Hunter' }, 503);
  const dia = diaAnteriorLima();
  try {
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    // El cron no tiene login de usuario: se procesan lotes de 25 unidades con
    // una sola sesión de Hunter (evita bloqueos por exceso de logins).
    let guardadas = 0;
    let equipos = 0;
    let unidades = 0;
    let fallos = 0;
    for (let offset = 0; offset < 200; offset += 25) {
      // eslint-disable-next-line no-await-in-loop
      const r = await sincronizarDiaHunter(sb, empresa, usuario, password, dia, { offset, limite: 25 });
      guardadas += r.guardadas;
      equipos += r.equipos;
      unidades += r.unidades;
      fallos += r.fallos;
      if (r.unidades < 25) break;
    }
    return json({ ok: true, dia, unidades, equipos, guardadas, fallos });
  } catch {
    console.error('Hunter: fallo en la re-consulta diaria');
    return json({ ok: false, error: 'No se pudo recuperar el día anterior.' }, 502);
  }
});