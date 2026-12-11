/**
 * src/lib/controlRemotoDemo.js
 * Piezas puras de la sección «Control remoto», replicada del panel de Zonar
 * (Zonar → Mapas → Control Remoto).
 *
 * Lo que hace Zonar exactamente:
 *   1. Se elige la unidad  →  combo «Seleccione la Unidad».
 *   2. Se eligen las salidas que expone el rastreador de esa unidad
 *      → combo «Seleccione la Salida». En las unidades revisadas de Pomalca
 *      son siempre las mismas dos: «Inhabilitar Ignicion» y
 *      «Habilitar Ignicion».
 *   3. Se pulsa «Enviar» y Zonar muestra un aviso de éxito o de error.
 *
 * Zonar NO muestra una bitácora en este panel. Agrilux tampoco envía un
 * comando real (no existe un canal de comandos conectado), así que el botón
 * registra una solicitud de demostración y lo deja por escrito.
 *
 * Estas funciones viven fuera del componente para poder probarlas con
 * `node --test` sin JSX ni navegador.
 */

/** Salidas que Zonar expone para las unidades revisadas de Pomalca. */
export const SALIDAS_CONTROL = [
  { id: 'inhabilitar', etiqueta: 'Inhabilitar ignición' },
  { id: 'habilitar', etiqueta: 'Habilitar ignición' },
];

/**
 * Zonar identifica cada unidad como `PLACA/AREA`. El «área» es la
 * descripción/grupo real de la unidad; si no existe, se muestra solo la placa
 * en vez de inventar un área.
 */
export function areaUnidad(vehiculo) {
  return String(vehiculo?.area || vehiculo?.grupo || vehiculo?.descripcion || '').trim();
}

export function etiquetaUnidadControl(vehiculo) {
  const placa = String(vehiculo?.placa || '').trim();
  const area = areaUnidad(vehiculo);
  if (!placa) return area || '—';
  return area && area !== placa ? `${placa}/${area}` : placa;
}

/** Unidades seleccionables: solo las que tienen placa. */
export function listaUnidadesControl(vehiculos) {
  return (Array.isArray(vehiculos) ? vehiculos : []).filter((v) => v && String(v.placa || '').trim());
}

/** Hora del registro en el formato corto que usa la bitácora de Agrilux. */
export function horaControl(fecha = new Date()) {
  const d = fecha instanceof Date ? fecha : new Date(fecha);
  if (Number.isNaN(d.getTime())) return '—';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} · ${hh}:${mi}`;
}

/**
 * Orden de demostración que se agrega a la bitácora al pulsar «Enviar».
 * `salida` es la etiqueta visible («Inhabilitar ignición», …).
 */
export function crearOrdenControl({ vehiculo, salida, responsable = 'Supervisor de flota', fecha = new Date() } = {}) {
  const placa = String(vehiculo?.placa || '').trim();
  const accion = String(salida || '').trim();
  if (!placa) throw new Error('Falta la unidad para registrar la orden.');
  if (!accion) throw new Error('Falta la salida para registrar la orden.');
  return {
    id: `rc-${placa}-${fecha instanceof Date ? fecha.getTime() : Date.now()}`,
    hora: horaControl(fecha),
    placa,
    unidad: etiquetaUnidadControl(vehiculo),
    accion,
    origen: String(responsable || '').trim() || 'Supervisor de flota',
    estado: 'Simulada (demo)',
  };
}
