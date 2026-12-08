// ---------------------------------------------------------------------------
// sentinel-whatsapp — Agrilux Sentinel AI
// Edge Function única (Supabase/Deno) para WhatsApp Business Cloud API.
// Rutas:
//   GET  /functions/v1/sentinel-whatsapp              → verificación del webhook
//   POST /functions/v1/sentinel-whatsapp              → mensajes entrantes (asistente)
//   POST /functions/v1/sentinel-whatsapp?accion=alertas  → envía alertas pendientes
//   POST /functions/v1/sentinel-whatsapp?accion=reporte  → reporte diario/semanal
//
// MODO SIMULACIÓN: sin WHATSAPP_TOKEN no se llama a Meta. Todo se registra
// con estado 'simulado' en sentinel_mensajes. Activación real: configurar
// WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID y WHATSAPP_VERIFY_TOKEN como
// secrets del proyecto y aprobar las plantillas en Meta (ver
// docs/sentinel-arquitectura-2026-12-08.md).
//
// El webhook exige un secreto para las acciones internas (x-cron-secret ==
// CRON_SECRET); los mensajes entrantes de Meta se validan con la firma
// hub.signature cuando WHATSAPP_APP_SECRET está configurado.
// ---------------------------------------------------------------------------
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  textoAlerta, textoReporteDiario, textoReporteSemanal,
  claveAlerta, claveReporte, debeReintentar, prepararEnvio, MAX_INTENTOS,
} from './mensajes.js';
import { responder } from './asistente.js';

const CABEZERAS = {
  'content-type': 'application/json; charset=utf-8',
  'access-control-allow-origin': '*',
};
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: CABEZERAS });

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

const TOKEN = Deno.env.get('WHATSAPP_TOKEN') || '';
const PHONE_ID = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID') || '';
const VERIFY_TOKEN = Deno.env.get('WHATSAPP_VERIFY_TOKEN') || '';
const APP_SECRET = Deno.env.get('WHATSAPP_APP_SECRET') || '';
const CRON_SECRET = Deno.env.get('CRON_SECRET') || '';
const MODO = TOKEN && PHONE_ID ? 'produccion' : 'simulacion';

/** ¿Este request interno está autorizado? (acciones de cron/panel) */
function autorizadoInterno(req: Request): boolean {
  const clave = req.headers.get('x-cron-secret') || '';
  if (!CRON_SECRET || !clave) return false;
  let i = 0;
  if (clave.length !== CRON_SECRET.length) return false;
  for (i = 0; i < clave.length; i += 1) if (clave.charCodeAt(i) !== CRON_SECRET.charCodeAt(i)) return false;
  return true;
}

/** Firma X-Hub-Signature-256 de Meta (solo si hay APP_SECRET). */
async function firmaValida(req: Request, cuerpo: string): Promise<boolean> {
  if (!APP_SECRET) return true; // sin secreto configurado no se puede verificar
  const esperado = req.headers.get('x-hub-signature-256') || '';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(APP_SECRET),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(cuerpo));
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const calc = `sha256=${hex}`;
  if (esperado.length !== calc.length) return false;
  let dif = 0;
  for (let i = 0; i < esperado.length; i += 1) dif |= esperado.charCodeAt(i) ^ calc.charCodeAt(i);
  return dif === 0;
}

/** Guarda el mensaje en el historial. Un duplicado (clave única) no se repite. */
async function guardarMensaje(m: ReturnType<typeof prepararEnvio>, extra: Record<string, unknown> = {}) {
  const { error } = await db.from('sentinel_mensajes').insert({ ...m, ...extra });
  if (error && error.code !== '23505') console.error('sentinel-whatsapp: no se pudo guardar', error.message);
  return !error;
}

/**
 * Transmite (o simula) un mensaje a un destinatario.
 * Con credenciales: POST a Graph API; sin ellas: estado 'simulado'.
 */
