export const REGLAS_INICIALES = { temperatura_alta: 35, temperatura_baja: 5, humedad_suelo_baja: 20, humedad_alta: 90 };

/** Umbrales provisionales, no diagnóstico fitosanitario. */
export function evaluarSentinel(datos, reglas = {}, ahora = Date.now()) {
  const r = { ...REGLAS_INICIALES, ...reglas };
  const filas = [...datos].filter((x) => Number.isFinite(Date.parse(x.fecha)))
    .sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha));
  const p = filas[0];
  if (!p || ahora - Date.parse(p.fecha) > 30 * 60000 || p.temperatura_aire == null || p.humedad_relativa == null) {
    return { estado: 'datos_insuficientes', motivos: ['Faltan lecturas recientes de temperatura y humedad relativa.'] };
  }
  const motivos = [];
  if (p.temperatura_aire >= r.temperatura_alta) motivos.push('Temperatura ambiental sobre el umbral configurado.');
  if (p.temperatura_aire <= r.temperatura_baja) motivos.push('Temperatura ambiental bajo el umbral configurado.');
  if (p.humedad_suelo != null && p.humedad_suelo <= r.humedad_suelo_baja) motivos.push('Humedad de suelo bajo el umbral configurado; verificar calibración y riego.');
  const tres = filas.slice(0, 3);
  if (tres.length === 3 && tres.every((x) => x.humedad_relativa != null && x.humedad_relativa >= r.humedad_alta)
    && tres.slice(1).every((x, i) => Date.parse(tres[i].fecha) - Date.parse(x.fecha) <= 15 * 60000)) {
    motivos.push('Humedad relativa elevada en tres lecturas consecutivas.');
  }
  return { estado: motivos.length >= 2 ? 'inspeccion_recomendada' : motivos.length ? 'vigilancia' : 'normal', motivos };
}

export function minutosFoliar(datos) {
  const filas = [...datos].filter((x) => Number.isFinite(Date.parse(x.fecha)))
    .sort((a, b) => Date.parse(a.fecha) - Date.parse(b.fecha));
  let ms = 0;
  let intervalos = 0;
  for (let i = 1; i < filas.length; i += 1) {
    const dt = Date.parse(filas[i].fecha) - Date.parse(filas[i - 1].fecha);
    if (dt > 0 && dt <= 15 * 60000 && typeof filas[i - 1].foliar_mojado === 'boolean' && typeof filas[i].foliar_mojado === 'boolean') {
      intervalos += 1;
      if (filas[i - 1].foliar_mojado && filas[i].foliar_mojado) ms += dt;
    }
  }
  return intervalos ? Math.round(ms / 60000) : null;
}

export function datosDemo(ahora = Date.now()) {
  return Array.from({ length: 145 }, (_, i) => ({
    fecha: new Date(ahora - (144 - i) * 600000).toISOString(),
    temperatura_aire: +(25 + 5 * Math.sin(i / 20)).toFixed(1),
    humedad_relativa: +(78 + 12 * Math.cos(i / 23)).toFixed(1),
    humedad_suelo: +(42 + 4 * Math.sin(i / 30)).toFixed(1),
    suelo_tipo: 'relativa', temperatura_suelo: +(22 + 2 * Math.sin(i / 25)).toFixed(1),
    foliar_mojado: i % 40 < 12, bateria_v: +(3.9 + 0.1 * Math.sin(i / 35)).toFixed(2),
  }));
}
