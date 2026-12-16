const CLASES_PASO = ['paso', 'trabajo', 'fuera'];

/**
 * Clasifica cada posición de una unidad según la visita que la contiene.
 * Devuelve `null` si la posición no cae en ninguna visita del día.
 * @param {Array} visitas  filas de agrotrack_visitas_paso_dia
 */
export function clasificadorVisitas(visitas = []) {
  const porPlaca = new Map();
  visitas.forEach((v) => {
    const placa = String(v?.placa || '').trim();
    const a = Date.parse(v?.entrada || '');
    const b = v?.salida ? Date.parse(v.salida) : a;
    if (!placa || !Number.isFinite(a)) return;
    if (!porPlaca.has(placa)) porPlaca.set(placa, []);
    porPlaca.get(placa).push({ a, b, paso: v?.de_paso === true });
  });
  return (placa, fecha) => {
    const lista = porPlaca.get(String(placa || '').trim());
    const t = Date.parse(fecha || '');
    if (!lista || !Number.isFinite(t)) return null;
    for (const v of lista) {
      if (t >= v.a && t <= (Number.isFinite(v.b) ? v.b : v.a)) return v.paso ? 'paso' : 'trabajo';
    }
    return null;
  };
}

/**
 * Une las posiciones consecutivas de la misma clase (paso / trabajo) en
 * segmentos dibujables. Corta el trazo si pasan más de `corteMs` sin
 * posiciones: un hueco de datos no es una línea recta real.
 * @param {Array} puntos  posiciones del día ya ordenadas por placa y fecha
 * @param {(placa:string,fecha:string)=>('paso'|'trabajo'|null)} clase
 */
export function segmentosPaso(puntos = [], clase, corteMs = 10 * 60 * 1000) {
  const segmentos = [];
  let actual = null;
  let previo = null;
  for (const p of puntos) {
    const c = clase(p.placa, p.fecha);
    if (!CLASES_PASO.includes(c)) {
      actual = null;
      previo = p;
      continue;
    }
    const t = Date.parse(p.fecha);
    const cambioPlaca = actual && actual.placa !== p.placa;
    const hueco = previo && (t - Date.parse(previo.fecha)) > corteMs;
    if (!actual || cambioPlaca || c !== actual.clase || !previo || hueco) {
      actual = { placa: p.placa, clase: c, puntos: [] };
      segmentos.push(actual);
    }
    actual.puntos.push([Number(p.latitud), Number(p.longitud)]);
    previo = p;
  }
  return segmentos;
}
