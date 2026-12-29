import React, { useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, Polygon, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ChevronLeft, ChevronRight, Cloud, X, ArrowLeft, Loader2, Satellite, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../lib/AuthContext';
import { generarLotesDemo, fechasDemo, valorDemo, nubosidadDemo } from './mapaDemo';
import { cargarLotesReales, cargarIndiceReal, mapLimit, cargarDivisionesCuarteles, cargarCuarteles } from './datosMapa';

// Cuántos lotes consultar al motor Sentinel al pulsar "Cargar NDVI real".
const MAX_NDVI = 40;

const HERRAMIENTAS_MAPA = [
  { id: 'agua-foliar', label: 'Agua foliar', modo: 'agua' },
  { id: 'evolucion-hidrica', label: 'Evolución hídrica', modo: 'agua' },
  { id: 'ndvi', label: 'NDVI', modo: 'optimo', real: true },
  { id: 'biomasa', label: 'Biomasa', modo: 'optimo' },
  { id: 'clorofila', label: 'Clorofila', modo: 'optimo' },
  { id: 'maduracion', label: 'Maduración', modo: 'optimo' },
  { id: 'tch', label: 'TCH', modo: 'optimo' },
  { id: 'rgb', label: 'Fotografía RGB', modo: 'rgb' },
];

const LEYENDAS = {
  agua: [
    { c: '#2563eb', l: 'Ganando o manteniendo agua' },
    { c: '#06b6d4', l: '1 imagen perdiendo agua' },
    { c: '#f59e0b', l: '2 imágenes perdiendo agua' },
    { c: '#ef4444', l: '3 imágenes perdiendo agua' },
  ],
  optimo: [
    { c: '#16a34a', l: 'Óptimo' },
    { c: '#84cc16', l: 'Vigilancia' },
    { c: '#f59e0b', l: 'Alerta' },
    { c: '#ef4444', l: 'Crítico' },
  ],
};

function colorPorValor(v, modo) {
  const esc = modo === 'agua' ? LEYENDAS.agua : LEYENDAS.optimo;
  if (v >= 0.75) return esc[0].c;
  if (v >= 0.5) return esc[1].c;
  if (v >= 0.25) return esc[2].c;
  return esc[3].c;
}

// Escala de color específica para NDVI real (0..1, típico de caña).
function colorNdvi(n) {
  if (n >= 0.6) return '#16a34a';
  if (n >= 0.4) return '#84cc16';
  if (n >= 0.2) return '#f59e0b';
  return '#ef4444';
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
  useMemo(() => {
    if (bounds) map.fitBounds(bounds, { padding: [40, 40] });
  }, [bounds, map]);
  return null;
}

const panel = 'rounded-xl bg-white/95 backdrop-blur shadow-lg border border-slate-200';

export default function MapaNax() {
  const { empresa_activa_id: empresa } = useAuth();
  const demoLotes = useMemo(() => generarLotesDemo(), []);
  const fechas = useMemo(() => fechasDemo(), []);

  const [fuente, setFuente] = useState('cargando'); // 'cargando' | 'real' | 'demo'
  const [lotes, setLotes] = useState(demoLotes);
  const [herr, setHerr] = useState(HERRAMIENTAS_MAPA[0]);
  const [fechaIdx, setFechaIdx] = useState(fechas.length - 1);
  const [sel, setSel] = useState(null);
  const [divisionSel, setDivisionSel] = useState('todas');
  const [selIdx, setSelIdx] = useState(null); // índice real del lote seleccionado
  const [selCargando, setSelCargando] = useState(false);

  // Nivel de la jerarquía: 'campo' (geocercas) o 'cuartel' (nax_cuarteles).
  const [nivel, setNivel] = useState('campo');
  const [divCuarteles, setDivCuarteles] = useState([]); // [{division,n,area_ha}]
  const [cuarteles, setCuarteles] = useState([]);
  const [cuartelesCargando, setCuartelesCargando] = useState(false);

  // NDVI real por lote: { [loteId]: { ndvi, real, source } }
  const [idxReal, setIdxReal] = useState({});
  const [ndviCargando, setNdviCargando] = useState(false);
  const [ndviProg, setNdviProg] = useState({ hechos: 0, total: 0 });

  // Cargar polígonos reales de la empresa (fallback a demo).
  useEffect(() => {
    let vivo = true;
    setFuente('cargando');
    setIdxReal({});
    setSel(null);
    setDivisionSel('todas');
    setNivel('campo');
    setCuarteles([]);
    setDivCuarteles([]);
    if (!empresa) {
      setLotes(demoLotes);
      setFuente('demo');
      return () => { vivo = false; };
    }
    cargarLotesReales(empresa)
      .then((reales) => {
        if (!vivo) return;
        if (reales.length > 0) {
          setLotes(reales);
          setFuente('real');
        } else {
          setLotes(demoLotes);
          setFuente('demo');
        }
      })
      .catch(() => {
        if (!vivo) return;
        setLotes(demoLotes);
        setFuente('demo');
      });
    // Cuarteles (unidad mínima) disponibles para esta empresa, si los hay.
    cargarDivisionesCuarteles(empresa)
      .then((divs) => { if (vivo) setDivCuarteles(divs); })
      .catch(() => { if (vivo) setDivCuarteles([]); });
    return () => { vivo = false; };
  }, [empresa, demoLotes]);

  // En nivel cuartel, cargar los cuarteles de la división seleccionada.
  useEffect(() => {
    if (nivel !== 'cuartel' || fuente !== 'real' || !empresa || !divisionSel || divisionSel === 'todas') return undefined;
    let vivo = true;
    setCuartelesCargando(true); setSel(null); setIdxReal({});
    cargarCuarteles(empresa, divisionSel)
      .then((cs) => { if (vivo) setCuarteles(cs); })
      .catch(() => { if (vivo) setCuarteles([]); })
      .finally(() => { if (vivo) setCuartelesCargando(false); });
    return () => { vivo = false; };
  }, [nivel, fuente, empresa, divisionSel]);

  // Divisiones (jerarquía Pomalca: División > Campo > Cuartel). Hoy cada
  // geocerca es un CAMPO; la agrupamos por su división.
  const divisiones = useMemo(() => {
    if (nivel === 'cuartel') return divCuarteles.map((d) => d.division);
    const set = new Set(lotes.map((l) => l.division).filter(Boolean));
    return [...set].sort((a, b) => a.localeCompare(b, 'es'));
  }, [lotes, nivel, divCuarteles]);

  const lotesVisibles = useMemo(() => {
    if (nivel === 'cuartel') return cuarteles;
    return divisionSel === 'todas' ? lotes : lotes.filter((l) => l.division === divisionSel);
  }, [nivel, cuarteles, lotes, divisionSel]);

  const bounds = useMemo(() => {
    const all = lotesVisibles.flatMap((l) => l.coords);
    return all.length ? L.latLngBounds(all) : null;
  }, [lotesVisibles]);

  const esRgb = herr.modo === 'rgb';
  const ndviRealActivo = herr.id === 'ndvi' && fuente === 'real' && Object.keys(idxReal).length > 0;
  const leyenda = herr.modo === 'agua' ? LEYENDAS.agua : LEYENDAS.optimo;

  // Valor/color por lote para la herramienta y fecha actuales.
  const pintado = useMemo(() => {
    return lotesVisibles.map((l) => {
      if (ndviRealActivo) {
        const r = idxReal[l.id];
        if (r && r.ndvi != null) {
          return { lote: l, color: colorNdvi(r.ndvi), estimado: !r.real, real: true };
        }
        return { lote: l, color: '#94a3b8', estimado: true, real: false, sinDato: true };
      }
      if (esRgb) return { lote: l, color: '#e2e8f0', rgb: true };
      const v = valorDemo(l.id, herr.id, fechaIdx);
      return { lote: l, color: colorPorValor(v, herr.modo), v };
    });
  }, [lotesVisibles, herr, fechaIdx, esRgb, ndviRealActivo, idxReal]);

  const stats = useMemo(() => {
    const ha = lotesVisibles.reduce((s, l) => s + l.hectareas, 0);
    if (ndviRealActivo) {
      const vs = lotesVisibles.map((l) => idxReal[l.id]?.ndvi).filter((n) => n != null);
      return {
        media: vs.length ? vs.reduce((s, v) => s + v, 0) / vs.length : 0,
        mediana: mediana(vs),
        hectareas: ha,
        nubosidad: null,
        modo: 'optimo',
      };
    }
    const vs = pintado.map((p) => p.v).filter((x) => x != null);
    return {
      media: vs.length ? vs.reduce((s, v) => s + v, 0) / vs.length : 0,
      mediana: mediana(vs),
      hectareas: ha,
      nubosidad: nubosidadDemo(fechaIdx),
      modo: herr.modo,
    };
  }, [pintado, lotesVisibles, fechaIdx, ndviRealActivo, idxReal, herr.modo]);

  // Cargar NDVI real para los campos visibles (limitado) desde api/sentinel.
  async function cargarNdviReal() {
    if (ndviCargando || fuente !== 'real') return;
    const objetivo = lotesVisibles.slice(0, MAX_NDVI);
    setNdviCargando(true);
    setNdviProg({ hechos: 0, total: objetivo.length });
    const acc = {};
    let hechos = 0;
    await mapLimit(objetivo, 5, async (l) => {
      const r = await cargarIndiceReal(l, { dias: 0 }).catch(() => null);
      if (r) acc[l.id] = r;
      hechos += 1;
      setNdviProg({ hechos, total: objetivo.length });
    });
    setIdxReal(acc);
    setNdviCargando(false);
  }

  // Seleccionar un lote: en modo real, consulta su índice.
  async function seleccionar(lote) {
    setSel(lote);
    setSelIdx(null);
    if (fuente !== 'real' || !lote.anillo) return;
    setSelCargando(true);
    const r = await cargarIndiceReal(lote, { dias: 0 }).catch(() => null);
    setSelIdx(r);
    setSelCargando(false);
  }

  return (
    <div className="relative mx-auto max-w-7xl px-2 py-3">
      {/* Banner según la fuente de datos */}
      {fuente === 'real' ? (
        <div className="mb-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          <strong>Datos reales</strong> de tu empresa. {nivel === 'cuartel'
            ? <>Nivel <strong>cuartel</strong> (unidad mínima): {lotesVisibles.length} cuarteles de {divisionSel}.</>
            : <>Nivel <strong>campo</strong>: {lotes.length} campos (agrotrack_geocercas).</>}
          {divCuarteles.length > 0 ? ' Cambia entre Campos/Cuarteles arriba a la izquierda.' : ''}
          {' '}El semáforo por defecto es <strong>demostración</strong>; usa <strong>“Cargar NDVI real”</strong> para
          traer índices Sentinel-2 reales (se marcan los estimados).
        </div>
      ) : (
        <div className="mb-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <strong>Vista de demostración.</strong> {fuente === 'cargando' ? 'Cargando lotes…' : 'No hay geocercas cargadas para esta empresa (o no hay sesión), se muestran polígonos y valores simulados.'}
        </div>
      )}

      <div className="relative overflow-hidden rounded-2xl border border-slate-200" style={{ height: '76vh', minHeight: 480 }}>
        <MapContainer bounds={bounds} className="h-full w-full" zoomControl={false} style={{ background: '#0b1220' }}>
          <TileLayer
            attribution="&copy; Esri"
            url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
            maxZoom={19}
          />
          <FitBounds bounds={bounds} />
          {pintado.map(({ lote, color, estimado, rgb }) => {
            const activo = sel?.id === lote.id;
            return (
              <Polygon
                key={lote.id}
                positions={lote.coords}
                eventHandlers={{ click: () => seleccionar(lote) }}
                pathOptions={{
                  color: activo ? '#ffffff' : color,
                  weight: activo ? 3 : 1,
                  dashArray: estimado && !rgb ? '4' : undefined,
                  fillColor: color,
                  fillOpacity: rgb ? 0 : estimado ? 0.35 : 0.6,
                }}
              />
            );
          })}
        </MapContainer>

        {/* Barra superior: volver + pestañas */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-[1200] p-3">
          <div className="pointer-events-auto flex items-center gap-2 overflow-x-auto">
            <Link to="/nax" className={`${panel} flex shrink-0 items-center gap-1 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-white`}>
              <ArrowLeft size={16} /> Catálogo
            </Link>
            {HERRAMIENTAS_MAPA.map((h) => (
              <button
                key={h.id}
                onClick={() => setHerr(h)}
                className={`shrink-0 rounded-lg px-3 py-2 text-sm font-medium shadow-sm transition ${
                  herr.id === h.id ? 'bg-emerald-700 text-white' : 'bg-white/95 text-slate-700 hover:bg-white'
                }`}
              >
                {h.label}
                {h.real && fuente === 'real' && <span className="ml-1 text-[10px] opacity-80">• real</span>}
              </button>
            ))}
          </div>
        </div>

        {/* Estadísticas (arriba izquierda) */}
        {!esRgb && (
          <div className={`${panel} absolute left-3 top-16 z-[1200] w-56 p-3`}>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-emerald-700">{herr.label}</p>
            {fuente === 'real' && divCuarteles.length > 0 && (
              <div className="mb-2 flex gap-1 rounded-lg bg-slate-100 p-0.5">
                {[['campo', 'Campos'], ['cuartel', 'Cuarteles']].map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => {
                      if (id === nivel) return;
                      setNivel(id);
                      setIdxReal({}); setSel(null);
                      setDivisionSel(id === 'cuartel' ? (divCuarteles[0]?.division || '') : 'todas');
                      if (id === 'campo') setCuarteles([]);
                    }}
                    className={`flex-1 rounded-md px-2 py-1 text-xs font-semibold transition ${nivel === id ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500'}`}
                  >{label}</button>
                ))}
              </div>
            )}
            {divisiones.length > (nivel === 'cuartel' ? 0 : 1) && (
              <label className="mb-2 block">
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
            {cuartelesCargando && (
              <p className="mb-2 flex items-center gap-1.5 text-[11px] text-slate-500"><Loader2 size={12} className="animate-spin" /> Cargando cuarteles…</p>
            )}
            <div className="grid grid-cols-2 gap-2 text-sm">
              <Stat k="Media" v={fmtValor(stats.media, stats.modo)} />
              <Stat k="Mediana" v={fmtValor(stats.mediana, stats.modo)} />
              <Stat k="Hectáreas" v={stats.hectareas.toLocaleString('es-PE', { maximumFractionDigits: 1 })} />
              <Stat k={nivel === 'cuartel' ? 'Cuarteles' : (fuente === 'real' || divisiones.length > 1 ? 'Campos' : 'Lotes')} v={lotesVisibles.length} />
            </div>
            {herr.id === 'ndvi' && fuente === 'real' && (
              <button
                onClick={cargarNdviReal}
                disabled={ndviCargando}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-2 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                {ndviCargando ? (
                  <><Loader2 size={13} className="animate-spin" /> {ndviProg.hechos}/{ndviProg.total}</>
                ) : (
                  <><RefreshCw size={13} /> {ndviRealActivo ? 'Recargar' : 'Cargar'} NDVI real</>
                )}
              </button>
            )}
            {ndviRealActivo && (
              <p className="mt-2 text-[11px] leading-snug text-slate-500">
                NDVI Sentinel-2 real · {Object.values(idxReal).filter((r) => r?.real).length} campos con imagen,
                {' '}{Object.values(idxReal).filter((r) => r && !r.real).length} estimados (contorno punteado).
              </p>
            )}
          </div>
        )}

        {/* Selector de fecha (abajo centro) — solo aplica a valores demo */}
        {!ndviRealActivo && (
          <div className={`${panel} absolute bottom-3 left-1/2 z-[1200] flex -translate-x-1/2 items-center gap-2 px-2 py-1.5`}>
            <button onClick={() => setFechaIdx((i) => Math.max(0, i - 1))} disabled={fechaIdx === 0}
              className="rounded-md p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30" aria-label="Fecha anterior">
              <ChevronLeft size={18} />
            </button>
            <span className="min-w-28 text-center text-sm font-semibold text-slate-800">{fechas[fechaIdx]}</span>
            <button onClick={() => setFechaIdx((i) => Math.min(fechas.length - 1, i + 1))} disabled={fechaIdx === fechas.length - 1}
              className="rounded-md p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30" aria-label="Fecha siguiente">
              <ChevronRight size={18} />
            </button>
            {stats.nubosidad != null && (
              <span className="ml-1 flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">
                <Cloud size={13} /> {stats.nubosidad}%
              </span>
            )}
          </div>
        )}

        {/* Leyenda (abajo derecha) */}
        <div className={`${panel} absolute bottom-3 right-3 z-[1200] max-w-[15rem] p-3`}>
          <p className="mb-2 text-xs font-semibold text-slate-700">
            {esRgb ? 'Imagen en color natural' : ndviRealActivo ? 'NDVI real · Sentinel-2' : `Semáforo · ${herr.label}`}
          </p>
          {esRgb ? (
            <p className="text-xs text-slate-500">Contornos de lote sobre la imagen satelital.</p>
          ) : (
            <ul className="space-y-1.5">
              {leyenda.map((e) => (
                <li key={e.l} className="flex items-center gap-2 text-xs text-slate-600">
                  <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: e.c }} />
                  {e.l}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Detalle del lote (arriba derecha) */}
        {sel && (
          <div className={`${panel} absolute right-3 top-16 z-[1200] w-64 p-3`}>
            <div className="flex items-start justify-between">
              <p className="text-sm font-bold text-slate-900">{sel.nombre}</p>
              <button onClick={() => { setSel(null); setSelIdx(null); }} className="text-slate-400 hover:text-slate-700" aria-label="Cerrar">
                <X size={16} />
              </button>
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
                    <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[11px] font-medium ${
                      selIdx.real ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                    }`}>
                      {selIdx.real ? 'Sentinel-2 real' : 'Estimado (sin imagen)'}
                    </span>
                  </>
                ) : (
                  <p className="pt-1 text-xs text-slate-500">No se pudo obtener el índice del lote.</p>
                )
              ) : (
                !esRgb && <Stat k={herr.label} v={fmtValor(valorDemo(sel.id, herr.id, fechaIdx), herr.modo)} />
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Stat({ k, v }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-slate-500">{k}</span>
      <span className="font-semibold text-slate-800">{v}</span>
    </div>
  );
}
