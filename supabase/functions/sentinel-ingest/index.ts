import { createClient } from 'npm:@supabase/supabase-js@2';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
});
const valido = (v: unknown, min: number, max: number) =>
  v === null || v === undefined || (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max);

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  const token = req.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/i)?.[1];
  const id = req.headers.get('x-device-id');
  if (!token || !id || !/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'No autorizado' }, 401);
  if (Number(req.headers.get('content-length') || 0) > 4096) return json({ error: 'Contenido demasiado grande' }, 413);
  try {
    const raw = await req.text();
    if (raw.length > 4096) return json({ error: 'Contenido demasiado grande' }, 413);
    const d = JSON.parse(raw);
    const fecha = typeof d.fecha === 'string' && /(?:Z|[+-]\d\d:\d\d)$/i.test(d.fecha) ? Date.parse(d.fecha) : NaN;
    if (!Number.isFinite(fecha) || fecha > Date.now() + 300000 || fecha < Date.now() - 30 * 86400000
      || typeof d.secuencia !== 'string' || !/^[\w.-]{1,100}$/.test(d.secuencia)
      || !valido(d.temperatura_aire, -40, 85) || !valido(d.humedad_relativa, 0, 100)
      || !valido(d.humedad_suelo, 0, 100) || !valido(d.temperatura_suelo, -55, 125)
      || !valido(d.bateria_v, 0, 30)
      || !valido(d.temperatura_foliar, -40, 85) || !valido(d.humedad_foliar, 0, 100)
      || (d.gps_lat != null && (typeof d.gps_lat !== 'number' || d.gps_lat < -90 || d.gps_lat > 90))
      || (d.gps_lon != null && (typeof d.gps_lon !== 'number' || d.gps_lon < -180 || d.gps_lon > 180))
      || (d.origen != null && !['dispositivo', 'simulador'].includes(d.origen))
      || (d.foliar_mojado != null && typeof d.foliar_mojado !== 'boolean')
      || (d.humedad_suelo != null && !['relativa', 'volumetrica_calibrada'].includes(d.suelo_tipo))
      || (d.suelo_tipo != null && !['relativa', 'volumetrica_calibrada'].includes(d.suelo_tipo))
      || [d.temperatura_aire, d.humedad_relativa, d.humedad_suelo, d.temperatura_suelo,
          d.temperatura_foliar, d.humedad_foliar, d.foliar_mojado, d.bateria_v].every((x) => x == null)) {
      return json({ error: 'Medición inválida' }, 422);
    }
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
    const hash = Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, '0')).join('');
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const { data: device, error } = await db.from('sentinel_dispositivos').select('id,empresa_id')
      .eq('id', id).eq('token_hash', hash).eq('simulado', false).maybeSingle();
    if (error || !device) return json({ error: 'No autorizado' }, 401);
    const { error: err } = await db.from('sentinel_mediciones').insert({
      dispositivo_id: device.id, empresa_id: device.empresa_id, fecha: new Date(fecha).toISOString(),
      secuencia: d.secuencia, temperatura_aire: d.temperatura_aire ?? null,
      humedad_relativa: d.humedad_relativa ?? null, humedad_suelo: d.humedad_suelo ?? null,
      suelo_tipo: d.suelo_tipo ?? null, temperatura_suelo: d.temperatura_suelo ?? null,
      foliar_mojado: d.foliar_mojado ?? null, bateria_v: d.bateria_v ?? null,
      temperatura_foliar: d.temperatura_foliar ?? null, humedad_foliar: d.humedad_foliar ?? null,
      gps_lat: d.gps_lat ?? null, gps_lon: d.gps_lon ?? null,
      // Los datos del simulador se marcan aquí; nunca se confunden con hardware real.
      origen: d.origen === 'simulador' ? 'simulador' : 'dispositivo',
    });
    if (err?.code === '23505') return json({ ok: true, duplicado: true });
    if (err) return json({ error: 'No se pudo guardar la medición' }, 500);
    return json({ ok: true, duplicado: false }, 201);
  } catch {
    return json({ error: 'Solicitud inválida o servicio no disponible' }, 400);
  }
});
