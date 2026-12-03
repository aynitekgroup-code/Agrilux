const TAMANO_PAGINA = 500;
const MAX_POSICIONES = 5000;

/** Lee sin muestreo usando cursor; no constituye una instantánea transaccional. */
export async function leerPosicionesReporte(cliente, { empresaId, placa, desde, hasta, cancelado = () => false }) {
  if (!empresaId || !placa || !desde || !hasta) throw new Error('Selecciona una unidad y un rango completo.');
  const inicio = Date.parse(desde);
  const fin = Date.parse(hasta);
  if (!Number.isFinite(inicio) || !Number.isFinite(fin) || fin <= inicio || fin - inicio > 86400000) {
    throw new Error('El reporte admite un rango válido de hasta 24 horas.');
  }
  const posiciones = [];
  let cursor = null;
  for (;;) {
    if (cancelado()) throw new Error('Consulta cancelada.');
    let consulta = cliente.from('agrotrack_posiciones')
      .select('id,fecha,secuencia,latitud,longitud,velocidad,evento,direccion')
      .eq('empresa_id', empresaId).eq('placa', placa)
      .gte('fecha', desde).lte('fecha', hasta)
      .order('fecha', { ascending: true }).order('id', { ascending: true });
    if (cursor) consulta = consulta.or(`fecha.gt.${cursor.fecha},and(fecha.eq.${cursor.fecha},id.gt.${cursor.id})`);
    const { data, error } = await consulta.limit(Math.min(TAMANO_PAGINA, MAX_POSICIONES + 1 - posiciones.length));
    if (error) throw new Error(error.message || 'No se pudieron leer las posiciones.');
    if (!Array.isArray(data)) throw new Error('La respuesta de posiciones no es válida.');
    posiciones.push(...data);
    if (posiciones.length > MAX_POSICIONES) throw new Error('El rango supera 5000 posiciones. Reduce el rango para evitar resultados incompletos.');
    if (data.length < TAMANO_PAGINA && posiciones.length < MAX_POSICIONES) return posiciones;
    if (!data.length) return posiciones;
    const ultimo = data[data.length - 1];
    if (!/^\d+$/.test(String(ultimo.id)) || !/^\d{4}-\d\d-\d\dT[\d:.]+(?:Z|[+-]\d\d:\d\d)$/.test(ultimo.fecha || '')) {
      throw new Error('No se pudo continuar la lectura: cursor de posición inválido.');
    }
    if (cursor && cursor.fecha === ultimo.fecha && cursor.id === String(ultimo.id)) throw new Error('No avanzó el cursor de posiciones.');
    cursor = { fecha: ultimo.fecha, id: String(ultimo.id) };
  }
}
