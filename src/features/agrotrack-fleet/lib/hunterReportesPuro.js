/**
 * src/features/agrotrack-fleet/lib/hunterReportesPuro.js
 * Utilidades sin React para los reportes de resúmenes Hunter. No consultan
 * nada: solo convierten y agregan lo que ya llegó de la base.
 */

/**
 * Número de Hunter (puede llegar como texto «100.52», objeto { total_hours }
 * o número). Devuelve null si no hay valor; no usa 0 como comodín.
 */
export function numeroHunter(valor) {
  if (valor == null || valor === '') return null;
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null;
  if (typeof valor === 'object') return numeroHunter(valor.total_hours ?? valor.maxSpeed ?? null);
  const limpio = String(valor).trim().replace(',', '.').replace(/[^\d.+-]/g, '');
  if (!limpio) return null;
  const n = Number(limpio);
  return Number.isFinite(n) ? n : null;
}

const esNumerica = (tipo) => tipo !== 'texto';

/**
 * Ordena una copia de las filas. Los valores nulos van siempre al final,
 * sin importar la dirección, para que «sin dato» no se mezcle con ceros.
 */
export function ordenarFilasReporte(filas = [], columna, direccion = 'asc') {
  if (!columna) return filas;
  const signo = direccion === 'desc' ? -1 : 1;
  return [...filas].sort((a, b) => {
    const av = a?.[columna.key];
    const bv = b?.[columna.key];
    if (esNumerica(columna.tipo)) {
      const an = typeof av === 'number' && Number.isFinite(av) ? av : null;
      const bn = typeof bv === 'number' && Number.isFinite(bv) ? bv : null;
      if (an == null && bn == null) return 0;
      if (an == null) return 1;
      if (bn == null) return -1;
      return (an - bn) * signo;
    }
    return String(av ?? '').localeCompare(String(bv ?? ''), 'es', { numeric: true }) * signo;
  });
}

/**
 * Totales de las columnas marcadas con `total: 'suma' | 'max'`. Solo suma
 * valores numéricos; un «—» no aporta y no se convierte en 0. Devuelve null
 * cuando ninguna fila tiene dato para esa columna.
 */
export function totalesReporte(filas = [], columnas = []) {
  const totales = {};
  for (const col of columnas) {
    if (!col.total) continue;
    const valores = filas
      .map((f) => f?.[col.key])
      .filter((v) => typeof v === 'number' && Number.isFinite(v));
    if (!valores.length) {
      totales[col.key] = null;
    } else if (col.total === 'max') {
      totales[col.key] = Math.max(...valores);
    } else {
      totales[col.key] = valores.reduce((s, v) => s + v, 0);
    }
  }
  return totales;
}

/**
 * Texto de una celda. Los tipos numéricos usan punto decimal (TDR Pomalca);
 * las cadenas se muestran tal cual y el vacío como «—».
 */
export function formatearCeldaReporte(tipo, valor, { formatearHMS } = {}) {
  if (valor == null || valor === '') return '—';
  if (typeof valor === 'string') return valor;
  switch (tipo) {
    case 'hms':
      return formatearHMS ? formatearHMS(valor) : String(valor);
    case 'horas':
      return `${valor.toFixed(2)} h`;
    case 'km':
      return valor.toFixed(2);
    case 'num':
      return String(Math.round(valor * 100) / 100);
    default:
      return String(valor);
  }
}
