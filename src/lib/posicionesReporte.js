const TAMANO_PAGINA = 500;
const MAX_PAGINAS = 10;

/** Lee las posiciones sin muestreo; falla si se alcanza el límite de seguridad. */
export async function leerPosicionesReporte(cliente, { empresaId, placa, desde, hasta, cancelado = () => false }) {
  if (!empresaId || !placa || !desde || !hasta) throw new Error('Selecciona una unidad y un rango completo.');
  const inicio = Date.parse(desde);
  const fin = Date.parse(hasta);
  if (!Number.isFinite(inicio) || !Number.isFinite(fin) || fin <= inicio || fin - inicio > 86400000) {
    throw new Error('El reporte de paradas admite un rango válido de hasta 24 horas.');
  }
  const posiciones = [];
  for (let pagina = 0; pagina < MAX_PAGINAS; pagina += 1) {
    if (cancelado()) throw new Error('Consulta cancelada.');
    const { data, error } = await cliente.from('agrotrack_posiciones')
      .select('id,fecha,secuencia,latitud,longitud,velocidad,evento,direccion')
      .eq('empresa_id', empresaId).eq('placa', placa)
      .gte('fecha', desde).lte('fecha', hasta)
      .order('fecha', { ascending: true }).order('id', { ascending: true })
      .range(pagina * TAMANO_PAGINA, (pagina + 1) * TAMANO_PAGINA - 1);
    if (error) throw new Error(error.message || 'No se pudieron leer las posiciones.');
    if (!Array.isArray(data)) throw new Error('La respuesta de posiciones no es válida.');
    posiciones.push(...data);
    if (data.length < TAMANO_PAGINA) return posiciones;
  }
  throw new Error('El rango alcanzó 5000 posiciones. Reduce el rango para evitar resultados incompletos.');
}
