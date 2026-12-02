import { createClient } from '@supabase/supabase-js';

const supabaseUrl = String(import.meta.env.VITE_SUPABASE_URL || 'https://placeholder.supabase.co')
  .trim()
  .replace(/^['"]|['"]$/g, '')
  .replace(/\/+$/, '');
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'placeholder-key';

const customFetch = async (url, options = {}) => {
  let u = typeof url === 'string' ? url : url?.url ?? String(url);
  if (u && u.includes('supabase.co')) {
    u = u.replace(/https?:\/\/[a-z0-9]+\.supabase\.co/, '/api/supabase-proxy');
    const headers = new Headers(options.headers || {});
    if (!headers.has('apikey')) headers.set('apikey', supabaseKey);
    if (!headers.has('Authorization')) headers.set('Authorization', `Bearer ${supabaseKey}`);
    if (!headers.has('Accept')) headers.set('Accept', 'application/json');
    options = { ...options, headers };
  }
  // Tope de 25 s por petición: la base puede tardar más de 15 s cuando está
  // ocupada (recálculo de visitas, reportes). Sin tope, la pantalla de flota se
  // quedaba colgada en "Calculando..." y después sin unidades.
  const controller = new AbortController();
  const reloj = setTimeout(() => controller.abort(), 25000);
  const previo = options.signal;
  options = {
    ...options,
    signal: previo ? AbortSignal.any([previo, controller.signal]) : controller.signal,
  };
  try {
    const respuesta = await fetch(u, options);
    // 544/524 = Cloudflare cortó por timeout; 503 PGRST002 = el esquema de la
    // base no responde. Son fallos transitorios: reintentamos una vez con la
    // base ya desocupada en vez de dejar la pantalla sin datos.
    if ([524, 544, 503].includes(respuesta.status)) {
      clearTimeout(reloj);
      // Señal nueva: AbortSignal.any([...]) con el controlador anterior ya
      // abortado dejaría el reintento muerto al instante.
      const ctrl2 = new AbortController();
      const senal2 = previo ? AbortSignal.any([previo, ctrl2.signal]) : ctrl2.signal;
      await new Promise((resolver) => setTimeout(resolver, 1200));
      const reloj2 = setTimeout(() => ctrl2.abort(), 25000);
      try {
        return await fetch(u, { ...options, signal: senal2 });
      } finally {
        clearTimeout(reloj2);
      }
    }
    return respuesta;
  } catch (e) {
    // AbortError por nuestro tope de 25 s: reintento único antes de fallar.
    // Ojo: si la señal del llamador (p. ej. el de 15 s del periodo) abortó, el
    // AbortSignal.any queda abortado para siempre; hay que crear uno nuevo o el
    // reintento falla al instante con "signal is aborted without reason".
    if (controller.signal.aborted && !previo?.aborted) {
      const ctrl3 = new AbortController();
      await new Promise((resolver) => setTimeout(resolver, 1200));
      const reloj3 = setTimeout(() => ctrl3.abort(), 25000);
      try {
        return await fetch(u, { ...options, signal: ctrl3.signal });
      } finally {
        clearTimeout(reloj3);
      }
    }
    throw e;
  } finally {
    clearTimeout(reloj);
  }
};

let client;
try {
  client = createClient(supabaseUrl, supabaseKey, {
    global: { fetch: customFetch },
  });
} catch (e) {
  console.error('Error creating Supabase client:', e);
  client = {
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } })
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: null, error: new Error('Supabase not configured') })
        })
      })
    })
  };
}

export const supabase = client;
export default supabase;

// ── Comprobación de conexión a Supabase ─────────────────────────────────────
// Realiza una consulta ligera sin exponer datos de otros usuarios.
// Diferencia errores de red, autenticación y permisos RLS.
export async function checkConnection() {
  const resultado = {
    connected: false,
    error: null,
    type: null, // 'network' | 'auth' | 'rls' | 'unknown'
  };

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const { data, error } = await supabase
      .from('usuarios')
      .select('id')
      .limit(1)
      .abortSignal(controller.signal);

    clearTimeout(timeout);

    if (error) {
      const msg = String(error.message || '').toLowerCase();
      const code = String(error.code || '').toLowerCase();

      if (msg.includes('failed to fetch') || msg.includes('network') || msg.includes('timeout')) {
        resultado.type = 'network';
        resultado.error = 'No se pudo alcanzar el servidor de Supabase. Revisa tu conexión a internet.';
      } else if (msg.includes('invalid api key') || msg.includes('unauthorized') || code === '401') {
        resultado.type = 'auth';
        resultado.error = 'Credenciales de Supabase inválidas o expiradas.';
      } else if (msg.includes('row level security') || msg.includes('rls') || code === '42501') {
        resultado.type = 'rls';
        resultado.error = 'Supabase respondió, pero las políticas RLS bloquean la consulta.';
      } else {
        resultado.type = 'unknown';
        resultado.error = error.message || 'Error desconocido de Supabase.';
      }
      resultado.connected = false;
      return resultado;
    }

    resultado.connected = true;
    resultado.error = null;
    resultado.type = null;
    return resultado;
  } catch (e) {
    clearTimeout(timeout);
    const msg = String(e.message || '').toLowerCase();

    if (e.name === 'AbortError' || msg.includes('timeout')) {
      resultado.type = 'network';
      resultado.error = 'La conexión a Supabase excedió el tiempo de espera.';
    } else if (msg.includes('failed to fetch') || msg.includes('network')) {
      resultado.type = 'network';
      resultado.error = 'No se pudo alcanzar el servidor de Supabase. Revisa tu conexión a internet.';
    } else {
      resultado.type = 'unknown';
      resultado.error = e.message || 'Error inesperado al comprobar la conexión.';
    }
    resultado.connected = false;
    return resultado;
  }
}