async function transmitir(destinatario: string, cuerpo: string): Promise<{ ok: boolean; estado: string; error: string | null }> {
  if (MODO !== 'produccion') return { ok: true, estado: 'simulado', error: null };
  try {
    const r = await fetch(`https://graph.facebook.com/v20.0/${PHONE_ID}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp', to: destinatario.replace(/^\+/, ''),
        type: 'text', text: { preview_url: false, body: cuerpo },
      }),
    });
    const data = await r.json().catch(() => ({}));
    if (r.ok) return { ok: true, estado: 'enviado', error: null };
    return { ok: false, estado: 'error', error: `${r.status} ${JSON.stringify(data).slice(0, 200)}` };
  } catch (e) {
    return { ok: false, estado: 'error', error: String((e as Error).message).slice(0, 200) };
  }
}

/** Registra + transmite + reintenta según las reglas de mensajes.js. */
async function enviarMensaje(m: ReturnType<typeof prepararEnvio>, extra: Record<string, unknown> = {}) {
  const guardado = await guardarMensaje(m, extra);
  if (!guardado) return { enviado: false, duplicado: true, estado: 'duplicado' };
  const r = await transmitir(m.destinatario, m.cuerpo);
  await db.from('sentinel_mensajes')
    .update({ estado: r.estado, intentos: 1, ultimo_error: r.error, enviado_en: r.ok ? new Date().toISOString() : null })
    .eq('destinatario', m.destinatario).eq('clave_duplicado', m.clave_duplicado ?? '\u0000');
  return { enviado: r.ok, duplicado: false, estado: r.estado, error: r.error };
}

/** Destinatarios activos con consentimiento (opcionalmente de un fundo). */
async function destinatarios(empresaId: string, fundo?: string) {
  let q = db.from('sentinel_destinatarios')
    .select('telefono, nombre, fundo').eq('empresa_id', empresaId)
    .eq('activo', true).eq('consentimiento', true);
  if (fundo) q = q.or(`fundo.is.null,fundo.eq.${fundo}`);
  const { data } = await q;
  return data || [];
}

/** Acción: envía las alertas pendientes de nivel >= moderado. */
async function accionAlertas(req: Request) {
  if (!autorizadoInterno(req)) return json({ error: 'No autorizado' }, 401);
  const cuerpo = await req.json().catch(() => ({}));
  const empresaId = cuerpo.empresa_id;
  if (!empresaId) return json({ error: 'Falta empresa_id' }, 422);

  const { data: alertas } = await db.from('sentinel_alertas').select('*')
    .eq('empresa_id', empresaId).eq('validacion', 'pendiente')
    .in('nivel', ['moderado', 'alto', 'critico']).order('created_at', { ascending: false }).limit(50);
  const { data: fundos } = await db.from('sentinel_dispositivos')
    .select('id, fundo, sector, empresa_id').eq('empresa_id', empresaId);

  const resultados = [];
  for (const alerta of alertas || []) {
    const disp = (fundos || []).find((d) => d.id === alerta.dispositivo_id);
    const texto = textoAlerta(alerta, { fundo: disp?.fundo, sector: disp?.sector });
    const lista = await destinatarios(empresaId, disp?.fundo);
    for (const dest of lista) {
      const r = await enviarMensaje(prepararEnvio({
        destinatario: dest.telefono, tipo: 'alerta', cuerpo: texto,
        claveDuplicado: claveAlerta(alerta, dest.telefono), alertaId: alerta.id,
      }), { empresa_id: empresaId });
      resultados.push({ alerta: alerta.id, telefono: dest.telefono, ...r });
    }
    if (!lista.length) resultados.push({ alerta: alerta.id, estado: 'sin_destinatarios' });
  }
  return json({ modo: MODO, enviados: resultados });
}

/** Acción: reporte diario o semanal del resumen que arma el llamador. */
async function accionReporte(req: Request) {
  if (!autorizadoInterno(req)) return json({ error: 'No autorizado' }, 401);
  const cuerpo = await req.json().catch(() => ({}));
  const { empresa_id: empresaId, tipo = 'reporte_diario', periodo, fundo, resumen } = cuerpo;
  if (!empresaId || !resumen) return json({ error: 'Falta empresa_id o resumen' }, 422);
  const texto = tipo === 'reporte_semanal'
    ? textoReporteSemanal(resumen, { fundo })
    : textoReporteDiario(resumen, { fundo });
  const lista = await destinatarios(empresaId, fundo);
  const resultados = [];
  for (const dest of lista) {
    const r = await enviarMensaje(prepararEnvio({
      destinatario: dest.telefono, tipo, cuerpo: texto,
      claveDuplicado: claveReporte(tipo, periodo || new Date().toISOString().slice(0, 10), dest.telefono),
    }), { empresa_id: empresaId });
    resultados.push({ telefono: dest.telefono, ...r });
  }
  return json({ modo: MODO, tipo, enviados: resultados, texto_simulado: MODO === 'simulacion' ? texto : undefined });
}

/** Mensaje entrante desde el asistente conversacional. */
async function mensajeEntrante(payload: any) {
  const entrada = payload?.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
  const telefono = entrada?.from;
  const texto = entrada?.text?.body;
  if (!telefono || !texto) return json({ ok: true, ignorado: true });

  // Conversación guardada (entrada) — el historial queda en la BD.
  // La empresa se resuelve por el destinatario autorizado (consentimiento).
  const { data: membresia } = await db.rpc('sentinel_empresa_de_telefono', { p_telefono: telefono });
  const empresaId = typeof membresia === 'string' && membresia ? membresia : null;
  if (empresaId) {
    await db.from('sentinel_conversacion').insert({ empresa_id: empresaId, telefono, direccion: 'entrada', texto });
  }

  // Datos reales de la BD para responder (el asistente no inventa).
  const datos: any = {};
  if (empresaId) {
    const { data: disp } = await db.from('sentinel_dispositivos')
      .select('id, nombre, fundo, intervalo_min').eq('empresa_id', empresaId).eq('activo', true).limit(50);
    const ids = (disp || []).map((d) => d.id);
    if (ids.length) {
      const { data: lecturas } = await db.from('sentinel_mediciones')
        .select('*').in('dispositivo_id', ids)
        .gte('fecha', new Date(Date.now() - 24 * 3600 * 1000).toISOString())
        .order('fecha', { ascending: false }).limit(500);
      datos.ultimaLectura = lecturas?.[0] || null;
      datos.lecturasHoy = lecturas || [];
      datos.dispositivos = (disp || []).map((d) => {
        const ult = lecturas?.find((l) => l.dispositivo_id === d.id);
        return { ...d, ultima_lectura: ult?.fecha, bateria_v: ult?.bateria_v, conexion: ult ? 'conectado' : 'sin_reporte' };
      });
      datos.fundo = disp?.[0]?.fundo || null;
    }
    const { data: alertas } = await db.from('sentinel_alertas').select('*')
      .eq('empresa_id', empresaId).eq('validacion', 'pendiente').order('created_at', { ascending: false }).limit(20);
    datos.alertas = alertas || [];
    const { data: reglas } = await db.from('sentinel_reglas')
      .select('clave, parametros').eq('empresa_id', empresaId).eq('estado', 'aprobada');
    datos.reglas = Object.fromEntries((reglas || []).map((r) => [r.clave, r.parametros]));
  }

  const r = responder(texto, datos);

  // Validación de alertas desde WhatsApp (acción registrada, con autor).
  if (empresaId && r.datos?.alerta && r.datos.accion) {
    const accion = r.datos.accion === 'confirmar' ? 'confirmada' : 'descartada';
    await db.from('sentinel_alertas').update({
      validacion: accion, validada_por: telefono, validada_en: new Date().toISOString(),
      falsa_alarma: accion === 'descartada',
    }).eq('id', r.datos.alerta.id).eq('empresa_id', empresaId);
  }

  if (empresaId) {
    await db.from('sentinel_conversacion').insert({ empresa_id: empresaId, telefono, direccion: 'salida', texto: r.texto, intencion: r.intencion });
  }

  // Envío real solo con credenciales; si no, queda simulado.
  const estado = MODO === 'produccion' ? (await transmitir(telefono, r.texto)).estado : 'simulado';
  if (empresaId) {
    await guardarMensaje(prepararEnvio({
      destinatario: telefono, tipo: 'asistente', cuerpo: r.texto,
      claveDuplicado: null,
    }), { empresa_id: empresaId, estado });
  }
  return json({ ok: true, modo: MODO, intencion: r.intencion, respuesta: r.texto, estado });
}

Deno.serve(async (req) => {
  const url = new URL(req.url);

  // 1) Verificación del webhook (GET) con el token acordado con Meta.
  if (req.method === 'GET') {
    const modo = url.searchParams.get('hub.mode');
    const token = url.searchParams.get('hub.verify_token');
    const challenge = url.searchParams.get('hub.challenge');
    if (modo === 'subscribe' && VERIFY_TOKEN && token === VERIFY_TOKEN) {
      return new Response(challenge || '', { status: 200, headers: { 'content-type': 'text/plain' } });
    }
    return json({ service: 'sentinel-whatsapp', modo: MODO, rutas: ['GET verificación', 'POST webhook', '?accion=alertas', '?accion=reporte'] });
  }

  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  const accion = url.searchParams.get('accion');
  if (accion === 'alertas') return accionAlertas(req);
  if (accion === 'reporte') return accionReporte(req);

  // 2) Webhook de Meta: validar firma y despachar al asistente.
  const cuerpo = await req.text();
  if (!(await firmaValida(req, cuerpo))) return json({ error: 'Firma inválida' }, 401);
  try {
    return await mensajeEntrante(JSON.parse(cuerpo));
  } catch (e) {
    console.error('sentinel-whatsapp: error', e);
    return json({ error: 'Error interno' }, 500);
  }
});
