/** El latido confirma una ejecución del proceso, no la frescura del GPS. */
export function evaluarLatidos(latidos = [], ahora = Date.now()) {
  return latidos.map((fila) => {
    const fecha = Date.parse(fila.ultima_lectura);
    const edad = Number.isFinite(fecha) && fecha <= ahora ? Math.round((ahora - fecha) / 1000) : null;
    return {
      modo: fila.modo,
      ultimaLectura: fila.ultima_lectura || null,
      segundosDesdeLectura: edad,
      ejecucionOk: fila.ok === true,
      unidades: fila.unidades ?? null,
      nuevas: fila.nuevas ?? null,
    };
  });
}

export async function supervisarZonar(supabase, empresaId) {
  const { data, error } = await supabase.from('agrotrack_zonar_latidos')
    .select('modo,ultima_lectura,ok,unidades,nuevas').eq('empresa_id', empresaId);
  if (error) throw error;
  if (!Array.isArray(data)) throw new Error('No se pudo leer el estado del agente.');
  return { latidos: evaluarLatidos(data), nota: 'El latido no garantiza posición reciente ni cobertura de todas las unidades.' };
}
