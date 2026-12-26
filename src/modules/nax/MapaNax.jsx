import React, { useMemo, useState } from 'react';
import { MapContainer, TileLayer, Polygon, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ChevronLeft, ChevronRight, Cloud, X, ArrowLeft, Satellite } from 'lucide-react';
import { Link } from 'react-router-dom';
import { generarLotesDemo, fechasDemo, valorDemo, nubosidadDemo } from './mapaDemo';

// Herramientas disponibles en el mapa y su "modo" de semáforo.
const HERRAMIENTAS_MAPA = [
  { id: 'agua-foliar', label: 'Agua foliar', modo: 'agua' },
  { id: 'evolucion-hidrica', label: 'Evolución hídrica', modo: 'agua' },
  { id: 'ndvi', label: 'NDVI', modo: 'optimo' },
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

function mediana(arr) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// Formatea un valor 0..1 según el modo, imitando las escalas de NAX.
function fmtValor(v, modo) {
  if (modo === 'agua') return (v * 2 - 1).toFixed(2); // escala -1..1
  return Math.round(v * 100).toString(); // 0..100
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
  const lotes = useMemo(() => generarLotesDemo(), []);
  const fechas = useMemo(() => fechasDemo(), []);
  const [herr, setHerr] = useState(HERRAMIENTAS_MAPA[0]);
  const [fechaIdx, setFechaIdx] = useState(fechas.length - 1);
  const [sel, setSel] = useState(null);

  const bounds = useMemo(() => {
    const all = lotes.flatMap((l) => l.coords);
    return all.length ? L.latLngBounds(all) : null;
  }, [lotes]);

  // Valores del lote para la herramienta y fecha actuales.
  const valores = useMemo(
    () => lotes.map((l) => ({ lote: l, v: valorDemo(l.id, herr.id, fechaIdx) })),
    [lotes, herr, fechaIdx],
  );

  const stats = useMemo(() => {
    const vs = valores.map((x) => x.v);
    const ha = lotes.reduce((s, l) => s + l.hectareas, 0);
    return {
      media: vs.reduce((s, v) => s + v, 0) / (vs.length || 1),
      mediana: mediana(vs),
      hectareas: ha,
      nubosidad: nubosidadDemo(fechaIdx),
    };
  }, [valores, lotes, fechaIdx]);

  const esRgb = herr.modo === 'rgb';
  const leyenda = herr.modo === 'agua' ? LEYENDAS.agua : LEYENDAS.optimo;

  return (
    <div className="relative mx-auto max-w-7xl px-2 py-3">
      {/* Banner honestidad */}
      <div className="mb-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
        <strong>Vista de demostración.</strong> Los polígonos y los valores del semáforo son simulados
        para mostrar la interfaz (estilo NAX). Aún no están conectados a Sentinel-2 ni a geocercas reales.
      </div>

      <div className="relative overflow-hidden rounded-2xl border border-slate-200" style={{ height: '76vh', minHeight: 480 }}>
        <MapContainer
          bounds={bounds}
          className="h-full w-full"
          zoomControl={false}
          style={{ background: '#0b1220' }}
        >
          <TileLayer
            attribution="&copy; Esri"
            url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
            maxZoom={19}
          />
          <FitBounds bounds={bounds} />
          {valores.map(({ lote, v }) => {
            const color = esRgb ? '#e2e8f0' : colorPorValor(v, herr.modo);
            const activo = sel?.id === lote.id;
            return (
              <Polygon
                key={lote.id}
                positions={lote.coords}
                eventHandlers={{ click: () => setSel(lote) }}
                pathOptions={{
                  color: activo ? '#ffffff' : color,
                  weight: activo ? 3 : 1,
                  fillColor: color,
                  fillOpacity: esRgb ? 0 : 0.6,
                }}
              />
            );
          })}
        </MapContainer>

        {/* Barra superior: volver + pestañas de herramientas */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-[1200] p-3">
          <div className="pointer-events-auto flex items-center gap-2 overflow-x-auto">
            <Link
              to="/nax"
              className={`${panel} flex shrink-0 items-center gap-1 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-white`}
            >
              <ArrowLeft size={16} /> Catálogo
            </Link>
            {HERRAMIENTAS_MAPA.map((h) => (
              <button
                key={h.id}
                onClick={() => setHerr(h)}
                className={`shrink-0 rounded-lg px-3 py-2 text-sm font-medium shadow-sm transition ${
                  herr.id === h.id
                    ? 'bg-emerald-700 text-white'
                    : 'bg-white/95 text-slate-700 hover:bg-white'
                }`}
              >
                {h.label}
              </button>
            ))}
          </div>
        </div>

        {/* Panel de estadísticas (arriba izquierda) */}
        {!esRgb && (
          <div className={`${panel} absolute left-3 top-16 z-[1200] w-56 p-3`}>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-emerald-700">
              {herr.label}
            </p>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <Stat k="Media" v={fmtValor(stats.media, herr.modo)} />
              <Stat k="Mediana" v={fmtValor(stats.mediana, herr.modo)} />
              <Stat k="Hectáreas" v={stats.hectareas.toLocaleString('es-PE', { maximumFractionDigits: 1 })} />
              <Stat k="Lotes" v={lotes.length} />
            </div>
          </div>
        )}

        {/* Selector de fecha (abajo centro) */}
        <div className={`${panel} absolute bottom-3 left-1/2 z-[1200] flex -translate-x-1/2 items-center gap-2 px-2 py-1.5`}>
          <button
            onClick={() => setFechaIdx((i) => Math.max(0, i - 1))}
            disabled={fechaIdx === 0}
            className="rounded-md p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
            aria-label="Fecha anterior"
          >
            <ChevronLeft size={18} />
          </button>
          <span className="min-w-28 text-center text-sm font-semibold text-slate-800">{fechas[fechaIdx]}</span>
          <button
            onClick={() => setFechaIdx((i) => Math.min(fechas.length - 1, i + 1))}
            disabled={fechaIdx === fechas.length - 1}
            className="rounded-md p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
            aria-label="Fecha siguiente"
          >
            <ChevronRight size={18} />
          </button>
          <span className="ml-1 flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">
            <Cloud size={13} /> {stats.nubosidad}%
          </span>
        </div>

        {/* Leyenda (abajo derecha) */}
        <div className={`${panel} absolute bottom-3 right-3 z-[1200] max-w-[15rem] p-3`}>
          <p className="mb-2 text-xs font-semibold text-slate-700">
            {esRgb ? 'Imagen en color natural' : `Semáforo · ${herr.label}`}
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

        {/* Detalle del lote seleccionado (arriba derecha) */}
        {sel && (
          <div className={`${panel} absolute right-3 top-16 z-[1200] w-60 p-3`}>
            <div className="flex items-start justify-between">
              <p className="text-sm font-bold text-slate-900">{sel.nombre}</p>
              <button onClick={() => setSel(null)} className="text-slate-400 hover:text-slate-700" aria-label="Cerrar">
                <X size={16} />
              </button>
            </div>
            <div className="mt-2 space-y-1 text-sm">
              <Stat k="Variedad" v={sel.variedad} />
              <Stat k="Superficie" v={`${sel.hectareas} ha`} />
              {!esRgb && (
                <Stat
                  k={herr.label}
                  v={fmtValor(valorDemo(sel.id, herr.id, fechaIdx), herr.modo)}
                />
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
