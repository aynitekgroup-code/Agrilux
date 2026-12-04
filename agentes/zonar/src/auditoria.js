import { armarFilaZonar } from '../lib/parse.js';
import { clasificarPosiciones } from './conciliacion.js';
import { diagnosticarHuecos } from './huecos.js';

/** Auditoría de una unidad y día. Nunca inserta ni modifica posiciones. */
export async function leerConciliacion({ supabase, empresaId, userId, unitId, placa, dia, zonar, token, historialUnidad, fechaModo = 'auto' }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia || '') || !placa || !unitId) throw new Error('Se requiere una unidad y un día válidos.');
  const instante = new Date(`${dia}T00:00:00-05:00`);
  if (!Number.isFinite(instante.getTime()) || instante.toISOString().slice(0, 10) !== dia) throw new Error('Día inválido.');
  const fin = new Date(instante.getTime() + 86400000).toISOString();
  const marcas = await historialUnidad(zonar, token, { unitId, desde: dia, hasta: dia });
  if (marcas.length >= 50000) throw new Error('El historial puede estar truncado por el proveedor.');
  const existentes = [];
  for (let offset = 0; offset < 20000; offset += 500) {
    const { data, error } = await supabase.from('agrotrack_posiciones')
      .select('id,placa,fecha,evento,latitud,longitud,velocidad')
      .eq('empresa_id', empresaId).eq('placa', placa)
      .gte('fecha', instante.toISOString()).lt('fecha', fin)
      .order('id', { ascending: true }).range(offset, offset + 499);
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error('Respuesta de Agrilux inválida.');
    existentes.push(...data);
    if (data.length < 500) break;
    if (offset === 19500) throw new Error('El historial de Agrilux supera el límite de seguridad.');
  }
  let fueraDeDia = 0;
  const proveedor = marcas.map((marca) => {
    const { row } = armarFilaZonar(marca, empresaId, userId, { fechaModo });
    if (row && (Date.parse(row.fecha) < instante.getTime() || Date.parse(row.fecha) >= Date.parse(fin))) fueraDeDia += 1;
    return row;
  });
  if (fueraDeDia) throw new Error(`El proveedor devolvió ${fueraDeDia} posiciones fuera del día solicitado.`);
  return { placa, dia, existentes: existentes.length, recibidas: proveedor.length,
    huecosAntes: diagnosticarHuecos(existentes), huecosProveedor: diagnosticarHuecos(proveedor),
    ...clasificarPosiciones(proveedor, existentes) };
}

/** Auditoría sin detalle identificable de posiciones. */
export async function auditarHistorial(opciones) {
  const r = await leerConciliacion(opciones);
  return {
    placa: r.placa, dia: r.dia, existentes: r.existentes, recibidas: r.recibidas,
    coincidentes: r.coincidentes, sinCoincidencia: r.faltantes.length,
    dudosas: r.dudosas.length, invalidas: r.invalidas.length,
    huecosAntes: r.huecosAntes, huecosProveedor: r.huecosProveedor, modo: 'solo lectura',
  };
}
