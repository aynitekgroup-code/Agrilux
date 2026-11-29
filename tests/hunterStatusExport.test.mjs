import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { filasStatusHunterExcel, geocercaHunter } from '../src/lib/hunterStatusExport.js';
import { prepararStatusCompartido } from '../src/lib/hunterCompartir.js';

test('Excel Hunter conserva los datos filtrados y los desconocidos', () => {
  const filas = filasStatusHunterExcel([{ equipo_id: '123', unidad: 'CASE 2', velocidad_kmh: 0 }], {
    fecha: (f) => f || '—', clasificar: () => 'Desconocido',
  });
  assert.equal(filas.length, 1);
  assert.equal(filas[0]['ID equipo Hunter'], '123');
  assert.equal(filas[0]['Velocidad (km/h)'], 0);
  assert.equal(filas[0]['Geocerca'], 'Sin coincidencia');
  assert.equal(filas[0]['Estado orientativo'], 'Desconocido');
});

test('geocerca operativa prevalece y departamento solo es respaldo', () => {
  assert.equal(geocercaHunter({ geocerca: 'Fábrica', departamento: 'LAMBAYEQUE' }), 'Fábrica');
  assert.equal(geocercaHunter({ departamento: 'LIMA' }), 'Dpto. LIMA');
  assert.equal(geocercaHunter({}), 'Sin coincidencia');
});

test('Excel Hunter distingue área de grupo operativo', () => {
  const [fila] = filasStatusHunterExcel([{ equipo_id: '1', area_operativa: 'Excavadora', grupos_operativos: ['Drenajes'] }], { fecha: () => '—', clasificar: () => 'Desconocido' });
  assert.equal(fila['Área operativa'], 'Excavadora');
  assert.equal(fila['Grupo operativo'], 'Drenajes');
});

test('Excel Hunter escribe valores externos como texto y no fórmulas', () => {
  const datos = filasStatusHunterExcel([{ equipo_id: '1', unidad: '=1+1' }], { fecha: () => '—', clasificar: () => 'Desconocido' });
  const hoja = XLSX.utils.json_to_sheet(datos);
  assert.equal(hoja.A2.t, 's');
  assert.equal(hoja.A2.f, undefined);
});

test('Modo histórico: fuera del rango el Excel no promete posición, geocerca ni velocidad', () => {
  const fuera = { equipo_id: '9', unidad: 'CASE 9', geocerca: 'Lote 4', fecha: '2026-11-01T10:00:00Z', velocidad_kmh: 30, direccion: 'Carretera 1', actualizado_en: '2026-11-29T06:20:00Z', fueraDeRango: true };
  const dentro = { ...fuera, equipo_id: '8', unidad: 'CASE 8', fecha: '2026-11-29T06:00:00Z', fueraDeRango: false };
  const filas = filasStatusHunterExcel([fuera, dentro], {
    fecha: (v) => v || '—',
    clasificar: (f) => (f.fueraDeRango ? 'Sin reporte en el rango' : 'En movimiento'),
    dentro: (f) => !f.fueraDeRango,
  });
  assert.equal(filas[0]['Última posición (hora Perú)'], '');
  assert.equal(filas[0]['Geocerca'], '');
  assert.equal(filas[0]['Velocidad (km/h)'], '');
  assert.equal(filas[0]['Dirección'], '');
  // La sincronización y la identidad no dependen del rango.
  assert.equal(filas[0]['Última sincronización (hora Perú)'], '2026-11-29T06:20:00Z');
  assert.equal(filas[0]['ID equipo Hunter'], '9');
  assert.equal(filas[1]['Última posición (hora Perú)'], '2026-11-29T06:00:00Z');
  assert.equal(filas[1]['Velocidad (km/h)'], 30);
});

test('La imagen compartida aplica la misma regla del rango que la tabla', () => {
  const base = { unidad: 'CASE 2', area_operativa: 'Cosecha', geocerca: 'Lote 4', fecha: '2026-11-01T10:00:00Z', velocidad_kmh: 12, direccion: 'Carretera 1', actualizado_en: '2026-11-29T06:20:00Z' };
  const { filas: [fuera] } = prepararStatusCompartido([{ ...base, fueraDeRango: true }], {
    fecha: (v) => v || '—',
    clasificar: () => 'Sin reporte en el rango',
    geocerca: geocercaHunter,
    dentro: (f) => !f.fueraDeRango,
    filtros: 'Todos',
    generado: '2026-11-29T06:20:00Z',
  });
  assert.equal(fuera.posicion, '—');
  assert.equal(fuera.geocerca, '—');
  assert.equal(fuera.velocidad, '—');
  assert.equal(fuera.direccion, '—');
  assert.equal(fuera.sincronizacion, '2026-11-29T06:20:00Z');
  assert.equal(fuera.estado, 'Sin reporte en el rango');
});
