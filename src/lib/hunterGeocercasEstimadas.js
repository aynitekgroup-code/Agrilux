// Estimación para diagnóstico, no liquidación. Las coordenadas GeoJSON van en
// orden longitud, latitud; se respetan huecos y multipolígonos.
//
// Reglas alineadas con el motor de Zonar (agrotrack_visitas_geocerca_calc):
//   - el estado del tramo es el del PUNTO FINAL (mismo criterio que el resto de
//     la flota), no hace falta que coincida con el punto inicial;
//   - un punto puede caer en VARIAS geocercas solapadas y suma en todas (cada
//     geocerca reporta su propio tiempo, igual que Zonar);
//   - no hay continuidad por encima de 10 minutos (600 s).
// El tiempo con estado conocido pero fuera de toda geocerca no es «sin
// determinar»: se reporta en la fila «Fuera de geocerca».

export const MAX_INTERVALO_SEGUNDOS = 600;
export const GEO_FUERA = 'Fuera de geocerca';

function dentroAnillo(x, y, anillo) {
  if (!Array.isArray(anillo) || anillo.length < 4) return false;
  let dentro = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i], [xj, yj] = anillo[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}
function dentroPoligono(x, y, poligono) {
  return Array.isArray(poligono) && dentroAnillo(x, y, poligono[0]) && !poligono.slice(1).some((anillo) => dentroAnillo(x, y, anillo));
}
function contiene(punto, geometria) {
  if (geometria?.type === 'Polygon') return dentroPoligono(punto.longitud, punto.latitud, geometria.coordinates);
  if (geometria?.type === 'MultiPolygon') return geometria.coordinates.some((poligono) => dentroPoligono(punto.longitud, punto.latitud, poligono));
  return false;
}

// Geocercas que contienen la posición observada, incluidas superposiciones.
export function geocercasPuntoHunter(punto, geocercas) {
  if (!Number.isFinite(punto?.latitud) || !Number.isFinite(punto?.longitud)) return [];
  return (geocercas || []).filter((g) => g?.geometria && contiene(punto, g.geometria)).map((g) => g.nombre).filter(Boolean);
}
function estado(punto) {
  if (punto.ignicion === false) return 'apagado';
  if (punto.ignicion !== true || punto.velocidad_kmh == null || !Number.isFinite(punto.velocidad_kmh) || punto.velocidad_kmh < 0) return null;
  return punto.velocidad_kmh === 0 ? 'detenido' : punto.velocidad_kmh <= 5 ? 'ralenti' : 'movimiento';
}

