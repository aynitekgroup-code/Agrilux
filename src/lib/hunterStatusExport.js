// La geocerca operativa tiene prioridad sobre el departamento administrativo.
export function geocercaHunter(fila) {
  const geocerca = String(fila?.geocerca || '').trim();
  if (geocerca) return geocerca;
  const departamento = String(fila?.departamento || '').trim();
  return departamento ? `Dpto. ${departamento}` : 'Sin coincidencia';
}

// La exportación conserva exactamente los filtros aplicados en pantalla.
// `dentro` existe para el modo Histórico: fuera del rango elegido la pantalla
// no promete posición, geocerca, velocidad ni dirección, y el archivo tampoco.
export function filasStatusHunterExcel(filas, { fecha, clasificar, dentro = () => true }) {
  return filas.map((f) => {
    const posicion = dentro(f);
    return {
      'Unidad': f.unidad || f.equipo_id || '',
      'Área operativa': f.area_operativa || '',
      'Geocerca': posicion ? geocercaHunter(f) : '',
      'Última posición (hora Perú)': posicion ? fecha(f.fecha) : '',
      'Estado orientativo': clasificar(f),
      'Últ. evento': posicion ? (f.ultimo_evento || 'No disponible') : 'No disponible',
      'Velocidad (km/h)': posicion && f.velocidad_kmh != null && String(f.velocidad_kmh).trim() !== '' ? Number(f.velocidad_kmh) : '',
      'Dirección': posicion ? (f.direccion || '') : '',
      'Última sincronización (hora Perú)': fecha(f.actualizado_en),
      'ID equipo Hunter': String(f.equipo_id || ''),
      'Grupo operativo': (f.grupos_operativos || []).join(', '),
    };
  });
}

export async function exportarStatusHunterExcel(filas, opciones = {}) {
  const XLSX = await import('xlsx');
  const datos = filasStatusHunterExcel(filas, opciones);
  const libro = XLSX.utils.book_new();
  const hoja = XLSX.utils.json_to_sheet(datos);
  hoja['!cols'] = [22, 22, 25, 25, 24, 18, 19, 55, 29, 22, 25].map((wch) => ({ wch }));
  hoja['!autofilter'] = { ref: hoja['!ref'] };
  XLSX.utils.book_append_sheet(libro, hoja, 'Status Hunter');
  const criterios = XLSX.utils.aoa_to_sheet([
    ['Status Hunter 360'],
    ...(opciones.nota ? [[opciones.nota]] : []),
    ['El archivo contiene las unidades visibles según los filtros de la pantalla.'],
    ['Última posición y última sincronización son horas de Perú.'],
    ['Sin reporte reciente: posición mayor a 30 minutos o fecha no válida.'],
    ['El estado es orientativo; velocidad e ignición no determinan trabajo efectivo.'],
    ['Geocerca muestra la zona operativa coincidente; si no hay una, muestra el departamento.'],
    ['El área operativa procede de las asignaciones Hunter guardadas para la empresa; no se deduce de la geocerca.'],
  ]);
  criterios['!cols'] = [{ wch: 100 }];
  XLSX.utils.book_append_sheet(libro, criterios, 'Criterios');
  XLSX.writeFile(libro, 'Agrilux-status-Hunter.xlsx');
}
