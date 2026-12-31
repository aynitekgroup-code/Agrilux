import React, { useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, Polygon, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ChevronLeft, ChevronRight, Cloud, X, ArrowLeft, Loader2, RefreshCw, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../lib/AuthContext';
import { generarLotesDemo, fechasDemo, valorDemo, nubosidadDemo } from './mapaDemo';
import { cargarLotesReales, cargarIndiceReal, mapLimit, cargarDivisionesCuarteles, cargarCuarteles } from './datosMapa';

const MAX_NDVI = 40;

const HERRAMIENTAS_MAPA = [
  { id: 'agua-foliar', label: 'Agua foliar', modo: 'agua', desc: 'Concentración de agua en la hoja' },
  { id: 'evolucion-hidrica', label: 'Evolución hídrica', modo: 'agua', desc: 'Variación temporal del agua foliar' },
  { id: 'ndvi', label: 'NDVI', modo: 'optimo', real: true, desc: 'Índice de vegetación (0–1)' },
  { id: 'biomasa', label: 'Biomasa', modo: 'optimo', desc: 'Materia vegetal (LAI)' },
  { id: 'clorofila', label: 'Clorofila', modo: 'optimo', desc: 'Clorofila foliar' },
  { id: 'maduracion', label: 'Maduración', modo: 'optimo', desc: 'Estado de maduración de la caña' },
  { id: 'tch', label: 'TCH', modo: 'optimo', desc: 'Toneladas de caña por hectárea' },
  { id: 'rgb', label: 'Fotografía RGB', modo: 'rgb', desc: 'Imagen en color natural' },
];

// Escala de mejor a peor pedida por agronomía: azulados = bueno, rojizos = malo.
const ESCALA = ['#a9c8ff', '#0070ff', '#e69800', '#e60000'];
const SIN_DATO = '#94a3b8';

const LEYENDAS = {
  agua: [
    { c: ESCALA[0], l: 'Ganando o manteniendo agua' },
    { c: ESCALA[1], l: '1 imagen perdiendo agua' },
    { c: ESCALA[2], l: '2 imágenes perdiendo agua' },
    { c: ESCALA[3], l: '3 imágenes perdiendo agua' },
  ],
  optimo: [
    { c: ESCALA[0], l: 'Óptimo' },
    { c: ESCALA[1], l: 'Vigilancia' },
    { c: ESCALA[2], l: 'Alerta' },
    { c: ESCALA[3], l: 'Crítico' },
  ],
};

function colorPorValor(v, modo) {
  const esc = modo === 'agua' ? LEYENDAS.agua : LEYENDAS.optimo;
  if (v >= 0.75) return esc[0].c;
  if (v >= 0.5) return esc[1].c;
  if (v >= 0.25) return esc[2].c;
  return esc[3].c;
}
function colorNdvi(n) {
  if (n >= 0.6) return ESCALA[0];
  if (n >= 0.4) return ESCALA[1];
  if (n >= 0.2) return ESCALA[2];
  return ESCALA[3];
}
function mediana(arr) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
function fmtValor(v, modo) {
  if (modo === 'agua') return (v * 2 - 1).toFixed(2);
  return Math.round(v * 100).toString();
}

function FitBounds({ bounds }) {
  const map = useMap();
  useMemo(() => { if (bounds) map.fitBounds(bounds, { padding: [30, 30] }); }, [bounds, map]);
  return null;
}

const flot = 'rounded-xl bg-white/95 backdrop-blur shadow-lg border border-slate-200';

function Stat({ k, v }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-slate-500">{k}</span>
      <span className="font-semibold text-slate-800">{v}</span>
    </div>
  );
}
function Pill({ k, v }) {
  return (
    <span className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700">
      <span className="text-slate-500">{k}:</span> <span className="font-semibold text-slate-900">{v}</span>
    </span>
  );
}