// Hipótesis de continuidad, no comprobación de los eventos intermedios.
function distanciaMetros(a, b) {
  if (![a.latitud, a.longitud, b.latitud, b.longitud].every(Number.isFinite)) return Infinity;
  const rad = Math.PI / 180;
  const dLat = (b.latitud - a.latitud) * rad, dLon = (b.longitud - a.longitud) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitud * rad) * Math.cos(b.latitud * rad) * Math.sin(dLon / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const filaVacia = (id, geocerca) => ({ id, geocerca, apagado: 0, detenido: 0, ralenti: 0, movimiento: 0 });
const sumar = (fila, estadoTramo, segundos) => { fila[estadoTramo] += segundos; };

export function estimarHunterPorGeocerca(puntos, geocercas, maxIntervaloSegundos = MAX_INTERVALO_SEGUNDOS) {
  const ordenados = [...puntos].sort((a, b) => Date.parse(a.fecha) - Date.parse(b.fecha));
  const activas = (geocercas || []).filter((g) => g && typeof g.id === 'string' && g.geometria);
  const geocercasDe = (p) => activas.filter((g) => contiene(p, g.geometria));
  const grupos = new Map();
  const fuera = filaVacia(null, GEO_FUERA);
  let fueraSegundos = 0;
  const hipotesis = [];
  const intervalos = [];
  let cubierto = 0;
  let incierto = 0;
  for (let i = 1; i < ordenados.length; i++) {
    const a = ordenados[i - 1], b = ordenados[i];
    const segundos = (Date.parse(b.fecha) - Date.parse(a.fecha)) / 1000;
    if (!Number.isFinite(segundos) || segundos <= 0) continue;
    const ga = geocercasDe(a), gb = geocercasDe(b);
    const estadoTramo = estado(b);
    const base = { inicio: a.fecha, fin: b.fecha, segundos, estado: estadoTramo, hipotesis: false };
    if (segundos > maxIntervaloSegundos || !estadoTramo) {
      incierto += segundos;
      if (segundos > maxIntervaloSegundos && segundos <= 5400 && ga.length === 1 && gb.length === 1 && ga[0].id === gb[0].id
        && a.ignicion === false && (b.ignicion === false || (b.ignicion === true && b.evento === 'Ignición ON'))
        && a.velocidad_kmh === 0 && b.velocidad_kmh === 0 && distanciaMetros(a, b) <= 100) {
        hipotesis.push({ inicio: a.fecha, fin: b.fecha, segundos, geocerca: ga[0].nombre, geocerca_id: ga[0].id });
      }
      continue;
    }
    cubierto += segundos;
    // Si el punto final está dentro de alguna geocerca, el tramo suma en todas
    // (solapes incluidos). Si solo el inicial estaba dentro, la unidad salió en
    // ese tramo: se atribuye a esa geocerca. Si ninguno lo está, es «fuera».
    const destino = gb.length ? gb : ga;
    if (!destino.length) {
      sumar(fuera, estadoTramo, segundos);
      fueraSegundos += segundos;
      intervalos.push({ ...base, geocerca: GEO_FUERA, geocerca_id: null });
      continue;
    }
    for (const g of destino) {
      const fila = grupos.get(g.id) || filaVacia(g.id, g.nombre);
      sumar(fila, estadoTramo, segundos);
      grupos.set(g.id, fila);
    }
    intervalos.push({ ...base, geocerca: destino[0].nombre, geocerca_id: destino[0].id });
  }
  const primera = ordenados.length ? ordenados[0].fecha : null;
  const ultima = ordenados.length ? ordenados[ordenados.length - 1].fecha : null;
  return {
    filas: [...grupos.values()],
    filasFuera: fueraSegundos > 0 ? [fuera] : [],
    cubierto, incierto, primera, ultima,
    hipotesisApagado: hipotesis, intervalos,
  };
}

/** Tramos contiguos con igual estado, geocerca y nivel de hipótesis. */
export function intervalosHunter(estimacion, incluirHipotesis = false) {
  const tramos = [...(estimacion?.intervalos || []), ...(incluirHipotesis ? (estimacion?.hipotesisApagado || []).map((h) => ({ ...h, estado: 'apagado', hipotesis: true })) : [])]
    .sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio));
  return tramos.reduce((resultado, tramo) => {
    const anterior = resultado.at(-1);
    if (anterior && Date.parse(anterior.fin) === Date.parse(tramo.inicio) && anterior.geocerca_id === tramo.geocerca_id && anterior.estado === tramo.estado && anterior.hipotesis === tramo.hipotesis) {
      anterior.fin = tramo.fin;
      anterior.segundos += tramo.segundos;
    } else resultado.push({ ...tramo });
    return resultado;
  }, []);
}

/** Recorta intervalos ya clasificados, sin inventar puntos en los límites. */
export function recortarEstimacionHunter(estimacion, desde, hasta) {
  if (!estimacion) return null;
  const inicio = Date.parse(desde), fin = Date.parse(hasta);
  if (!Number.isFinite(inicio) || !Number.isFinite(fin) || fin <= inicio) return null;
  const recortar = (h) => {
    const a = Math.max(inicio, Date.parse(h.inicio)), b = Math.min(fin, Date.parse(h.fin));
    return Number.isFinite(a) && Number.isFinite(b) && b > a ? { ...h, inicio: new Date(a).toISOString(), fin: new Date(b).toISOString(), segundos: (b - a) / 1000 } : null;
  };
  const intervalos = (estimacion.intervalos || []).map(recortar).filter(Boolean);
  const hipotesisApagado = (estimacion.hipotesisApagado || []).map(recortar).filter(Boolean);
  const grupos = new Map();
  const fuera = filaVacia(null, GEO_FUERA);
  let fueraSegundos = 0;
  let cubierto = 0;
  for (const t of intervalos) {
    cubierto += t.segundos;
    if (!t.geocerca_id) { sumar(fuera, t.estado, t.segundos); fueraSegundos += t.segundos; continue; }
    const fila = grupos.get(t.geocerca_id) || filaVacia(t.geocerca_id, t.geocerca);
    sumar(fila, t.estado, t.segundos);
    grupos.set(t.geocerca_id, fila);
  }
  const pIni = estimacion?.primera ? Date.parse(estimacion.primera) : NaN;
  const pFin = estimacion?.ultima ? Date.parse(estimacion.ultima) : NaN;
  return {
    filas: [...grupos.values()],
    filasFuera: fueraSegundos > 0 ? [fuera] : [],
    intervalos, hipotesisApagado, cubierto, incierto: 0,
    // El tramo observado se recorta, no se acorta: los huecos del rango siguen
    // siendo huecos (y el escenario de apagado los usa).
    primera: Number.isFinite(pIni) ? new Date(Math.max(inicio, pIni)).toISOString() : null,
    ultima: Number.isFinite(pFin) ? new Date(Math.min(fin, pFin)).toISOString() : null,
  };
}

