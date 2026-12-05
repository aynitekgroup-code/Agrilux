/** El resumen oficial informa estados agregados, nunca ubicación entre puntos. */
export function incorporarCoberturaOficial(filas, oficiales, dia) {
  const mapa = new Map(oficiales.filter((o) => o.dia === dia)
    .map((o) => [String(o.placa).trim().toUpperCase(), o]));
  return filas.map((f) => {
    const o = mapa.get(String(f.placa).trim().toUpperCase());
    const valores = o ? [o.stop_segundos, o.idle_segundos, o.drive_segundos, o.total_segundos] : [];
    const valido = valores.length === 4 && valores.every((v) => v != null && Number.isFinite(Number(v)) && Number(v) >= 0)
      && Number(o.total_segundos) === 86399
      && Number(o.stop_segundos) + Number(o.idle_segundos) + Number(o.drive_segundos) === Number(o.total_segundos);
    const hipotesis = Math.max(0, Number(f.apagado_hipotesis_seg) || 0);
    const observado = Math.max(0, Number(f.encendido_seg) + Number(f.apagado_seg) - hipotesis);
    return { ...f,
      cobertura_observada_pct: f.total_seg > 0 ? Math.round(1000 * observado / f.total_seg) / 10 : null,
      resumen_oficial: valido ? {
        encendido_seg: Number(o.idle_segundos) + Number(o.drive_segundos),
        apagado_seg: Number(o.stop_segundos), total_seg: Number(o.total_segundos),
        sincronizado_en: o.sincronizado_en,
      } : null,
    };
  });
}