export default function MapaNax() {
  const { empresa_activa_id: empresa } = useAuth();
  const demoLotes = useMemo(() => generarLotesDemo(), []);
  const fechas = useMemo(() => fechasDemo(), []);

  const [fuente, setFuente] = useState('cargando');
  const [lotes, setLotes] = useState(demoLotes);
  const [herr, setHerr] = useState(HERRAMIENTAS_MAPA[0]);
  const [fechaIdx, setFechaIdx] = useState(fechas.length - 1);
  const [sel, setSel] = useState(null);
  const [divisionSel, setDivisionSel] = useState('todas');
  const [campoSel, setCampoSel] = useState('todos');
  const [busqueda, setBusqueda] = useState('');
  const [selIdx, setSelIdx] = useState(null);
  const [selCargando, setSelCargando] = useState(false);

  const [nivel, setNivel] = useState('campo');
  const [divCuarteles, setDivCuarteles] = useState([]);
  const [cuarteles, setCuarteles] = useState([]);
  const [cuartelesCargando, setCuartelesCargando] = useState(false);

  const [idxReal, setIdxReal] = useState({});
  const [ndviCargando, setNdviCargando] = useState(false);
  const [ndviProg, setNdviProg] = useState({ hechos: 0, total: 0 });

  useEffect(() => {
    let vivo = true;
    setFuente('cargando'); setIdxReal({}); setSel(null); setDivisionSel('todas');
    setNivel('campo'); setCuarteles([]); setDivCuarteles([]);
    if (!empresa) { setLotes(demoLotes); setFuente('demo'); return () => { vivo = false; }; }
    cargarLotesReales(empresa)
      .then((reales) => {
        if (!vivo) return;
        if (reales.length > 0) { setLotes(reales); setFuente('real'); }
        else { setLotes(demoLotes); setFuente('demo'); }
      })
      .catch(() => { if (vivo) { setLotes(demoLotes); setFuente('demo'); } });
    cargarDivisionesCuarteles(empresa).then((d) => { if (vivo) setDivCuarteles(d); }).catch(() => {});
    return () => { vivo = false; };
  }, [empresa, demoLotes]);

  useEffect(() => {
    if (nivel !== 'cuartel' || fuente !== 'real' || !empresa || !divisionSel || divisionSel === 'todas') return undefined;
    let vivo = true;
    setCuartelesCargando(true); setSel(null); setIdxReal({}); setCampoSel('todos');
    cargarCuarteles(empresa, divisionSel)
      .then((cs) => { if (vivo) setCuarteles(cs); })
      .catch(() => { if (vivo) setCuarteles([]); })
      .finally(() => { if (vivo) setCuartelesCargando(false); });
    return () => { vivo = false; };
  }, [nivel, fuente, empresa, divisionSel]);

  const divisiones = useMemo(() => {
    if (nivel === 'cuartel') return divCuarteles.map((d) => d.division);
    const set = new Set(lotes.map((l) => l.division).filter(Boolean));
    return [...set].sort((a, b) => a.localeCompare(b, 'es'));
  }, [lotes, nivel, divCuarteles]);

  // Campos disponibles para el filtro anidado (modo cuartel).
  const campos = useMemo(() => {
    if (nivel !== 'cuartel') return [];
    const set = new Set(cuarteles.map((c) => c.campo).filter(Boolean));
    return [...set].sort((a, b) => a.localeCompare(b, 'es'));
  }, [nivel, cuarteles]);

  const lotesVisibles = useMemo(() => {
    let base = nivel === 'cuartel'
      ? cuarteles
      : (divisionSel === 'todas' ? lotes : lotes.filter((l) => l.division === divisionSel));
    if (nivel === 'cuartel' && campoSel !== 'todos') base = base.filter((l) => l.campo === campoSel);
    const q = busqueda.trim().toLowerCase();
    if (q) base = base.filter((l) => `${l.nombre} ${l.campo || ''} ${l.variedad || ''}`.toLowerCase().includes(q));
    return base;
  }, [nivel, cuarteles, lotes, divisionSel, campoSel, busqueda]);

  const bounds = useMemo(() => {
    const all = lotesVisibles.flatMap((l) => l.coords);
    return all.length ? L.latLngBounds(all) : null;
  }, [lotesVisibles]);

  const esRgb = herr.modo === 'rgb';
  const ndviRealActivo = herr.id === 'ndvi' && fuente === 'real' && Object.keys(idxReal).length > 0;
  const leyenda = herr.modo === 'agua' ? LEYENDAS.agua : LEYENDAS.optimo;

  const pintado = useMemo(() => lotesVisibles.map((l) => {
    if (ndviRealActivo) {
      const r = idxReal[l.id];
      if (r && r.ndvi != null) return { lote: l, color: colorNdvi(r.ndvi), estimado: !r.real };
      return { lote: l, color: SIN_DATO, estimado: true };
    }
    if (esRgb) return { lote: l, color: '#e2e8f0', rgb: true };
    const v = valorDemo(l.id, herr.id, fechaIdx);
    return { lote: l, color: colorPorValor(v, herr.modo), v };
  }), [lotesVisibles, herr, fechaIdx, esRgb, ndviRealActivo, idxReal]);

  const stats = useMemo(() => {
    const ha = lotesVisibles.reduce((s, l) => s + l.hectareas, 0);
    if (ndviRealActivo) {
      const vs = lotesVisibles.map((l) => idxReal[l.id]?.ndvi).filter((n) => n != null);
      return { media: vs.length ? vs.reduce((s, v) => s + v, 0) / vs.length : 0, mediana: mediana(vs), hectareas: ha, nubosidad: null, modo: 'optimo' };
    }
    const vs = pintado.map((p) => p.v).filter((x) => x != null);
    return { media: vs.length ? vs.reduce((s, v) => s + v, 0) / vs.length : 0, mediana: mediana(vs), hectareas: ha, nubosidad: nubosidadDemo(fechaIdx), modo: herr.modo };
  }, [pintado, lotesVisibles, fechaIdx, ndviRealActivo, idxReal, herr.modo]);

  const histograma = useMemo(() => {
    if (esRgb) return null;
    const esc = herr.modo === 'agua' ? LEYENDAS.agua : LEYENDAS.optimo;
    const counts = [0, 0, 0, 0];
    if (ndviRealActivo) {
      for (const l of lotesVisibles) { const n = idxReal[l.id]?.ndvi; if (n == null) continue; counts[n >= 0.6 ? 0 : n >= 0.4 ? 1 : n >= 0.2 ? 2 : 3]++; }
    } else {
      for (const p of pintado) { if (p.v == null) continue; counts[p.v >= 0.75 ? 0 : p.v >= 0.5 ? 1 : p.v >= 0.25 ? 2 : 3]++; }
    }
    const total = counts.reduce((a, b) => a + b, 0) || 1;
    return esc.map((e, i) => ({ label: e.l, color: e.c, n: counts[i], pct: Math.round((counts[i] / total) * 100) }));
  }, [pintado, lotesVisibles, herr.modo, esRgb, ndviRealActivo, idxReal]);

  async function cargarNdviReal() {
    if (ndviCargando || fuente !== 'real') return;
    const objetivo = lotesVisibles.slice(0, MAX_NDVI);
    setNdviCargando(true); setNdviProg({ hechos: 0, total: objetivo.length });
    const acc = {}; let hechos = 0;
    await mapLimit(objetivo, 5, async (l) => {
      const r = await cargarIndiceReal(l, { dias: 0 }).catch(() => null);
      if (r) acc[l.id] = r;
      hechos += 1; setNdviProg({ hechos, total: objetivo.length });
    });
    setIdxReal(acc); setNdviCargando(false);
  }

  async function seleccionar(lote) {
    setSel(lote); setSelIdx(null);
    if (fuente !== 'real' || !lote.anillo) return;
    setSelCargando(true);
    const r = await cargarIndiceReal(lote, { dias: 0 }).catch(() => null);
    setSelIdx(r); setSelCargando(false);
  }

  return (
    <div className="mx-auto max-w-[1400px] px-2 py-3">
      {fuente === 'real' ? (
        <div className="mb-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          <strong>Datos reales</strong> · {nivel === 'cuartel'
            ? <>nivel <strong>cuartel</strong>: {lotesVisibles.length} cuarteles de {divisionSel}</>
            : <>nivel <strong>campo</strong>: {lotes.length} campos</>}
          {divCuarteles.length > 0 ? ' · usa el conmutador Campos/Cuarteles.' : ''}
          {' '}El semáforo es demostración salvo <strong>NDVI real</strong> (Sentinel-2).
        </div>
      ) : (
        <div className="mb-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <strong>Vista de demostración.</strong> {fuente === 'cargando' ? 'Cargando…' : 'Sin geocercas/sesión: polígonos y valores simulados.'}
        </div>
      )}

      <div className="flex flex-col gap-3 lg:flex-row" style={{ height: '80vh', minHeight: 520 }}>
        {/* ─── Panel de análisis (izquierda, estilo NAX) ─── */}
        <aside className="shrink-0 space-y-3 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3 lg:w-[340px]">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">Herramientas satelitales</p>
            <h2 className="text-lg font-bold text-slate-900">{herr.label}</h2>
            <p className="text-xs text-slate-500">{herr.desc}</p>
          </div>

          {fuente === 'real' && divCuarteles.length > 0 && (
            <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5">
              {[['campo', 'Campos'], ['cuartel', 'Cuarteles']].map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => {
                    if (id === nivel) return;
                    setNivel(id); setIdxReal({}); setSel(null);
                    setDivisionSel(id === 'cuartel' ? (divCuarteles[0]?.division || '') : 'todas');
                    if (id === 'campo') setCuarteles([]);
                  }}
                  className={`flex-1 rounded-md px-2 py-1 text-xs font-semibold transition ${nivel === id ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500'}`}
                >{label}</button>
              ))}
            </div>
          )}

          {divisiones.length > (nivel === 'cuartel' ? 0 : 1) && (
            <label className="block">
              <span className="text-[11px] font-medium text-slate-500">División</span>
              <select
                value={divisionSel}
                onChange={(e) => { setDivisionSel(e.target.value); setSel(null); }}
                className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm"
              >
                {nivel !== 'cuartel' && <option value="todas">Todas ({divisiones.length})</option>}
                {divisiones.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
          )}

          {nivel === 'cuartel' && campos.length > 1 && (
            <label className="block">
              <span className="text-[11px] font-medium text-slate-500">Campo</span>
              <select
                value={campoSel}
                onChange={(e) => { setCampoSel(e.target.value); setSel(null); }}
                className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm"
              >
                <option value="todos">Todos ({campos.length})</option>
                {campos.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
          )}

          <label className="relative block">
            <Search size={14} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder={nivel === 'cuartel' ? 'Buscar cuartel, campo o variedad…' : 'Buscar campo…'}
              className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-7 pr-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </label>

          {cuartelesCargando && (
            <p className="flex items-center gap-1.5 text-[11px] text-slate-500"><Loader2 size={12} className="animate-spin" /> Cargando cuarteles…</p>
          )}

          {/* Histograma */}
          {histograma && (
            <div className="rounded-xl border border-slate-200 p-3">
              <p className="mb-2 text-xs font-semibold text-slate-700">Histograma</p>
              <div className="flex h-24 items-end gap-2">
                {histograma.map((h) => (
                  <div key={h.label} className="flex h-full flex-1 flex-col items-center justify-end" title={`${h.label}: ${h.n} (${h.pct}%)`}>
                    <span className="mb-0.5 text-[10px] text-slate-500">{h.pct}%</span>
                    <div className="w-full rounded-t" style={{ height: `${Math.max(2, h.pct)}%`, background: h.color }} />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Métricas */}
          {!esRgb && (
            <div className="flex flex-wrap gap-1.5">
              <Pill k="Mediana" v={fmtValor(stats.mediana, stats.modo)} />
              <Pill k="Media" v={fmtValor(stats.media, stats.modo)} />
              <Pill k="Hectáreas analizadas" v={stats.hectareas.toLocaleString('es-PE', { maximumFractionDigits: 1 })} />
              {stats.nubosidad != null && <Pill k="Nubosidad" v={`${stats.nubosidad}%`} />}
              <Pill k={nivel === 'cuartel' ? 'Cuarteles' : (fuente === 'real' || divisiones.length > 1 ? 'Campos' : 'Lotes')} v={lotesVisibles.length} />
            </div>
          )}

          {herr.id === 'ndvi' && fuente === 'real' && (
            <button
              onClick={cargarNdviReal}
              disabled={ndviCargando}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-2 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              {ndviCargando ? <><Loader2 size={13} className="animate-spin" /> {ndviProg.hechos}/{ndviProg.total}</> : <><RefreshCw size={13} /> {ndviRealActivo ? 'Recargar' : 'Cargar'} NDVI real</>}
            </button>
          )}
          {ndviRealActivo && (
            <p className="text-[11px] leading-snug text-slate-500">
              NDVI Sentinel-2 · {Object.values(idxReal).filter((r) => r?.real).length} con imagen, {Object.values(idxReal).filter((r) => r && !r.real).length} estimados (punteado).
            </p>
          )}
        </aside>

        {/* ─── Mapa (derecha) ─── */}
        <div className="relative min-h-[320px] flex-1 overflow-hidden rounded-2xl border border-slate-200">
          <MapContainer bounds={bounds} preferCanvas className="h-full w-full" zoomControl={false} style={{ background: '#0b1220' }}>
            <TileLayer attribution="&copy; Esri" url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" maxZoom={19} />
            <FitBounds bounds={bounds} />
            {pintado.map(({ lote, color, estimado, rgb }) => {
              const activo = sel?.id === lote.id;
              return (
                <Polygon
                  key={lote.id}
                  positions={lote.coords}
                  eventHandlers={{ click: () => seleccionar(lote) }}
                  pathOptions={{ color: activo ? '#ffffff' : rgb ? color : '#1e293b', weight: activo ? 3 : 1, dashArray: estimado && !rgb ? '4' : undefined, fillColor: color, fillOpacity: rgb ? 0 : estimado ? 0.5 : 0.75 }}
                />
              );
            })}
          </MapContainer>

          {/* volver al catálogo */}
          <Link to="/nax" className={`${flot} absolute left-3 top-3 z-[1200] flex items-center gap-1 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-white`}>
            <ArrowLeft size={16} /> Catálogo
          </Link>

          {/* tarjeta del modelo + pestañas abajo (estilo NAX) */}
          <div className="absolute bottom-3 left-3 z-[1200] max-w-[min(70vw,560px)]">
            <div className={`${flot} mb-2 px-3 py-2`}>
              <p className="text-sm font-semibold text-slate-900">{herr.label}</p>
              <p className="text-[11px] text-slate-500">{herr.desc}</p>
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {HERRAMIENTAS_MAPA.map((h) => (
                <button
                  key={h.id}
                  onClick={() => setHerr(h)}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium shadow-sm transition ${herr.id === h.id ? 'bg-emerald-700 text-white' : 'bg-white/95 text-slate-700 hover:bg-white'}`}
                >{h.label}</button>
              ))}
            </div>
          </div>

          {/* selector de fecha (abajo centro) */}
          {!ndviRealActivo && (
            <div className={`${flot} absolute bottom-3 left-1/2 z-[1200] flex -translate-x-1/2 items-center gap-2 px-2 py-1.5`}>
              <button onClick={() => setFechaIdx((i) => Math.max(0, i - 1))} disabled={fechaIdx === 0} className="rounded-md p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30" aria-label="Fecha anterior"><ChevronLeft size={18} /></button>
              <span className="min-w-28 text-center text-sm font-semibold text-slate-800">{fechas[fechaIdx]}</span>
              <button onClick={() => setFechaIdx((i) => Math.min(fechas.length - 1, i + 1))} disabled={fechaIdx === fechas.length - 1} className="rounded-md p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30" aria-label="Fecha siguiente"><ChevronRight size={18} /></button>
              {stats.nubosidad != null && <span className="ml-1 flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600"><Cloud size={13} /> {stats.nubosidad}%</span>}
            </div>
          )}

          {/* leyenda (abajo derecha, pills de color) */}
          {!esRgb && (
            <div className="absolute bottom-3 right-3 z-[1200] flex max-w-[15rem] flex-col items-end gap-1">
              {leyenda.map((e) => (
                <span key={e.l} className="rounded-md px-2 py-1 text-[11px] font-medium shadow" style={{ background: e.c, color: e.c === ESCALA[0] || e.c === ESCALA[2] ? '#0f172a' : '#ffffff' }}>{e.l}</span>
              ))}
            </div>
          )}

          {/* detalle del lote */}
          {sel && (
            <div className={`${flot} absolute right-3 top-16 z-[1200] w-64 p-3`}>
              <div className="flex items-start justify-between">
                <p className="text-sm font-bold text-slate-900">{sel.nombre}</p>
                <button onClick={() => { setSel(null); setSelIdx(null); }} className="text-slate-400 hover:text-slate-700" aria-label="Cerrar"><X size={16} /></button>
              </div>
              <div className="mt-2 space-y-1 text-sm">
                {sel.division && <Stat k="División" v={sel.division} />}
                {sel.campo && <Stat k="Campo" v={sel.campo} />}
                {sel.variedad && <Stat k="Variedad" v={sel.variedad} />}
                {sel.estado && <Stat k="Estado seg." v={sel.estado} />}
                <Stat k="Superficie" v={`${sel.hectareas} ha`} />
                {fuente === 'real' ? (
                  selCargando ? (
                    <p className="flex items-center gap-1.5 pt-1 text-xs text-slate-500"><Loader2 size={13} className="animate-spin" /> Consultando Sentinel-2…</p>
                  ) : selIdx ? (
                    <>
                      <Stat k="NDVI" v={selIdx.ndvi != null ? selIdx.ndvi.toFixed(2) : '—'} />
                      {selIdx.msavi2 != null && <Stat k="MSAVI2" v={selIdx.msavi2.toFixed(2)} />}
                      {selIdx.ndre != null && <Stat k="NDRE" v={selIdx.ndre.toFixed(2)} />}
                      {selIdx.nivel && <Stat k="Estado" v={selIdx.nivel} />}
                      <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[11px] font-medium ${selIdx.real ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                        {selIdx.real ? 'Sentinel-2 real' : 'Estimado (sin imagen)'}
                      </span>
                    </>
                  ) : <p className="pt-1 text-xs text-slate-500">No se pudo obtener el índice del lote.</p>
                ) : (!esRgb && <Stat k={herr.label} v={fmtValor(valorDemo(sel.id, herr.id, fechaIdx), herr.modo)} />)}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
