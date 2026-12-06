// Re-consulta diaria del día anterior: recupera los puntos que el chip de Hunter
// bufferizó y sincronizó después de la medianoche. Autenticada con x-cron-secret.
import { createClient } from 'npm:@supabase/supabase-js@2';
// @ts-ignore
import { sincronizarDiaHunter, diaAnteriorLima } from '../../../agentes/hunter/sincra-dia.mjs';

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET');
  if (!secret || req.headers.get('x-cron-secret') !== secret) return json({ ok: false, error: 'No autorizado' }, 401);
  if (req.method !== 'POST') return json({ ok: false, error: 'Método no permitido' }, 405);
  const empresa = Deno.env.get('EMPRESA_ID');
  const usuario = Deno.env.get('HUNTER_USER');
  const password = Deno.env.get('HUNTER_PASSWORD');
  if (!empresa || !usuario || !password) return json({ ok: false, error: 'Faltan secretos de Hunter' }, 503);
  let parametros: { dia?: string; offset?: number; limite?: number } = {};
  try { parametros = await req.json(); } catch { /* día anterior, primer lote */ }
  const dia = parametros.dia || diaAnteriorLima();
  const offset = Number(parametros.offset ?? 0);
  const limite = Number(parametros.limite ?? 5);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)
    || !Number.isInteger(offset) || offset < 0 || offset > 1000
    || !Number.isInteger(limite) || limite < 1 || limite > 10) {
    return json({ ok: false, error: 'Día o lote inválidos.' }, 400);
  }
  try {
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    // Una invocación por lote pequeño: evita exceder la ventana de Edge
    // Functions. El programador debe ejecutar todos los offsets, confirmar
    // que no haya fallos y no declarar «flota completa» por un único 200.
    // Ahorra consultas: ya tener un resumen no acredita puntos completos.
    // Los huecos de posiciones requieren auditoría y recuperación aparte.
    const r = await sincronizarDiaHunter(sb, empresa, usuario, password, dia, { offset, limite, incluirResumen: true, soloResumenesFaltantes: true });
    return json({ ok: r.fallos === 0 && r.fallosResumen === 0, ...r }, r.fallos || r.fallosResumen ? 502 : 200);
  } catch {
    console.error('Hunter: fallo en la re-consulta diaria');
    return json({ ok: false, error: 'No se pudo recuperar el día anterior.' }, 502);
  }
});
