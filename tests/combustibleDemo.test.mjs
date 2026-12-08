import test from 'node:test';
import assert from 'node:assert/strict';
import {
  numeroZonar,
  etiquetaUnidad,
  filasDisponibilidad,
  filasHistorial,
  totalesHistorial,
  filasCambios,
  filasEconomia,
  filasEficiencia,
} from '../src/lib/combustibleDemo.js';

/*
 * Reportes de combustible con formato Zonar (07/12/2026).
 *
 * El formato que ve el usuario debe ser el de Zonar: `PLACA/AREA`, coma
 * decimal, fechas d/m/aaaa y rendimiento kpg. Estas pruebas fijan ese
 * contrato y la aritmética (kpg = km / galones) antes de conectar una
 * fuente real de nivel de tanque.
 */

const VEHICULOS = [
  { placa: 'PML-412', area: 'APS31', capacidad_tanque_gal: 150 },
  { placa: 'PML-418', area: 'APS31', capacidad_tanque_gal: 120 },
  { placa: 'TRC-022', area: 'MOLINO' },
];

const CONSULTA = { desde: '2026-12-07T00:00:00', hasta: '2026-12-07T23:59:59' };

test('formato Zonar: PLACA/AREA, coma decimal y guion para sin dato', () => {
  assert.equal(etiquetaUnidad(VEHICULOS[0], 0), 'PML-412/APS31');
  assert.equal(etiquetaUnidad({ placa: 'X-1' }, 1), 'X-1/SEGURIDAD32');
  assert.equal(numeroZonar(1.5), '1,50');
  assert.equal(numeroZonar(0), '0,00');
  assert.equal(numeroZonar(null), '—');
});

test('las filas demo son deterministas para el mismo filtro', () => {
  assert.deepEqual(
    filasDisponibilidad(VEHICULOS, CONSULTA),
    filasDisponibilidad(VEHICULOS, CONSULTA),
  );
  assert.deepEqual(filasHistorial(VEHICULOS, CONSULTA), filasHistorial(VEHICULOS, CONSULTA));
  assert.deepEqual(filasEconomia(VEHICULOS, CONSULTA), filasEconomia(VEHICULOS, CONSULTA));
});

test('historial: kpg = km / consumido y los totales suman', () => {
  const filas = filasHistorial(VEHICULOS, CONSULTA);
  assert.equal(filas.length, 3);
  filas.forEach((f) => {
    assert.ok(f.km >= 60 && f.km <= 300);
    assert.ok(f.consumido > 0);
    assert.ok(Math.abs(f.kpg - f.km / f.consumido) < 1e-9);
    assert.ok(f.final >= 0 && f.final <= f.cap);
    assert.ok(f.vecesSubida === 0 ? f.galSubidos === 0 : f.galSubidos > 0);
  });

  const t = totalesHistorial(filas);
  const sumaKm = filas.reduce((s, f) => s + f.km, 0);
  assert.ok(Math.abs(t.km - sumaKm) < 1e-9);
  assert.ok(Math.abs(t.kpg - t.km / t.consumido) < 1e-9);
});

test('eficiencia agrupada: une unidades por área y pondera el rendimiento', () => {
  const unidades = filasEficiencia(VEHICULOS, { anio: '2026', mes: 0, agrupar: false });
  const grupos = filasEficiencia(VEHICULOS, { anio: '2026', mes: 0, agrupar: true });

  assert.equal(unidades.length, 3);
  assert.equal(grupos.length, 2); // APS31 (2 unidades) + MOLINO
  assert.deepEqual(grupos.map((g) => g.unidad), ['APS31', 'MOLINO']);

  const aps31 = grupos[0];
  const delArea = unidades.filter((u) => u.area === 'APS31');
  assert.equal(aps31.unidades, 2);
  assert.ok(Math.abs(aps31.km - delArea.reduce((s, u) => s + u.km, 0)) < 0.01);
  assert.ok(Math.abs(aps31.usado - delArea.reduce((s, u) => s + u.usado, 0)) < 0.01);
  // Promedio ponderado, no promedio de promedios.
  assert.ok(Math.abs(aps31.kpg - aps31.km / aps31.usado) < 1e-3);
});

test('cambios: fecha y diferencia con el formato de Zonar', () => {
  const filas = filasCambios(VEHICULOS, CONSULTA);
  assert.ok(filas.length >= 3);
  filas.forEach((f) => {
    assert.match(f.fecha, /^\d{1,2}\/\d{1,2}\/\d{4} \d{1,2}:\d{2}:\d{2} [ap]\. m\.$/);
    assert.ok(['Subida', 'Bajada'].includes(f.cambio));
    assert.match(f.diferencia, /^[+−]\d+,\d{2} gal$/);
  });
});

test('economía: galones usados = inicial + cargado - final', () => {
  const filas = filasEconomia(VEHICULOS, CONSULTA);
  assert.equal(filas.length, 3);
  filas.forEach((f) => {
    assert.ok(f.final >= 0 && f.final <= f.cap);
    // Puede recortarse en 0 por el tope de capacidad; en ese caso no se exige.
    if (f.inicial + f.cargado - f.usado > 0) {
      assert.ok(Math.abs(f.final - (f.inicial + f.cargado - f.usado)) < 0.011);
    }
    assert.ok(Math.abs(f.kpg - f.km / f.usado) < 1e-9);
  });
});
