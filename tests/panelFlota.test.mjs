import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/* ── cargarPanelFlota ──────────────────────────────────────────────────────
 * Regresión 07/12/2026: `agrotrack_periodo_flota` devuelve `registros = 0` a
 * propósito (el script rápido evita el count sobre agrotrack_posiciones). Al
 * usar `registros` como señal de vacío, el panel entero caía en "Datos de
 * demostración" con 1,4 M de posiciones reales y los reportes Zonar de
 * "Tiempo en cada lote" quedaban sin fechas ni botón de cálculo.
 */

function cargarPanel(deps) {
  const fuente = readFileSync(new URL('../src/lib/agrotrackFlota.js', import.meta.url), 'utf8');
  const inicio = fuente.indexOf('export async function cargarPanelFlota');
  assert.ok(inicio > 0, 'falta cargarPanelFlota en src/lib/agrotrackFlota.js');
  const fin = fuente.indexOf('\n}', inicio) + 2;
  const cuerpo = fuente.slice(inicio, fin).replace('export ', '');
  // `new Function` crea el envoltorio con las dependencias como parámetros y
  // devuelve cargarPanelFlota ya con ellas en el alcance.
  return new Function(
    'obtenerPeriodoFlota',
    'obtenerResumenFlota',
    'obtenerAlertasFlota',
    'aVehiculo',
    'aAlerta',
    'VENTANA_PANEL_HORAS',
    'LIMITE_ALERTAS_PANEL',
    `${cuerpo}; return cargarPanelFlota;`,
  )(...deps);
}

test('un periodo con fechas pero registros = 0 sigue siendo datos reales', async () => {
  let pidioResumen = 0;
  const cargar = cargarPanel([
    async () => ({ desde: '2026-01-12T05:00:02+00:00', hasta: '2026-12-07T17:09:46+00:00', unidades: 44, registros: 0 }),
    async () => { pidioResumen += 1; return [{ placa: 'MOTO140G' }]; },
    async () => [],
    (fila) => ({ ...fila, estado: 'en_ruta' }),
    (fila) => fila,
    24,
    500,
  ]);
  const panel = await cargar('empresa-1');
  assert.equal(panel.estado, 'real');
  assert.equal(panel.periodo.registros, 0);
  assert.equal(panel.periodo.unidades, 44);
  assert.equal(panel.unidades.length, 1);
  assert.equal(pidioResumen, 1);
});

test('sin fechas de periodo el panel queda vacío y no consulta resumen', async () => {
  let pidioResumen = 0;
  const cargar = cargarPanel([
    async () => ({ desde: null, hasta: null, unidades: 0, registros: 0 }),
    async () => { pidioResumen += 1; return [{ placa: 'X' }]; },
    async () => [],
    (fila) => fila,
    (fila) => fila,
    24,
    500,
  ]);
  const panel = await cargar('empresa-1');
  assert.equal(panel.estado, 'vacio');
  assert.equal(panel.periodo, null);
  assert.equal(pidioResumen, 0);
});

test('una RPC que falla devuelve estado de error con el mensaje', async () => {
  const cargar = cargarPanel([
    async () => { throw new Error('sin respuesta en 15 s'); },
    async () => [],
    async () => [],
    (fila) => fila,
    (fila) => fila,
    24,
    500,
  ]);
  const panel = await cargar('empresa-1');
  assert.equal(panel.estado, 'error');
  assert.match(panel.error, /sin respuesta/);
});
