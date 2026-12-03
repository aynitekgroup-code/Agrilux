import React, { useMemo, useState } from 'react';
import { Gauge, Loader2, FileSpreadsheet, AlertTriangle, MapPin, RotateCw } from 'lucide-react';
import { hoyLima, rangoRapido } from './reportesComunes';
import {
  leerVelocidadesZonar, UMBRAL_VELOCIDAD_DEFECTO, LIMITE_DIAS_VELOCIDADES,
} from '../../../lib/zonarVelocidades';
import { formatearDuracion } from '../../../lib/duracionReporte';

const ATAJOS = [
  ['hoy', 'Hoy'], ['ayer', 'Ayer'], ['semana', 'Esta semana'], ['semana-anterior', 'Semana anterior'],
];

const numero = (v, d = 1) => (v == null || !Number.isFinite(Number(v)) ? '—' : Number(v).toLocaleString('es-PE', { minimumFractionDigits: d, maximumFractionDigits: d }));

/**
 * Reporte de velocidades de Zonar (espejo del de Hunter 360): misma tabla,
 * mismas columnas, mismo umbral configurable, "solo excesos", atajos de fecha
 * y exportación a Excel. La diferencia está en la fuente: acá los puntos
 * agrega la RPC agrotrack_velocidades_flota una vez por día.
 */
