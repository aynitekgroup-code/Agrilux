/** Diagnóstico, no asignación de tiempo: velocidad de los extremos no prueba la trayectoria. */
export function diagnosticarHuecos(posiciones = [], umbralSegundos = 600) {
  const orden = posiciones.filter((p) => Number.isFinite(Date.parse(p?.fecha)))
    .sort((a, b) => Date.parse(a.fecha) - Date.parse(b.fecha));
  let huecos = 0;
  let segundos = 0;
  let conVelocidadAlta = 0;
  for (let i = 1; i < orden.length; i += 1) {
    const delta = (Date.parse(orden[i].fecha) - Date.parse(orden[i - 1].fecha)) / 1000;
    if (delta <= umbralSegundos) continue;
    huecos += 1;
    segundos += delta;
    if (Number(orden[i - 1].velocidad) >= 20 || Number(orden[i].velocidad) >= 20) conVelocidadAlta += 1;
  }
  return { huecos, segundosEntreExtremos: segundos, conVelocidadAltaEnAlgunExtremo: conVelocidadAlta };
}
