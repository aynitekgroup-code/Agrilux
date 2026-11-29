import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CircleMarker, GeoJSON, MapContainer, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
import { Mic, MicOff } from 'lucide-react';
import { prepararRecorrido } from '../../../../agentes/hunter/parse-core.mjs';
import { listarGeocercas } from '../../../lib/agrotrackGeocercas';
import { estadoHunter } from '../../../lib/hunterEstado';
import { coordenadasHunter, tramosMapaHunter } from '../../../lib/hunterMapa';
import { supabase } from '../../../lib/supabase';
import 'leaflet/dist/leaflet.css';

const hoyPeru = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const fechaPeru = (fecha) => Number.isFinite(Date.parse(fecha || '')) ? new Date(fecha).toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'medium' }) : 'Sin fecha';

function AjustarMapa({ puntos }) {
  const mapa = useMap();
  useEffect(() => {
    if (!puntos.length) return;
    if (puntos.length === 1) mapa.setView(puntos[0], 15);
    else mapa.fitBounds(puntos, { padding: [30, 30], maxZoom: 16 });
  }, [mapa, puntos]);
  return null;
}

export default function HunterMapa({ empresaId }) {
  const [modo, setModo] = useState('vivo');
  const [unidades, setUnidades] = useState([]);
  const [geocercas, setGeocercas] = useState([]);
  const [avisoGeo, setAvisoGeo] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [equipo, setEquipo] = useState('');
  const [dia, setDia] = useState(hoyPeru);
  const [puntos, setPuntos] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [errorVivo, setErrorVivo] = useState('');
  const [ahora, setAhora] = useState(Date.now());
  const [revision, setRevision] = useState(0);
  const [revisionHistorico, setRevisionHistorico] = useState(0);
  const [capa, setCapa] = useState('satelite');
  // Voz
  const [escuchando, setEscuchando] = useState(false);
  const [mensajeVoz, setMensajeVoz] = useState('');
  const recognitionRef = useRef(null);
  const voiceSequence = useRef(0);

  useEffect(() => {
    if (!empresaId) return undefined;
    let activo = true;
    setUnidades([]); setEquipo(''); setPuntos([]); setGeocercas([]); setErrorVivo(''); setAvisoGeo('');
    async function cargar() {
      const todas = [];
      for (let inicio = 0; ; inicio += 200) {
        const { data, error: fallo } = await supabase.from('agrotrack_hunter_estado_vivo').select('equipo_id,unidad,fecha,latitud,longitud,velocidad_kmh,ignicion,direccion,actualizado_en').eq('empresa_id', empresaId).order('equipo_id').range(inicio, inicio + 199);
        if (fallo) { if (activo) setErrorVivo('No se pudieron cargar las posiciones Hunter.'); return; }
        todas.push(...(data || []));
        if ((data || []).length < 200) break;
      }
      if (activo) { setUnidades(todas); setErrorVivo(''); setAhora(Date.now()); }
    }
    cargar();
    const timer = setInterval(cargar, 60000);
    listarGeocercas(empresaId).then((g) => { if (activo) setGeocercas(g.filter((x) => ['Polygon', 'MultiPolygon'].includes(x.geometria?.type))); }).catch(() => { if (activo) setAvisoGeo('No se pudieron cargar las geocercas de la empresa.'); });
    return () => { activo = false; clearInterval(timer); };
  }, [empresaId, revision]);

  useEffect(() => {
    setPuntos([]); setError(''); setCargando(false);
    if (modo !== 'historico' || !equipo || !dia || !empresaId) return undefined;
    if (dia > hoyPeru()) { setError('Elige una fecha hasta hoy.'); return undefined; }
    let activo = true;
    setCargando(true);
    (async () => {
      try {
        const { data, error: fallo } = await supabase.functions.invoke('hunter-recorrido', { body: { equipo, dia } });
        if (fallo) throw new Error('No se pudo consultar el recorrido Hunter.');
        const recorrido = prepararRecorrido(data);
        if (String(recorrido.equipo_id) !== String(equipo)) throw new Error('Hunter devolvió un equipo diferente.');
        if (activo) setPuntos(recorrido.puntos.filter((p) => Date.parse(p.fecha) <= Date.now()));
      } catch (e) { if (activo) setError(e.message || 'No se pudo consultar Hunter.'); }
      finally { if (activo) setCargando(false); }
    })();
    return () => { activo = false; };
  }, [modo, equipo, dia, empresaId, revisionHistorico]);

  const visibles = useMemo(() => unidades.filter((u) => `${u.unidad || ''} ${u.equipo_id}`.toLocaleLowerCase('es').includes(busqueda.trim().toLocaleLowerCase('es'))), [unidades, busqueda]);
  const posiciones = useMemo(() => modo === 'vivo' ? visibles.map(coordenadasHunter).filter(Boolean) : puntos.map(coordenadasHunter).filter(Boolean), [modo, visibles, puntos]);
  const tramos = useMemo(() => tramosMapaHunter(puntos), [puntos]);
  const sinCoordenadas = visibles.filter((u) => !coordenadasHunter(u)).length;

  // Buscador por voz (Web Speech API)
  const normalizarBusqueda = (texto) =>
    (texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');

  const aplicarVoz = (transcript) => {
    const limpio = transcript.trim();
    if (!limpio) return;
    setBusqueda(limpio);
    setMensajeVoz(`Buscando: "${limpio}"`);
  };

  const toggleVoz = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setMensajeVoz('Tu navegador no soporta voz. Usa Chrome o Edge.');
      return;
    }
    if (escuchando) {
      recognitionRef.current?.stop();
      setEscuchando(false);
      return;
    }
    voiceSequence.current += 1;
    const seq = voiceSequence.current;
    const rec = new SpeechRecognition();
    rec.lang = 'es-PE';
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 3;
    recognitionRef.current = rec;
    rec.onresult = (event) => {
      if (seq !== voiceSequence.current) return;
      const transcript = Array.from(event.results)
        .map((r) => r[0].transcript)
        .join(' ')
        .trim();
      if (event.results[0].isFinal) {
        aplicarVoz(transcript);
        setEscuchando(false);
      }
    };
    rec.onerror = (event) => {
      if (seq !== voiceSequence.current) return;
      const mensajes = {
        'not-allowed': 'Permite el micrófono en el navegador.',
        'service-not-allowed': 'Servicio de voz no disponible.',
        'no-speech': 'No te escuché. Intenta de nuevo.',
        network: 'La voz necesita internet.',
      };
      setMensajeVoz(mensajes[event.error] || 'Error de voz.');
      setEscuchando(false);
    };
    rec.onend = () => {
      if (seq === voiceSequence.current) setEscuchando(false);
    };
    setEscuchando(true);
    setMensajeVoz('Escuchando… di la unidad.');
    rec.start();
  };

  return <section className="space-y-3 rounded-xl border border-emerald-200 bg-white p-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-bold text-slate-900">Mapa de flota · Hunter 360</h3><p className="text-xs text-slate-600">Posiciones y recorridos exclusivamente de Hunter · hora Perú.</p></div><button type="button" className="rounded border px-3 py-2 text-xs font-semibold" onClick={() => setRevision((n) => n + 1)}>Actualizar posiciones</button></div>
    <div className="flex flex-wrap gap-2" aria-label="Vistas del mapa Hunter">{[['vivo', 'Ubicación de unidades'], ['historico', 'Ubicación histórica']].map(([id, titulo]) => <button type="button" key={id} aria-pressed={modo === id} onClick={() => setModo(id)} className={`rounded-lg border px-3 py-2 text-sm font-semibold ${modo === id ? 'bg-emerald-800 text-white' : 'bg-white text-emerald-800'}`}>{titulo}</button>)}</div>
    <div className="flex flex-wrap items-end gap-3 text-sm">
      {modo === 'vivo' ? (
        <label className="flex items-center gap-2">
          Buscar unidad
          <div className="relative">
            <input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Nombre o identificador"
              className="block rounded border p-2 pr-10"
            />
            <button
              type="button"
              onClick={toggleVoz}
              disabled={escuchando}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-emerald-700 hover:text-emerald-900"
              aria-label={escuchando ? 'Detener búsqueda por voz' : 'Buscar unidad por voz'}
              title={escuchando ? 'Escuchando…' : 'Buscar por voz'}
            >
              {escuchando ? <MicOff size={18} className="animate-pulse" /> : <Mic size={18} />}
            </button>
          </div>
        </label>
      ) : (
        <>
          <label>
            Unidad Hunter
            <select value={equipo} onChange={(e) => setEquipo(e.target.value)} className="block max-w-full rounded border p-2">
              <option value="">Selecciona una unidad</option>
              {unidades.map((u) => <option key={u.equipo_id} value={u.equipo_id}>{u.unidad || u.equipo_id}</option>)}
            </select>
          </label>
          <label>
            Fecha (Perú)
            <input type="date" max={hoyPeru()} value={dia} onChange={(e) => setDia(e.target.value)} className="block rounded border p-2" />
          </label>
          <button type="button" disabled={!equipo || cargando} onClick={() => setRevisionHistorico((n) => n + 1)} className="rounded border px-3 py-2 text-xs disabled:opacity-50">
            Consultar de nuevo
          </button>
        </>
      )}
      <button type="button" onClick={() => setCapa((c) => c === 'satelite' ? 'calle' : 'satelite')} className="rounded border px-3 py-2 text-xs">
        Vista {capa === 'satelite' ? 'calle' : 'satélite'}
      </button>
    </div>
    {mensajeVoz && <p className="text-xs text-slate-600">{mensajeVoz}</p>}
    {errorVivo && <p role="alert" className="text-sm text-red-700">{errorVivo}</p>}{avisoGeo && <p role="status" className="text-xs text-amber-800">{avisoGeo}</p>}{error && <p role="alert" className="text-sm text-red-700">{error}</p>}{cargando && <p role="status" className="text-sm">Consultando recorrido Hunter…</p>}
    {modo === 'vivo' ? <p className="text-xs text-slate-600">{visibles.length} unidades · {sinCoordenadas} sin coordenadas válidas. La posición puede ser antigua; revisa su fecha.</p> : <p className="text-xs text-slate-600">{!equipo ? 'Selecciona unidad y fecha.' : `${puntos.length} puntos válidos. Los huecos mayores de 5 minutos no se unen; las líneas entre puntos no confirman la ruta exacta.`}</p>}
    <MapContainer center={[-6.78, -79.83]} zoom={12} className="h-[65vh] min-h-[350px] w-full rounded-lg" scrollWheelZoom>
      <TileLayer key={capa} maxZoom={21} maxNativeZoom={19} attribution={capa === 'satelite' ? 'Tiles &copy; Esri' : '&copy; OpenStreetMap contributors'} url={capa === 'satelite' ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}' : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'} />
      <AjustarMapa puntos={posiciones} />
      {geocercas.map((g) => <GeoJSON key={g.id} data={g.geometria} style={{ color: '#059669', weight: 1, fillOpacity: 0.06 }} onEachFeature={(_, layer) => { const texto = document.createElement('span'); texto.textContent = g.nombre || 'Geocerca'; layer.bindTooltip(texto); }} />)}
      {modo === 'vivo' && visibles.filter(coordenadasHunter).map((u) => <CircleMarker key={u.equipo_id} center={coordenadasHunter(u)} radius={8} pathOptions={{ color: estadoHunter(u, ahora) === 'Sin reporte reciente' ? '#b91c1c' : '#047857', fillOpacity: 0.9 }}><Popup><strong>{u.unidad || u.equipo_id}</strong><br />{estadoHunter(u, ahora)}<br />Última posición: {fechaPeru(u.fecha)} (Perú)<br />Velocidad: {u.velocidad_kmh == null ? 'Sin dato' : `${u.velocidad_kmh} km/h`}<br />{u.direccion || 'Sin dirección'}<br /><button type="button" onClick={() => { setEquipo(u.equipo_id); setModo('historico'); }}>Ver ubicación histórica</button></Popup></CircleMarker>)}
      {modo === 'historico' && tramos.map((t, i) => <Polyline key={i} positions={t} pathOptions={{ color: '#2563eb', weight: 4 }} />)}
      {modo === 'historico' && puntos.map((p) => <CircleMarker key={p.punto_id} center={coordenadasHunter(p)} radius={3} pathOptions={{ color: '#1d4ed8' }}><Popup>{fechaPeru(p.fecha)} (Perú)<br />Velocidad: {p.velocidad_kmh} km/h<br />{p.evento || 'Sin evento'}</Popup></CircleMarker>)}
    </MapContainer>
  </section>;
}