export default function ZonarVelocidades({ empresaId, onVerMapa = null }) {
  const [desde, setDesde] = useState(`${hoyLima()}T00:00`);
  const [hasta, setHasta] = useState(`${hoyLima()}T23:59`);
  const [placa, setPlaca] = useState('');
  const [umbral, setUmbral] = useState(UMBRAL_VELOCIDAD_DEFECTO);
  const [soloExcesos, setSoloExcesos] = useState(false);
  const [estado, setEstado] = useState('inactivo');
  const [filas, setFilas] = useState([]);
  const [errores, setErrores] = useState([]);
  const [progreso, setProgreso] = useState(null);
  const [error, setError] = useState('');
  const [exportError, setExportError] = useState('');
  const [abierto, setAbierto] = useState('');

  const unidades = useMemo(() => {
    const vistas = new Set();
    return filas
      .map((f) => ({ placa: f.placa, unidad: f.unidad }))
      .filter((u) => (vistas.has(u.placa) ? false : (vistas.add(u.placa), true)));
  }, [filas]);
  const dias = useMemo(() => {
    const a = Date.parse(`${desde.slice(0, 10)}T00:00:00Z`);
    const b = Date.parse(`${hasta.slice(0, 10)}T00:00:00Z`);
    if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 0;
    return Math.round((b - a) / 86400000) + 1;
  }, [desde, hasta]);
  const rangoInvalido = !desde || !hasta || hasta <= desde || dias <= 0 || dias > LIMITE_DIAS_VELOCIDADES;

  const ejecutar = async () => {
    if (!empresaId || rangoInvalido) return;
    setEstado('cargando'); setError(''); setErrores([]); setFilas([]); setProgreso({ hechas: 0, total: 0, actual: '' });
    try {
      const { filas: resultado, errores: fallos } = await leerVelocidadesZonar(empresaId, {
        // 'YYYY-MM-DDTHH:MM' (hora de Perú): la librería arma las ventanas
        // de cada día con el -05:00, sin solaparse entre sí.
        desde, hasta,
        placa, umbral: Number(umbral) || UMBRAL_VELOCIDAD_DEFECTO, soloExcesos,
        onProgreso: (hechas, total, actual) => setProgreso({ hechas, total, actual }),
      });
      setFilas(resultado);
      setErrores(fallos);
      setEstado(resultado.length ? 'ok' : 'vacio');
    } catch (e) {
      setError(e?.message || 'No se pudo generar el reporte de velocidades.');
      setEstado('error');
    }
  };

  const descargarExcel = async () => {
    setExportError('');
    try {
      const { exportarTablaExcel } = await import('../../../lib/exportExcelReportes');
      const planas = filas.map((f) => ({
        Placa: f.placa, 'Área': f.area || 'Sin dato', Fecha: f.dia,
        'Velocidad máxima (km/h)': f.velocidad_max == null ? 'Sin dato' : numero(f.velocidad_max, 1),
        'Promedio en movimiento (km/h)': f.velocidad_promedio_movimiento == null ? 'Sin dato' : numero(f.velocidad_promedio_movimiento, 1),
        'Eventos de exceso': f.eventos,
        'Tiempo sobre el umbral': formatearDuracion(f.segundos_sobre_umbral),
        'Geocerca del máximo': f.geocerca_max || 'Sin dato',
      }));
      exportarTablaExcel('Agrilux_Velocidades_Zonar', planas, {
        columnas: [['Placa', 'Placa'], ['Área', 'Área'], ['Fecha', 'Fecha'],
          ['Velocidad máxima (km/h)', 'Velocidad máxima (km/h)'], ['Promedio en movimiento (km/h)', 'Promedio en movimiento (km/h)'],
          ['Eventos de exceso', 'Eventos de exceso'], ['Tiempo sobre el umbral', 'Tiempo sobre el umbral'], ['Geocerca del máximo', 'Geocerca del máximo']],
        modelo: 'Reporte de velocidades · Zonar',
        criterio: [
          { Concepto: 'Rango', Detalle: `${desde} a ${hasta} (hora de Perú)` },
          { Concepto: 'Umbral', Detalle: `${umbral} km/h` },
          { Concepto: 'Solo excesos', Detalle: soloExcesos ? 'Sí' : 'No' },
        ],
      });
    } catch (e) {
      setExportError(e?.message || 'No se pudo generar el Excel.');
    }
  };

  const atajo = (id) => {
    const r = rangoRapido(id);
    if (!r) return;
    setDesde(r.desde); setHasta(r.hasta);
  };

  return <section className="space-y-4 rounded-xl border border-emerald-200 bg-white p-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Velocidades <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs text-emerald-800">ZONAR</span></h2>
        <p className="mt-1 text-sm text-slate-600">Velocidad máxima, promedio en movimiento y excesos por unidad · hora Perú. Máximo {LIMITE_DIAS_VELOCIDADES} días por consulta.</p>
      </div>
      <button type="button" onClick={descargarExcel} disabled={!filas.length} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 px-3 py-2 text-sm font-semibold text-forest disabled:opacity-40">
        <FileSpreadsheet size={15} /> Descargar Excel
      </button>
    </div>

    <div className="flex flex-wrap items-end gap-3 text-sm">
      <label className="font-semibold text-slate-700">Unidad
        <select value={placa} onChange={(e) => setPlaca(e.target.value)} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 font-normal">
          <option value="">Todas las unidades</option>
          {unidades.map((u) => <option key={u.placa} value={u.placa}>{u.unidad}</option>)}
        </select>
      </label>
      <label className="font-semibold text-slate-700">Desde<input type="datetime-local" value={desde} onChange={(e) => setDesde(e.target.value)} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>
      <label className="font-semibold text-slate-700">Hasta<input type="datetime-local" value={hasta} onChange={(e) => setHasta(e.target.value)} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>
      <label className="font-semibold text-slate-700">Umbral (km/h)<input type="number" min={0} max={200} value={umbral} onChange={(e) => setUmbral(e.target.value)} className="mt-1 block w-28 rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>
      <label className="flex items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={soloExcesos} onChange={(e) => setSoloExcesos(e.target.checked)} />Solo excesos</label>
      <button type="button" onClick={ejecutar} disabled={rangoInvalido || estado === 'cargando'} className="rounded-lg bg-emerald-800 px-3 py-2 font-semibold text-white disabled:opacity-40">
        {estado === 'cargando' ? <Loader2 size={15} className="inline animate-spin" /> : <Gauge size={15} className="inline" />} Ejecutar reporte
      </button>
      <button type="button" onClick={() => setEstado('inactivo')} className="rounded-lg border px-3 py-2 text-xs"><RotateCw size={13} className="inline" /> Limpiar</button>
    </div>

    <div className="flex flex-wrap gap-2 text-xs">
      {ATAJOS.map(([id, etiqueta]) => <button key={id} type="button" onClick={() => atajo(id)} className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1 font-semibold text-emerald-700">{etiqueta}</button>)}
    </div>

    {rangoInvalido ? <p role="alert" className="text-sm text-red-700">El rango debe tener inicio y fin válidos y no superar {LIMITE_DIAS_VELOCIDADES} días.</p> : null}
    {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
    {exportError ? <p role="alert" className="text-sm text-red-700">{exportError}</p> : null}
    {estado === 'cargando' ? <p role="status" className="text-xs text-slate-600">Consultando Zonar: {progreso?.hechas || 0} de {progreso?.total || '…'} días {progreso?.actual ? `· ${progreso.actual}` : ''}</p> : null}
    {errores.length ? <p role="status" className="text-xs text-amber-800"><AlertTriangle size={12} className="inline" /> {errores.length} días no respondieron ({errores.join(', ')}); el resumen puede estar incompleto.</p> : null}

    {estado === 'ok' && filas.length ? <div className="overflow-auto rounded-lg border border-slate-200">
      <table className="w-full min-w-[900px] text-left text-xs">
        <thead className="sticky top-0 bg-emerald-50 text-[11px] uppercase tracking-wide text-emerald-900">
          <tr>{['Placa', 'Área', 'Vel. máxima', 'Promedio en movimiento', 'Eventos de exceso', 'Tiempo sobre el umbral', 'Geocerca del máximo'].map((h) => <th key={h} className="border-b px-3 py-2">{h}</th>)}</tr>
        </thead>
        <tbody>{filas.map((f) => <React.Fragment key={`${f.placa}-${f.dia}`}>
          <tr className="border-b border-slate-100 hover:bg-emerald-50/50">
            <td className="px-3 py-2 font-semibold text-slate-900">{f.placa}</td>
            <td className="px-3 py-2">{f.area || 'Sin dato'}</td>
            <td className="px-3 py-2 tabular-nums">{f.velocidad_max == null ? 'Sin dato' : `${numero(f.velocidad_max, 1)} km/h`}</td>
            <td className="px-3 py-2 tabular-nums">{f.velocidad_promedio_movimiento == null ? 'Sin dato' : `${numero(f.velocidad_promedio_movimiento, 1)} km/h`}</td>
            <td className="px-3 py-2 tabular-nums">{f.eventos}</td>
            <td className="px-3 py-2 tabular-nums">{formatearDuracion(f.segundos_sobre_umbral)}</td>
            <td className="px-3 py-2">{f.geocerca_max || 'Sin dato'}{f.eventos ? <button type="button" onClick={() => setAbierto(abierto === `${f.placa}-${f.dia}` ? '' : `${f.placa}-${f.dia}`)} className="ml-2 underline">Ver eventos</button> : null}</td>
          </tr>
          {abierto === `${f.placa}-${f.dia}` ? <tr><td colSpan={7} className="bg-slate-50 px-3 py-2">
            <table className="w-full text-left text-[11px]">
              <thead><tr>{['Inicio', 'Fin', 'Vel. máxima', 'Duración', 'Ubicación'].map((h) => <th key={h} className="px-2 py-1">{h}</th>)}</tr></thead>
              <tbody>{f.detalle.map((e, i) => <tr key={`${e.inicio}-${i}`} className="border-t">
                <td className="px-2 py-1">{new Date(e.inicio).toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'medium' })}</td>
                <td className="px-2 py-1">{new Date(e.fin).toLocaleString('es-PE', { timeZone: 'America/Lima', timeStyle: 'medium' })}</td>
                <td className="px-2 py-1 tabular-nums">{numero(e.velocidad_max, 1)} km/h</td>
                <td className="px-2 py-1">{formatearDuracion(e.segundos)}</td>
                <td className="px-2 py-1">{e.direccion || e.geocerca || 'Sin dato'}
                  {onVerMapa ? <button type="button" onClick={() => onVerMapa(f.placa, e)} className="ml-2 inline-flex items-center gap-1 text-emerald-700 underline"><MapPin size={11} /> Ver en el mapa</button> : null}
                </td>
              </tr>)}</tbody>
            </table>
          </td></tr> : null}
        </React.Fragment>)}</tbody>
      </table>
    </div> : null}

    {estado === 'vacio' ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Sin excesos por encima del umbral en el rango elegido. Baja el umbral o desmarca «Solo excesos».</p> : null}
    {estado === 'inactivo' ? <p className="text-xs text-slate-500">Elige unidad y rango, ajusta el umbral y pulsa «Ejecutar reporte».</p> : null}
  </section>;
}
