// Muestreo periódico de Hunter: guarda la fotografía completa cada ~2 minutos.
// A diferencia de `hunter-envivo` (prueba manual de una unidad), este muestreo
// acumula el histórico en `agrotrack_hunter_posiciones` para que el reporte
// diario tenga cobertura continua.
//
// Autenticación: header x-cron-secret (pg_cron). No acepta sesiones de usuario.
import { createClient } from 'npm:@supabase/supabase-js@2';
// @ts-ignore — módulos JavaScript compartidos con las pruebas Node.
import { leerEstadoHunter } from '../../../agentes/hunter/cliente.mjs';
// @ts-ignore
import { normalizarEstadoHunter } from '../../../agentes/hunter/estado-vivo.mjs';
// @ts-ignore
import { prepararMuestreoHunter } from '../../../agentes/hunter/muestreo.mjs';

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET');
  if (!secret || req.headers.get('x-cron-secret') !== secret) return json({ ok: false, error: 'No autorizado' }, 401);
  if (req.method !== 'POST') return json({ ok: false, error: 'Método no permitido' }, 405);
  const empresa = Deno.env.get('EMPRESA_ID');
  const usuario = Deno.env.get('HUNTER_USER');
  const password = Deno.env.get('HUNTER_PASSWORD');
  if (!empresa || !usuario || !password) return json({ ok: false, error: 'Faltan secretos de Hunter o empresa.' }, 503);
  try {
    const datos = await leerEstadoHunter(usuario, password);
    const unidades = normalizarEstadoHunter(datos);
    // Por defecto se muestrea toda la flota; HUNTER_MUESTRO_EQUIPO permite
    // restringirlo a un equipo mientras se valida la instalación.
    const soloEquipo = Deno.env.get('HUNTER_MUESTRO_EQUIPO');
    const seleccion = soloEquipo ? unidades.filter((v: { equipo_id: string }) => v.equipo_id === soloEquipo) : unidades;
    const { posiciones, sinFecha } = prepararMuestreoHunter(seleccion);
    if (!posiciones.length) return json({ ok: false, error: 'No hay posiciones válidas para guardar.', unidades: unidades.length, sin_fecha: sinFecha }, 422);
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const { data: guardadas, error: errPosiciones } = await sb.rpc('agrotrack_hunter_guardar_posiciones', { p_empresa_id: empresa, p_unidades: posiciones });
    if (errPosiciones) {
      console.error('Hunter: fallo al guardar el histórico de posiciones');
      return json({ ok: false, error: 'No se pudo guardar el histórico Hunter; revisa scripts/agrotrack-hunter-posiciones.sql.' }, 502);
    }
    // La última posición alimenta el mapa y el status; se guarda después para
    // que un fallo del histórico no deje el estado vivo atrasado.
    const { data: actualizadas, error: errEstado } = await sb.rpc('agrotrack_hunter_guardar_estado', { p_empresa_id: empresa, p_unidades: posiciones });
    if (errEstado) console.error('Hunter: fallo al actualizar el estado vivo');
    return json({
      ok: true,
      modo: soloEquipo ? 'equipo de prueba' : 'flota completa',
      unidades: unidades.length,
      posiciones: posiciones.length,
      guardadas,
      sin_fecha: sinFecha,
      estado: actualizadas ?? 0,
    });
  } catch {
    // No registrar cuerpos, cookies ni errores inesperados del proveedor.
    console.error('Hunter: fallo de lectura o escritura del muestreo');
    return json({ ok: false, error: 'No se pudo consultar o guardar Hunter; revisar autenticación y configuración.' }, 502);
  }
});