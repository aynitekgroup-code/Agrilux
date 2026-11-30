import React, { useEffect, useMemo, useState } from 'react';
import { Clock, FileSpreadsheet, RotateCw } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { calcularSinReportar } from '../../../lib/agrotrackReporteFilas';
import { situacionReporteHunter } from '../../../lib/hunterEstado';
import { formatearFechaHora } from '../../../lib/agrotrackFlota';

/**
 * Reporte «Unidades sin reportar · Hunter 360».
 *
 * Réplica del reporte de Zonar aplicada a la última posición conocida de
 * `agrotrack_hunter_estado_vivo` (una fila por equipo). No toca el historial
 * ni el resumen oficial de Hunter: solo responde «¿cuándo fue la última vez
 * que esta unidad reportó?».
 *
 * Sin reportar = última `fecha` anterior a (ahora − ventana). La ventana no
 * la elegimos nosotros por defecto: se puede cambiar igual que en Zonar.
 */
const VENTANAS_RAPIDO = [4, 8, 16, 24, 48];

const COLUMNAS = ['Unidad', 'Área', 'Geocerca', 'Identificador', 'Última posición', 'Última dirección', 'Últ. evento', 'Tiempo transcurrido'];

export default function HunterSinReportar({ empresaId }) {
  const [ventana, setVentana] = useState(24);
  const [ventanaDraft, setVentanaDraft] = useState('24');
  const [intento, setIntento] = useState(0);
  const [estado, setEstado] = useState('inactivo');
  const [error, setError] = useState('');
  const [filas, setFilas] = useState([]);
  const [ahora, setAhora] = useState(() => new Date());
  const [generadoEn, setGeneradoEn] = useState(null);
  const [descargaError, setDescargaError] = useState('');

  useEffect(() => {
    if (!empresaId) { setEstado((prev) => (prev === 'cargando' ? 'inactivo' : prev)); return undefined; }
    let activo = true;
    setEstado('cargando');
    setError('');
    const instante = new Date();
    (async () => {
      try {
        // 1) Datos base: última posición de cada equipo
        const { data: baseData, error: e } = await supabase.from('agrotrack_hunter_estado_vivo')
          .select('equipo_id,unidad,fecha,direccion,velocidad_kmh,ignicion,actualizado_en')
          .eq('empresa_id', empresaId).order('unidad').limit(1000);
        if (e) throw e;

        // 2) Áreas operativas
        const { data: areasData, error: areasErr } = await supabase.from('agrotrack_hunter_areas')
          .select('equipo_id,area')
          .eq('empresa_id', empresaId).limit(1000);
        if (areasErr && areasErr.code !== '42P01' && areasErr.code !== 'PGRST205') throw areasErr;
        const areaPorEquipo = new Map((areasData || []).map((a) => [a.equipo_id, a.area]));

        // 3) Geocercas (RPC con PostGIS)
        const { data: geoData, error: geoErr } = await supabase.rpc('agrotrack_hunter_estado_geocercas', {
          p_empresa_id: empresaId, p_offset: 0, p_limite: 1000
        });
        if (geoErr && geoErr.code !== 'PGRST202') throw geoErr;
        const geocercaPorEquipo = new Map((geoData || []).map((g) => [g.equipo_id, g.geocerca]));

        if (!activo) return;
        const filasConExtras = (baseData || []).map((f) => ({
          ...f,
          ultima_fecha: f.fecha,
          area_operativa: areaPorEquipo.get(f.equipo_id) || null,
          geocerca: geocercaPorEquipo.get(f.equipo_id) || null,
        }));
        setAhora(instante);
        setFilas(filasConExtras);
        setGeneradoEn(new Date());
        setEstado(filasConExtras.length ? 'listo' : 'vacio');
      } catch (err) {
        if (!activo) return;
        setFilas([]);
        setError(err?.code === '42P01' || err?.code === 'PGRST205'
          ? 'Ejecuta scripts/agrotrack-hunter-tiempo-real.sql en Supabase.'
          : err?.message || 'No se pudo consultar las unidades Hunter.');
        setEstado('error');
      }
    })();
    return () => { activo = false; };
  }, [empresaId, intento]);

  const calculadas = useMemo(
    () => calcularSinReportar(filas, ahora, ventana),
    [filas, ahora, ventana],
  );
  // «Inactiva» = más de 30 días sin una sola posición: no es un fallo de hoy.
  const inactivas = useMemo(
    () => calculadas.filter((f) => situacionReporteHunter(f.fecha, ahora).codigo === 'inactiva'),
    [calculadas, ahora],
  );
  const sinReportar = useMemo(
    () => calculadas.filter((f) => situacionReporteHunter(f.fecha, ahora).codigo !== 'inactiva'),
    [calculadas, ahora],
  );
  const conteos = useMemo(() => ({
    sinReportar: sinReportar.length,
    inactivas: inactivas.length,
    reportando: filas.length - calculadas.length,
  }), [sinReportar, inactivas, calculadas, filas]);

  const aplicarVentana = () => {
    const n = Number(ventanaDraft);
    if (!Number.isFinite(n) || n < 1) { setVentanaDraft(String(ventana)); return; }
    const horas = Math.min(720, Math.max(1, Math.round(n)));
    setVentana(horas);
    setVentanaDraft(String(horas));
  };

  const descargarExcel = async () => {
    setDescargaError('');
    try {
      const { exportarSinReportarHunterExcel } = await import('../../../lib/exportExcelReportes');
      exportarSinReportarHunterExcel(sinReportar, { ventanaHoras: ventana, generado: generadoEn || ahora });
    } catch (e) { setDescargaError(e?.message || 'No se pudo generar el archivo de Excel.'); }
  };

  return <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
    <div className="border-b border-slate-100 p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><Clock size={19} /></span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2"><h2 className="text-base font-bold text-slate-900">Unidades sin reportar</h2><span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700">Hunter 360</span></div>
            <p className="mt-0.5 text-xs text-slate-500">Última posición informada por Hunter · una fila por equipo · de la más antigua a la más reciente.</p>
            {generadoEn && <p className="mt-0.5 text-[11px] text-slate-400">Generado: {generadoEn.toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' })} · ventana de {ventana} h · hora Perú</p>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setIntento((n) => n + 1)} disabled={estado === 'cargando' || !empresaId} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:border-forest hover:text-forest disabled:opacity-40"><RotateCw size={13} className={estado === 'cargando' ? 'animate-spin' : ''} />{estado === 'cargando' ? 'Actualizando…' : 'Actualizar'}</button>
          <button type="button" onClick={descargarExcel} disabled={!calculadas.length} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-40"><FileSpreadsheet size={13} /> Excel</button>
        </div>
      </div>
      {descargaError && <p role="alert" className="text-xs text-red-700">{descargaError}</p>}
      <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">«Sin reportar» significa que la última posición es anterior a la ventana elegida. No prueba que la máquina esté apagada, averiada ni sin trabajo: contrasta con el parte diario antes de concluir nada.</p>
      <div className="flex flex-wrap items-end gap-3 text-xs">
        <label className="font-semibold text-slate-700">Ventana (horas)
          <div className="mt-1 flex items-center gap-2">
            <input type="number" min="1" max="720" step="1" value={ventanaDraft} onChange={(e) => setVentanaDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') aplicarVentana(); }} aria-label="Unidades sin reportar en las últimas horas" className="w-20 rounded-lg border border-slate-200 px-2 py-1.5 font-normal text-slate-700" />
            <button type="button" onClick={aplicarVentana} className="rounded-lg bg-forest px-2.5 py-1.5 text-[11px] font-semibold text-white">Aplicar</button>
          </div>
        </label>
        <div><span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-400">Ventana rápida</span>
          <div className="inline-flex flex-wrap rounded-lg bg-slate-50 p-0.5">{VENTANAS_RAPIDO.map((h) => <button key={h} type="button" onClick={() => { setVentana(h); setVentanaDraft(String(h)); }} className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold ${ventana === h ? 'bg-forest text-white' : 'text-slate-500 hover:text-forest'}`}>{h} h</button>)}</div>
        </div>
      </div>
    </div>
    {estado === 'cargando' && <p role="status" className="p-5 text-sm text-slate-500">Cargando unidades Hunter…</p>}
    {estado === 'error' && <p role="alert" className="p-5 text-sm text-red-700">{error}</p>}
    {estado === 'vacio' && !filas.length && <p className="p-5 text-sm text-slate-500">Esta empresa todavía no tiene posiciones Hunter guardadas, así que no hay nada que comparar contra la ventana.</p>}
    {filas.length > 0 && <div className="max-h-[65vh] overflow-auto">
      <table className="w-full min-w-[760px] text-left text-xs text-slate-700">
        <thead className="sticky top-0 z-10 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-400 shadow-sm">
          <tr className="border-b border-slate-100">{COLUMNAS.map((c) => <th key={c} scope="col" className="whitespace-nowrap px-3 py-2.5 font-bold">{c}</th>)}</tr>
        </thead>
        <tbody>{[...sinReportar, ...inactivas].map((f) => <tr key={f.equipo_id} className="border-b border-slate-50 hover:bg-slate-50/60">
          <td className="whitespace-nowrap px-3 py-2 font-bold text-slate-800">{f.unidad || f.equipo_id}</td>
          <td className="whitespace-nowrap px-3 py-2 text-slate-600">{f.area_operativa || '—'}</td>
          <td className="whitespace-nowrap px-3 py-2 text-slate-600">{f.geocerca || '—'}</td>
          <td className="whitespace-nowrap px-3 py-2 text-slate-600">{f.equipo_id}</td>
          <td className="whitespace-nowrap px-3 py-2 text-slate-600">{f.fecha ? formatearFechaHora(f.fecha) : 'sin reporte'}</td>
          <td className="max-w-[280px] truncate px-3 py-2 text-slate-500" title={f.direccion || ''}>{f.direccion || '—'}</td>
          <td className="whitespace-nowrap px-3 py-2 text-slate-600">No disponible</td>
          <td className="whitespace-nowrap px-3 py-2 text-right">{(() => { const s = situacionReporteHunter(f.fecha, ahora); return s.codigo === 'inactiva'
            ? <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600" title={`Sin reportar desde hace ${Math.round(s.horas/24)} días (${f.fecha})`}><span className="h-1.5 w-1.5 rounded-full bg-slate-400" aria-hidden="true" />Inactiva · {Math.round(s.horas/24)} d</span>
            : <span className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700" title={`Sin reportar: excede la ventana de ${ventana} h`}><span className="h-1.5 w-1.5 rounded-full bg-red-500" aria-hidden="true" />{f.transcurrido}</span>; })()}</td>
        </tr>)}</tbody>
        <tfoot><tr className="bg-slate-50 font-bold text-slate-700"><td className="px-3 py-2.5" colSpan={4}>{sinReportar.length} unidad{sinReportar.length === 1 ? '' : 'es'} sin reportar · {inactivas.length} inactiva{inactivas.length === 1 ? '' : 's'} · ventana de {ventana} h</td><td className="px-3 py-2.5" colSpan={4}><span className="text-[10px] font-normal text-slate-500">Sin reportar: <b className="font-bold text-red-600">{conteos.sinReportar}</b> · Inactivas: <b className="font-bold text-slate-600">{conteos.inactivas}</b> · Reportando: <b className="font-bold text-emerald-700">{conteos.reportando}</b> · Total: {filas.length}</span></td></tr></tfoot>
      </table>
    </div>}
    {filas.length > 0 && !calculadas.length && <p className="p-5 text-sm text-slate-500">Todas las unidades reportaron dentro de la ventana de {ventana} h.</p>}
  </section>;
}
