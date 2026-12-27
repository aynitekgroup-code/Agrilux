/**
 * src/lib/alcanceNavegacion.js
 *
 * Alcance de la navegación según la empresa activa del usuario.
 *
 * Pomalca usa únicamente el módulo Gestión (AgroTrack): Diagnóstico, Ciclo y
 * Parcela quedan fuera del menú y sus rutas redirigen al mapa de la flota.
 * Las demás empresas conservan la navegación completa.
 */

// Correo del administrador del sistema: conserva toda la navegación para poder
// revisar cualquier módulo aunque tenga Pomalca como empresa activa.
const ADMIN_EMAIL = 'aynitek.group@gmail.com';

// Empresas cuyos usuarios solo ven el módulo Gestión.
const EMPRESAS_SOLO_GESTION = ['pomalca'];

const normalizar = (valor) => String(valor || '').trim().toLowerCase();

/**
 * Indica si el usuario en sesión debe ver únicamente el módulo Gestión.
 *
 * @param {object} [params]
 * @param {string|null} [params.empresa_activa_id] id de la empresa activa
 * @param {Array<{id: string, nombre: string}>} [params.empresas_disponibles]
 * @param {string|null} [params.email] correo del usuario en sesión
 * @returns {boolean}
 */
export function soloModuloGestion({ empresa_activa_id, empresas_disponibles, email } = {}) {
  if (normalizar(email) === ADMIN_EMAIL) return false;
  const lista = Array.isArray(empresas_disponibles) ? empresas_disponibles : [];
  const activa = lista.find((empresa) => empresa?.id === empresa_activa_id);
  return EMPRESAS_SOLO_GESTION.includes(normalizar(activa?.nombre));
}

/** Sentinel falla cerrado mientras se cargan membresías y excluye Pomalca. */
export function puedeVerSentinel({ user, empresa_activa_id, empresas_disponibles, empresasCargadasUsuario } = {}) {
  if (!user?.uid || empresasCargadasUsuario !== user.uid || !empresa_activa_id) return false;
  const empresas = Array.isArray(empresas_disponibles) ? empresas_disponibles : [];
  const activa = empresas.find((e) => e.id === empresa_activa_id);
  return Boolean(activa) && !empresas.some((e) => normalizar(e.nombre) === 'pomalca');
}

/**
 * Herramientas satelitales (NAX): disponible para cualquier usuario en sesión,
 * aprobado y con una empresa activa. A diferencia de Sentinel, SÍ incluye a
 * Pomalca, porque el catálogo y el mapa están orientados a caña de azúcar.
 * Falla cerrado mientras se cargan las membresías.
 */
export function puedeVerNax({ user, empresa_activa_id, empresas_disponibles, empresasCargadasUsuario } = {}) {
  if (!user?.uid || empresasCargadasUsuario !== user.uid || !empresa_activa_id) return false;
  const empresas = Array.isArray(empresas_disponibles) ? empresas_disponibles : [];
  return Boolean(empresas.find((e) => e.id === empresa_activa_id));
}