/** Cobertura del periodo solicitado: nunca interpretar huecos como cero medido. */
export function coberturaHunter(puntos, estimacion, desde, hasta, ahora = Date.now()) {
  const inicio = Date.parse(desde);
  const finDia = Date.parse(hasta);
  const fin = Math.max(inicio, Math.min(finDia, ahora));
  if (!Number.isFinite(inicio) || !Number.isFinite(finDia) || !Number.isFinite(ahora) || finDia <= inicio) return null;
  const total = (fin - inicio) / 1000;
  const instantes = puntos.map((p) => Date.parse(p.fecha)).filter((t) => Number.isFinite(t) && t >= inicio && t <= fin).sort((a, b) => a - b);
  // Tramo observado: intersección de [primer punto, último punto] con el rango.
  // Con la tabla filtrada por horario los puntos ya no llegan, así que se usan
  // los extremos guardados en la estimación.
  const pIni = instantes.length ? instantes[0] : (estimacion?.primera ? Date.parse(estimacion.primera) : NaN);
  const pFin = instantes.length ? instantes.at(-1) : (estimacion?.ultima ? Date.parse(estimacion.ultima) : NaN);
  const obsIni = Number.isFinite(pIni) ? Math.max(inicio, pIni) : inicio;
  const obsFin = Number.isFinite(pFin) ? Math.min(fin, pFin) : fin;
  const entre = Math.max(0, (obsFin - obsIni) / 1000);
  const asignado = Number.isFinite(estimacion?.cubierto)
    ? estimacion.cubierto
    : [...(estimacion?.filas || []), ...(estimacion?.filasFuera || [])].reduce((s, f) => s + f.apagado + f.detenido + f.ralenti + f.movimiento, 0);
  if (!Number.isFinite(asignado) || asignado < 0 || asignado > total) return null;
  return {
    total, totalDia: (finDia - inicio) / 1000, pendiente: (finDia - fin) / 1000, corte: fin,
    asignado, inciertoEntre: estimacion?.incierto ?? 0,
    // Bordes del día sin ningún reporte (antes del primero / después del último).
    sinCoberturaExterna: Math.max(0, total - entre),
    // «Sin determinar» = huecos DENTRO del tramo observado (sin datos o con
    // estado desconocido). Los bordes se informan por separado.
    sinAsignar: Math.max(0, entre - asignado),
    porcentaje: total ? 100 * asignado / total : 0,
  };
}

/** Escenario alternativo: continuidad de apagado suponiendo ausencia de eventos
 * no recibidos. No modifica el balance conservador ni el resumen de Hunter. */
export function escenarioApagadoHunter(estimacion, cobertura) {
  if (!cobertura || !estimacion || !Array.isArray(estimacion.hipotesisApagado)) return null;
  const grupos = new Map();
  let anterior = -Infinity, total = 0;
  for (const h of [...estimacion.hipotesisApagado].sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio))) {
    const inicio = Date.parse(h.inicio), fin = Date.parse(h.fin);
    if (!Number.isFinite(inicio) || !Number.isFinite(fin) || inicio < anterior || fin > cobertura.corte || fin <= inicio || (fin - inicio) / 1000 !== h.segundos || !h.geocerca_id) return null;
    anterior = fin;
    total += h.segundos;
    const fila = grupos.get(h.geocerca_id) || { id: h.geocerca_id, geocerca: h.geocerca, segundos: 0 };
    fila.segundos += h.segundos;
    grupos.set(h.geocerca_id, fila);
  }
  if (total > cobertura.sinAsignar) return null;
  return { filas: [...grupos.values()], estimado: total, resto: cobertura.sinAsignar - total, asignado: cobertura.asignado + total, pendiente: cobertura.pendiente, totalDia: cobertura.totalDia };
}

/** Proyección para la tabla, manteniendo separado cuánto se supuso por huecos. */
export function tablaAproximadaHunter(estimacion, cobertura) {
  const escenario = escenarioApagadoHunter(estimacion, cobertura);
  if (!escenario) return null;
  const filas = new Map((estimacion.filas || []).map((f) => [f.id, { ...f, apagadoHipotesis: 0 }]));
  for (const h of escenario.filas) {
    const fila = filas.get(h.id) || { ...filaVacia(h.id, h.geocerca), apagadoHipotesis: 0 };
    fila.apagado += h.segundos;
    fila.apagadoHipotesis += h.segundos;
    filas.set(h.id, fila);
  }
  return { filas: [...filas.values()], filasFuera: estimacion.filasFuera || [], escenario };
}
