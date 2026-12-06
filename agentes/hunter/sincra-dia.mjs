// Sincronización de un día de Hunter: pide el recorrido completo (puntos cada
// ~30 s, incluidos los bufferizados) y lo acumula en el histórico propio.
//
// Clave: se inicia sesión UNA sola vez y se reutiliza para todas las unidades.
// Iniciar sesión por unidad provoca bloqueos del portal (demasiados logins).

import { iniciarSesion, leerRecorridoConCookies } from './cliente.mjs';
// @ts-ignore — módulo JavaScript compartido con las pruebas Node.
import { prepararRecorrido } from './parse-core.mjs';

/** Día anterior en hora de Perú (para el cron de las 6:30). */
export function diaAnteriorLima(ahora = new Date()) {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ahora);
  return new Date(Date.parse(`${hoy}T12:00:00Z`) - 86400000).toISOString().slice(0, 10);
}

/** Guarda una unidad completa sin superar el límite de 1000 de la RPC. */
export async function guardarLotesHunter(sb, empresa, filas, tamano = 500) {
  if (!Number.isInteger(tamano) || tamano < 1 || tamano > 1000) throw new Error('Tamaño de lote inválido.');
  let guardadas = 0;
  for (let i = 0; i < filas.length; i += tamano) {
    const { data, error } = await sb.rpc('agrotrack_hunter_guardar_posiciones', {
      p_empresa_id: empresa, p_unidades: filas.slice(i, i + tamano),
    });
    if (error) throw error;
    guardadas += Number(data || 0);
  }
  return guardadas;
}

/** Persiste únicamente el resumen agrupado entregado por Hunter. */
export async function guardarResumenHunter(sb, empresa, unidad, recorrido) {
  if (!recorrido.resumen_agrupado_disponible) throw new Error('Resumen agrupado Hunter no disponible.');
  const resumen = recorrido.resumen_hunter;
  if (!Object.values(resumen).some((valor) => valor != null && valor !== '')) return false;
  const { error } = await sb.from('agrotrack_hunter_reportes').upsert({
    empresa_id: empresa, equipo_id: String(unidad.equipo_id), unidad: unidad.unidad || null,
    desde: recorrido.desde, hasta: recorrido.hasta, resumen, actualizado_en: new Date().toISOString(),
  }, { onConflict: 'empresa_id,equipo_id,desde,hasta' });
  if (error) throw error;
  return true;
}

/** Filtra solo cierres diarios ausentes; no detecta huecos dentro de un día. */
export async function unidadesSinResumenHunter(sb, empresa, dia, unidades) {
  if (!unidades.length) return [];
  const { data, error } = await sb.from('agrotrack_hunter_reportes')
    .select('equipo_id')
    .eq('empresa_id', empresa)
    .eq('desde', `${dia}T00:00:00-05:00`)
    .eq('hasta', `${dia}T23:59:59-05:00`)
    .in('equipo_id', unidades.map((u) => String(u.equipo_id)));
  if (error) throw error;
  const existentes = new Set((data || []).map((r) => String(r.equipo_id)));
  return unidades.filter((u) => !existentes.has(String(u.equipo_id)));
}

/**
 * Sincroniza el día indicado para un lote de unidades.
 * Devuelve { dia, unidades, offset, equipos, guardadas, fallos }.
 */
export async function sincronizarDiaHunter(sb, empresa, usuario, password, dia, { offset = 0, limite = 25, incluirResumen = false, soloResumenesFaltantes = false } = {}) {
  const { data: unidades, error } = await sb
    .from('agrotrack_hunter_estado_vivo')
    .select('equipo_id,unidad')
    .eq('empresa_id', empresa)
    .order('equipo_id')
    .range(offset, offset + limite - 1);
  if (error) throw error;
  const seleccionadas = unidades || [];
  const lista = soloResumenesFaltantes
    ? await unidadesSinResumenHunter(sb, empresa, dia, seleccionadas)
    : seleccionadas;
  // No iniciar una sesión al proveedor si ya están todos los resúmenes.
  if (!lista.length) return { dia, unidades: seleccionadas.length, offset, equipos: 0, guardadas: 0, fallos: 0, resumenes: 0, fallosResumen: 0, omitidas: seleccionadas.length };
  const cookies = await iniciarSesion(usuario, password);
  let siguiente = 0;
  let guardadas = 0;
  let equipos = 0;
  let resumenes = 0;
  let fallosResumen = 0;
  const fallos = [];
  async function trabajador() {
    while (siguiente < lista.length) {
      const u = lista[siguiente++];
      try {
        const captura = await leerRecorridoConCookies(cookies, { equipo: String(u.equipo_id), dia }, undefined, { soloPuntos: !incluirResumen });
        const recorrido = prepararRecorrido(captura);
        if (incluirResumen) {
          try {
            if (await guardarResumenHunter(sb, empresa, u, recorrido)) resumenes += 1;
          } catch {
            fallosResumen += 1;
          }
        }
        const filas = recorrido.puntos.map((p) => ({
          equipo_id: String(u.equipo_id), punto_id: p.punto_id, unidad: u.unidad || null,
          fecha: p.fecha, latitud: p.latitud, longitud: p.longitud,
          velocidad_kmh: p.velocidad_kmh, ignicion: p.ignicion,
          direccion: p.direccion, grupo_id: p.clave_fuente || null,
        }));
        if (!filas.length) continue;
        // La RPC rechaza lotes >1000. Un equipo puede superar 1900 puntos
        // diarios: el lote completo fallaba y se perdía todo ese día.
        guardadas += await guardarLotesHunter(sb, empresa, filas);
        equipos += 1;
      } catch {
        fallos.push(String(u.equipo_id));
      }
    }
  }
  // 2 en paralelo: cada punto del día pesa y el runtime tiene poca memoria.
  await Promise.all([trabajador(), trabajador()]);
  return { dia, unidades: seleccionadas.length, offset, equipos, guardadas, fallos: fallos.length, resumenes, fallosResumen, omitidas: seleccionadas.length - lista.length };
}
