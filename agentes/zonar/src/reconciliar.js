import { leerConciliacion } from './auditoria.js';
import { subirPosiciones } from './agrilux.js';

/** Inserta únicamente instantes ausentes; jamás sustituye ni resuelve conflictos. */
export async function reconciliarHistorial(opciones, { aplicar = false } = {}) {
  const r = await leerConciliacion(opciones);
  if (r.invalidas.length) throw new Error(`Hay ${r.invalidas.length} marcas inválidas; no se insertó nada.`);
  if (r.existentes && !r.recibidas) throw new Error('Zonar devolvió cero marcas frente a un día con datos; revisar proveedor.');
  if (r.faltantes.length > 3000) throw new Error('Demasiadas marcas ausentes para una unidad/día; revisar manualmente.');
  let nuevas = 0;
  if (aplicar && r.faltantes.length) {
    nuevas = await subirPosiciones(opciones.supabase, r.faltantes);
  }
  return {
    placa: r.placa, dia: r.dia, recibidas: r.recibidas, existentes: r.existentes,
    coincidentes: r.coincidentes, faltantes: r.faltantes.length,
    dudosas: r.dudosas.length, nuevas, aplicado: aplicar,
  };
}
