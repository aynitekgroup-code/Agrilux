// Cliente de lectura Hunter. La autenticación web no es una API oficial y
// debe validarse en la instalación antes de programar ejecuciones.
const BASE = 'https://mapas.hunter360.net';

function cookiesRespuesta(respuesta) {
  if (typeof respuesta.headers.getSetCookie !== 'function') throw new Error('El entorno no permite leer cookies de sesión.');
  return respuesta.headers.getSetCookie().map((c) => c.split(';', 1)[0]).filter(Boolean);
}
function combinarCookies(anteriores, nuevas) {
  const mapa = new Map();
  for (const cookie of [...anteriores, ...nuevas]) {
    const i = cookie.indexOf('=');
    if (i > 0) mapa.set(cookie.slice(0, i), cookie);
  }
  return [...mapa.values()];
}
function errorHunter(mensaje, codigo) {
  const e = new Error(mensaje);
  e.codigo = codigo;
  return e;
}
async function pedir(fetchFn, url, opciones = {}) {
  let respuesta;
  try {
    respuesta = await fetchFn(url, { ...opciones, redirect: 'manual', signal: AbortSignal.timeout(30000) });
  } catch (e) {
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw errorHunter('Hunter no respondió a tiempo.', 'timeout');
    throw e;
  }
  if (respuesta.status >= 500) throw errorHunter('Hunter no está disponible.', 'proveedor');
  return respuesta;
}

export async function iniciarSesion(usuario, password, fetchFn = fetch) {
  if (!usuario || !password) throw errorHunter('Faltan credenciales Hunter.', 'credenciales');
  let cookies = [];
  try {
    const inicial = await pedir(fetchFn, `${BASE}/login`);
    if (!inicial.ok) throw errorHunter('Hunter rechazó la página de inicio de sesión.', 'login');
    cookies = combinarCookies(cookies, cookiesRespuesta(inicial));
    const login = await pedir(fetchFn, `${BASE}/login`, {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: cookies.join('; ') },
      body: new URLSearchParams({ nick: usuario, passwd: password }),
    });
    if (login.status >= 400) throw errorHunter('Hunter rechazó el inicio de sesión.', 'login');
    cookies = combinarCookies(cookies, cookiesRespuesta(login));
    return cookies;
  } catch (e) {
    if (e?.codigo) throw e;
    throw errorHunter(e?.message || 'Hunter rechazó el inicio de sesión.', 'login');
  }
}

export async function leerEstadoHunter(usuario, password, fetchFn = fetch) {
  const cookies = await iniciarSesion(usuario, password, fetchFn);
  const lectura = await pedir(fetchFn, `${BASE}/Moviles/getVehiculos`, { headers: { cookie: cookies.join('; '), accept: 'application/json' } });
  if (!lectura.ok) throw new Error('Hunter no autorizó la consulta de unidades.');
  let datos;
  try { datos = await lectura.json(); } catch { throw new Error('Hunter no devolvió JSON de unidades; revisa el acceso o segundo factor.'); }
  if (!datos || typeof datos !== 'object' || Array.isArray(datos) || Object.keys(datos).length === 0) throw new Error('Hunter no devolvió unidades válidas.');
  return datos;
}

// Lectura del recorrido observado en el portal Hunter; no escribe en Agrilux.
export async function leerRecorridoHunter(usuario, password, { equipo, dia }, fetchFn = fetch, { soloPuntos = false } = {}) {
  const cookies = await iniciarSesion(usuario, password, fetchFn);
  return leerRecorridoConCookies(cookies, { equipo, dia }, fetchFn, { soloPuntos });
}

/** Igual que leerRecorridoHunter, pero reutiliza una sesión ya iniciada. */
export async function leerRecorridoConCookies(cookies, { equipo, dia }, fetchFn = fetch, { soloPuntos = false } = {}) {
  const fechaMs = Date.parse(`${dia}T00:00:00Z`);
  if (!/^\d+$/.test(String(equipo || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(dia || '') || !Number.isFinite(fechaMs) || new Date(fechaMs).toISOString().slice(0, 10) !== dia) {
    throw new Error('Equipo o fecha de recorrido inválidos.');
  }
  const fecha = dia.replaceAll('-', '/');
  const body = new URLSearchParams({ IdVehiculos: String(equipo), FechaIni: fecha, HoraIni: '00:00:00', FechaFin: fecha, HoraFin: '23:59:59', Puntos: 'true', Orientacion: 'false', Paradas: 'true', CellID: 'false', Panicos: 'false', Ignicion: 'true', Lugar: 'false', TiempoMinParada: '600', PuntosDescartados: 'false', AllowCreateStops: 'allow', Optimizar: 'denied', calc_use_engine: '0', average_speed: '0', calc_fuel_cons: '0', nueva_vista_activos: 'true', ShowMarkers: '1', SensorForTravel: 'velocidad', SensorId: '71', 'eventosPermitidos[all]': 'all', 'alertasPermitidos[all]': 'all' });
  async function consultar(agrupar) {
    const parametros = new URLSearchParams(body);
    parametros.set('AllowCreateStops', agrupar ? 'allow' : 'denied');
    const respuesta = await pedir(fetchFn, `${BASE}/Recorridos/trazarRecorridos`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: cookies.join('; '), accept: 'application/json' }, body: parametros });
    if (!respuesta.ok) throw errorHunter('Hunter rechazó la consulta del recorrido.', 'recorrido');
    let datos;
    try { datos = await respuesta.json(); } catch { throw errorHunter('Hunter no devolvió un recorrido JSON válido.', 'recorrido'); }
    const recorrido = datos?.[String(equipo)];
    // Hunter no incluye `data` (o no incluye la clave) cuando el equipo no tuvo
    // reportes ese día: es un día sin datos, no un error de consulta.
    if (!recorrido) return { data: [], data_trips: [] };
    if (!Array.isArray(recorrido.data)) return { ...recorrido, data: [] };
    return recorrido;
  }
  // Un reintento ante timeout o 5xx del proveedor: la consulta es de solo
  // lectura y el portal a veces tarda más de 30 s desde el centro de datos.
  let recorrido = null;
  let ultimoError = null;
  for (let intento = 0; intento < 2 && !recorrido; intento += 1) {
    try {
      recorrido = await consultar(false);
    } catch (e) {
      ultimoError = e?.codigo ? e : errorHunter(e?.message || 'Hunter rechazó la consulta del recorrido.', 'recorrido');
      if (ultimoError.codigo !== 'timeout' && ultimoError.codigo !== 'proveedor') break;
    }
  }
  if (!recorrido) throw ultimoError;
  // El resumen agrupado es evidencia separada; nunca añadir sus paradas como GPS.
  // `soloPuntos` evita esa segunda llamada cuando solo se necesita la traza
  // (tabla de horas y mapa): la consulta tarda la mitad.
  let agrupado = null;
  if (!soloPuntos) {
    try { agrupado = await consultar(true); } catch { /* El recorrido sin agrupar sigue disponible. */ }
  }
  return { fuente: 'hunter360', equipo: String(equipo), desde: `${dia}T00:00:00-05:00`, hasta: `${dia}T23:59:59-05:00`, recorrido, agrupado };
}
