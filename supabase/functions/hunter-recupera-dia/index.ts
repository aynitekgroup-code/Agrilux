// Re-consulta diaria del día anterior: recupera los puntos que el chip de Hunter
// bufferizó y sincronizó después de la medianoche. Autenticada con x-cron-secret.
import { createClient } from 'npm:@supabase/supabase-js@2';
// @ts-ignore — módulos JavaScript compartidos con las pruebas Node.
import { leerRecorridoHunter } from '../../../agentes/hunter/cliente.mjs';
// @ts-ignore
import { prepararRecorrido } from '../../../agentes/hunter/parse-core.mjs';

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
    const { data: unidades, error } = await sb.from('agrotrack_hunter_estado_vivo').select('equipo_id,unidad').eq('empresa_id', empresa).limit(1000);
    if (error) throw error;
    let guardadas = 0;
    let equipos = 0;
    const fallos: string[] = [];
    const lista = unidades || [];
    let siguiente = 0;
    async function trabajador() {
      while (siguiente < lista.length) {
        const u = lista[siguiente++];
        try {
          const captura = await leerRecorridoHunter(usuario, password, { equipo: String(u.equipo_id), dia }, undefined, { soloPuntos: true });
          const recorrido = prepararRecorrido(captura);
          const filas = recorrido.puntos.map((p) => ({
            equipo_id: String(u.equipo_id), punto_id: p.punto_id, unidad: u.unidad || null,
            fecha: p.fecha, latitud: p.latitud, longitud: p.longitud,
            velocidad_kmh: p.velocidad_kmh, ignicion: p.ignicion,
            direccion: p.direccion, grupo_id: p.clave_fuente || null,
          }));
          if (!filas.length) continue;
          const { data, error: err } = await sb.rpc('agrotrack_hunter_guardar_posiciones', { p_empresa_id: empresa, p_unidades: filas });
          if (err) throw err;
          guardadas += Number(data || 0);
          equipos += 1;
        } catch {
          fallos.push(String(u.equipo_id));
        }
      }
    }
    // 5 en paralelo: 80 unidades a ~4 s cada una caben en el timeout del cron.
    await Promise.all([trabajador(), trabajador(), trabajador(), trabajador(), trabajador()]);
    return json({ ok: true, dia, unidades: (unidades || []).length, equipos, guardadas, fallos: fallos.length });
  } catch {
    console.error('Hunter: fallo en la re-consulta diaria');
    return json({ ok: false, error: 'No se pudo recuperar el día anterior.' }, 502);
  }
});