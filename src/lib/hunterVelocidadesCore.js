/**
 * Núcleo puro del reporte de velocidades (sin red): se prueba con node.
 * La velocidad viene en km/h desde el proveedor; no se calcula por distancia.
 */

export const UMBRAL_VELOCIDAD_DEFECTO = 30; // km/h: zona de campo con camionetas.
export const LIMITE_DIAS_VELOCIDADES = 7;

const ms = (iso) => Date.parse(iso || '');

/** Agrupa puntos consecutivos sobre el umbral en eventos de exceso. */
export function eventosExceso(puntos, umbral = UMBRAL_VELOCIDAD_DEFECTO) {
  const ordenados = [...(puntos || [])]
    .filter((p) => Number.isFinite(ms(p.fecha)))
    .sort((a, b) => ms(a.fecha) - ms(b.fecha));
  const eventos = [];
  let actual = null;
  for (const p of ordenados) {
    if (p.velocidad == null || p.velocidad === '' || !Number.isFinite(Number(p.velocidad)) || Number(p.velocidad) < 0) {
      if (actual) eventos.push(actual);
      actual = null;
      continue;
    }
    const v = Number(p.velocidad);
    if (v > umbral) {
      if (!actual) actual = { inicio: p.fecha, fin: p.fecha, velocidad_max: v, latitud: p.latitud, longitud: p.longitud, direccion: p.direccion || '', puntos: 0 };
      actual.fin = p.fecha;
      actual.puntos += 1;
      if (v > actual.velocidad_max) {
        actual.velocidad_max = v;
        actual.latitud = p.latitud;
        actual.longitud = p.longitud;
        actual.direccion = p.direccion || actual.direccion;
      }
    } else if (actual) {
      eventos.push(actual);
      actual = null;
    }
  }
  if (actual) eventos.push(actual);
  return eventos.map((e) => ({ ...e, segundos: Math.max(0, (ms(e.fin) - ms(e.inicio)) / 1000) }));
}

/** Estadísticas por unidad + eventos de exceso. */
export function resumenVelocidades(puntos, umbral = UMBRAL_VELOCIDAD_DEFECTO) {
  const velocidades = (puntos || [])
    .filter((p) => p.velocidad != null && p.velocidad !== '')
    .map((p) => Number(p.velocidad)).filter((v) => Number.isFinite(v) && v >= 0);
  const enMovimiento = velocidades.filter((v) => v > 0);
  const eventos = eventosExceso(puntos, umbral);
  const sobreUmbral = eventos.reduce((s, e) => s + e.segundos, 0);
  const maximo = velocidades.length ? Math.max(...velocidades) : null;
  const eventoMax = eventos.find((e) => e.velocidad_max === maximo) || null;
  return {
    velocidad_max: maximo,
    velocidad_promedio_movimiento: enMovimiento.length ? enMovimiento.reduce((a, b) => a + b, 0) / enMovimiento.length : null,
    eventos: eventos.length,
    segundos_sobre_umbral: sobreUmbral,
    geocerca_max: eventoMax?.geocerca || null,
    direccion_max: eventoMax?.direccion || '',
    detalle: eventos,
  };
}
