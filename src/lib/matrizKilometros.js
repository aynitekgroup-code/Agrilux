/** Matriz de distancias medidas: ausencia de fila no significa cero. */
export function matrizKilometros(dias, resultados, padron = []) {
  const unidades = new Map();
  padron.forEach((unidad) => {
    const placa = String(unidad.placa || '').trim();
    if (placa && !unidades.has(placa)) unidades.set(placa, { placa, unidad: unidad.area || unidad.unidad || unidad.descripcion || '', valores: {} });
  });
  resultados.forEach((filas, i) => filas.forEach((fila) => {
    const placa = String(fila.placa || '').trim();
    if (!placa) return;
    const item = unidades.get(placa) || { placa, valores: {} };
    if (!item.unidad) item.unidad = fila.area || fila.unidad || fila.descripcion || '';
    const valor = fila.km_recorridos;
    item.valores[dias[i]] = valor == null || valor === '' || !Number.isFinite(Number(valor)) ? null : Number(valor);
    unidades.set(placa, item);
  }));
  return [...unidades.values()].sort((a, b) => a.placa.localeCompare(b.placa, 'es', { numeric: true }));
}

/** El dato ausente no se interpreta como kilometraje medido ni como señal. */
export function clasificarKilometrosDia(fila, dia) {
  const valor = fila?.valores?.[dia];
  if (valor == null || valor === '' || !Number.isFinite(Number(valor)) || Number(valor) < 0) return 'sin-dato';
  return Number(valor) === 0 ? 'cero' : 'con-recorrido';
}

export function sinRecorridoDia(fila, dia) {
  return clasificarKilometrosDia(fila, dia) !== 'con-recorrido';
}
