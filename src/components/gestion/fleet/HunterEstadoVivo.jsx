import React, { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, Gauge, MapPinned, Radio, RotateCw, Share2 } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { compararUnidades } from '../../../lib/agrotrackReporteFilas';
import { formatearFechaHora, formatearFechaLarga } from '../../../lib/agrotrackFlota';
import { exportarStatusHunterExcel, geocercaHunter } from '../../../lib/hunterStatusExport';
import { filtrarUnidadesHunter, opcionesFiltrosHunter } from '../../../lib/hunterStatusFiltros';
import { describirLatidoHunter, estadoHunter } from '../../../lib/hunterEstado';
import { imagenStatusHunter, prepararStatusCompartido } from '../../../lib/hunterCompartir';
import {
  BotonVerMas,
  ControlesFiltroUnidadGrupo,
  ControlesRango,
  CuerpoEstado,
  RelojEnVivo,
  numero,
  useLimiteFilas,
  useRango,
} from './reportesComunes';

/**
 * Reporte "Status de maquinaria · Hunter 360" con la MISMA estructura que el
 * de Zonar (FleetUnitStatus): cabecera con reloj de Perú y "Generado", chip
 * "En línea · leído hace…", botones Actualizar/Excel, toggle Tiempo real /
 * Histórico, filtros Mostrar + unidad/grupo + geocerca, tabla plana de 15
 * filas con "Ver más" y pie con los conteos.
 *
 * Los datos siguen siendo EXCLUSIVAMENTE de Hunter (agrotrack_hunter_*): aquí
 * no se consulta nada de Zonar. La clasificación es la de estadoHunter, que
 * describe la última posición, no el trabajo efectivo.
 *
 * MODO HISTÓRICO: Hunter solo guarda la ÚLTIMA posición de cada unidad (no hay
 * historial de posiciones), así que el rango marca qué unidades tienen su
 * última posición dentro del rango elegido. Las que no quedan como
 * "Sin reporte en el rango" con las columnas de posición vacías: nunca se
 * promete una posición que Hunter no conserva.
 */
const COLUMNAS = [
  { label: 'Unidad', clase: 'text-left' },
  { label: 'Área', clase: 'text-left' },
  { label: 'Geocerca', clase: 'text-left' },
  { label: 'Última posición', clase: 'text-left' },
  { label: 'Estado', clase: 'text-left' },
  { label: 'Últ. evento', clase: 'text-left' },
  { label: 'Velocidad', clase: 'text-right' },
  { label: 'Dirección', clase: 'text-left' },
  { label: 'Sincronización', clase: 'text-left' },
];

/** La pantalla Hunter se recarga sola cada minuto (como el agente de Zonar). */
const AUTOREFRESCO_MS = 60 * 1000;

const FUERA = 'Sin reporte en el rango';

const CATEGORIAS = ['En movimiento', 'Encendido / movimiento lento', 'Encendido / detenido', 'Apagado', 'Sin reporte reciente', 'Desconocido'];

const TONOS = {
  'En movimiento': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Encendido / movimiento lento': 'bg-amber-50 text-amber-700 border-amber-200',
  'Encendido / detenido': 'bg-orange-50 text-orange-700 border-orange-200',
  'Apagado': 'bg-slate-100 text-slate-600 border-slate-200',
  'Sin reporte reciente': 'bg-rose-50 text-rose-700 border-rose-200',
  'Sin reportar': 'bg-amber-50 text-amber-800 border-amber-300',
  'Inactiva': 'bg-slate-100 text-slate-600 border-slate-300',
  'Sin reporte': 'bg-slate-50 text-slate-500 border-slate-200',
  'Desconocido': 'bg-slate-50 text-slate-500 border-slate-200',
  [FUERA]: 'bg-rose-50 text-rose-700 border-rose-300',
};

/** Etiquetas cortas del pie (como "En ruta"/"Detenidas" en Zonar). */
const CUENTAS = {
  'En movimiento': 'En movimiento',
  'Encendido / movimiento lento': 'Lento',
  'Encendido / detenido': 'Detenidas',
  'Apagado': 'Apagado',
  'Sin reporte reciente': 'Sin conexión',
  'Sin reportar': 'Sin reportar',
  'Inactiva': 'Inactivas',
  'Sin reporte': 'Sin reporte',
  'Desconocido': 'Desconocidas',
  [FUERA]: 'Fuera del rango',
};

function dentroDeRango(iso, desdeMs, hastaMs) {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return false;
  if (Number.isFinite(desdeMs) && t < desdeMs) return false;
  if (Number.isFinite(hastaMs) && t > hastaMs) return false;
  return true;
}

function ChipEstado({ etiqueta }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[11px] font-semibold whitespace-nowrap border ${TONOS[etiqueta] || TONOS.Desconocido}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70" aria-hidden="true" />
      {etiqueta}
    </span>
  );
}

export default function HunterEstadoVivo({ empresaId }) {
  const [filas, setFilas] = useState([]);
  const [estadoCarga, setEstadoCarga] = useState('cargando');
  const [error, setError] = useState('');
  const [ahora, setAhora] = useState(() => Date.now());
  const [intento, setIntento] = useState(0);
  const [generadoEn, setGeneradoEn] = useState(null);

  // Modo TIEMPO REAL (default): última posición de cada unidad en
  // agrotrack_hunter_estado_vivo. "Histórico" aplica el rango elegido sobre
  // esa misma última posición (Hunter no guarda historial de posiciones).
  const [tiempoReal, setTiempoReal] = useState(true);

  const [mostrar, setMostrar] = useState('grupos');
  const [opcionFiltro, setOpcionFiltro] = useState('');
  const [filtroGeocerca, setFiltroGeocerca] = useState('');
  const [filtroArea, setFiltroArea] = useState('');
  const [gruposDisponibles, setGruposDisponibles] = useState(true);
  const [areasDisponibles, setAreasDisponibles] = useState(true);
  const [geocercasDisponibles, setGeocercasDisponibles] = useState(true);
  const [departamentosDisponibles, setDepartamentosDisponibles] = useState(true);
  const [errorDescarga, setErrorDescarga] = useState('');
  const [compartiendo, setCompartiendo] = useState(false);
  const [avisoCompartir, setAvisoCompartir] = useState('');

  // Última sincronización del lote Hunter (todas las filas se guardan juntas).
  const ultimaSincronizacion = useMemo(() => {
    let max = 0;
    for (const f of filas) {
      const t = Date.parse(f.actualizado_en || f.fecha || '');
      if (Number.isFinite(t) && t > max) max = t;
    }
    return max ? new Date(max).toISOString() : null;
  }, [filas]);

  const latido = describirLatidoHunter(ultimaSincronizacion, new Date(ahora));

  // Periodo "último dato Hunter" para precargar el selector de rango
  // (mismo papel que agrotrack_posiciones del reporte de Zonar).
  const periodo = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    for (const f of filas) {
      const t = Date.parse(f.actualizado_en || f.fecha || '');
      if (!Number.isFinite(t)) continue;
      if (t < min) min = t;
      if (t > max) max = t;
    }
    return Number.isFinite(min) ? { desde: new Date(min).toISOString(), hasta: new Date(max).toISOString() } : null;
  }, [filas]);

  const {
    rango, setRango, dia, setDia, mes, setMes,
    desdeHora, setDesdeHora, hastaHora, setHastaHora,
    consulta, pendienteDeFecha,
  } = useRango(periodo);

  useEffect(() => {
    if (!empresaId) return undefined;
    let activo = true;
    async function cargar(silencioso) {
      if (!silencioso) setEstadoCarga('cargando');
      try {
        const todas = [];
        const asignaciones = [];
        let disponible = true;
        for (let inicio = 0; ; inicio += 200) {
          const { data, error: e } = await supabase.from('agrotrack_hunter_grupos').select('equipo_id,grupo').eq('empresa_id', empresaId).order('equipo_id').order('grupo').range(inicio, inicio + 199);
          if (e?.code === '42P01' || e?.code === 'PGRST205') { disponible = false; break; }
          if (e) throw e;
          asignaciones.push(...(data || []));
          if ((data || []).length < 200) break;
        }
        if (activo) setGruposDisponibles(disponible);
        const gruposPorEquipo = new Map();
        for (const a of asignaciones) {
          if (!gruposPorEquipo.has(a.equipo_id)) gruposPorEquipo.set(a.equipo_id, []);
          gruposPorEquipo.get(a.equipo_id).push(a.grupo);
        }
        const areasPorEquipo = new Map();
        let areasOk = true;
        for (let inicio = 0; ; inicio += 200) {
          const { data, error: e } = await supabase.from('agrotrack_hunter_areas').select('equipo_id,area').eq('empresa_id', empresaId).order('equipo_id').range(inicio, inicio + 199);
          if (e?.code === '42P01' || e?.code === 'PGRST205') { areasOk = false; break; }
          if (e) throw e;
          for (const a of data || []) areasPorEquipo.set(a.equipo_id, a.area);
          if ((data || []).length < 200) break;
        }
        if (activo) setAreasDisponibles(areasOk);
        for (let inicio = 0; ; inicio += 200) {
          let { data, error: e } = await supabase.rpc('agrotrack_hunter_estado_geocercas', { p_empresa_id: empresaId, p_offset: inicio, p_limite: 200 });
          if (e?.code === 'PGRST202') {
            if (activo) setGeocercasDisponibles(false);
            ({ data, error: e } = await supabase.from('agrotrack_hunter_estado_vivo').select('equipo_id,unidad,fecha,velocidad_kmh,ignicion,direccion,actualizado_en').eq('empresa_id', empresaId).order('equipo_id').range(inicio, inicio + 199));
          } else if (!e && activo) setGeocercasDisponibles(true);
          if (e) throw e;
          const { data: departamentos, error: errorDepartamento } = await supabase.rpc('agrotrack_hunter_departamentos', { p_empresa_id: empresaId, p_offset: inicio, p_limite: 200 });
          if (errorDepartamento && errorDepartamento.code !== 'PGRST202') throw errorDepartamento;
          if (activo) setDepartamentosDisponibles(!errorDepartamento);
          const porEquipo = new Map((departamentos || []).map((d) => [d.equipo_id, d.departamento]));
          todas.push(...(data || []).map((f) => ({ ...f, departamento: porEquipo.get(f.equipo_id) || null, area_operativa: areasPorEquipo.get(f.equipo_id) || null, grupos_operativos: gruposPorEquipo.get(f.equipo_id) || [] })));
          if ((data || []).length < 200) break;
        }
        if (activo) {
          setFilas(todas);
          setAhora(Date.now());
          setGeneradoEn(new Date());
          setError('');
          setEstadoCarga(todas.length ? 'listo' : 'vacio');
        }
      } catch (e) {
        if (activo) {
          setError(e?.code === '42P01' || e?.code === 'PGRST205' ? 'Ejecuta scripts/agrotrack-hunter-tiempo-real.sql en Supabase.' : e?.message || 'No se pudo consultar Hunter.');
          setEstadoCarga('error');
        }
      }
    }
    cargar(false);
    const timer = setInterval(() => cargar(true), AUTOREFRESCO_MS);
    return () => { activo = false; clearInterval(timer); };
  }, [empresaId, intento]);

  const ordenadas = useMemo(() => [...filas].sort(compararUnidades), [filas]);
  const opciones = useMemo(() => opcionesFiltrosHunter(ordenadas), [ordenadas]);

  // Conserva el filtro visible si un refresco deja su geocerca o grupo vacío.
  const opcionesGrupo = mostrar === 'grupos' && opcionFiltro && !opciones.grupos.includes(opcionFiltro)
    ? [...opciones.grupos, opcionFiltro] : opciones.grupos;
  const opcionesGeocerca = filtroGeocerca && !opciones.geocercas.includes(filtroGeocerca)
    ? [...opciones.geocercas, filtroGeocerca] : opciones.geocercas;
  const opcionesUnidad = mostrar === 'unidades' && opcionFiltro && !opciones.unidades.some(({ valor }) => valor === opcionFiltro)
    ? [...opciones.unidades, { valor: opcionFiltro, etiqueta: opcionFiltro }] : opciones.unidades;

  const opcionesAreas = useMemo(() => {
    const set = new Set(ordenadas.map((f) => f.area_operativa || '').filter(Boolean));
    return [...set].sort((a, b) => a.localeCompare(b, 'es'));
  }, [ordenadas]);

  const desdeMs = Date.parse(consulta.desde || '');
  const hastaMs = Date.parse(consulta.hasta || '');

  // Filas visibles con los filtros aplicados. En modo Histórico se marca con
  // `fueraDeRango` a la unidad cuya última posición no cae en el rango.
  const filasVistas = useMemo(
    () => filtrarUnidadesHunter(ordenadas, { mostrar, opcionFiltro, filtroGeocerca, filtroArea: filtroArea || '' })
      .map((f) => (tiempoReal || dentroDeRango(f.fecha, desdeMs, hastaMs) ? f : { ...f, fueraDeRango: true })),
    [ordenadas, mostrar, opcionFiltro, filtroGeocerca, filtroArea, tiempoReal, desdeMs, hastaMs],
  );

  // Tabla limitada a 15 filas; Excel, pie y compartición usan la lista completa.
  const { filasVistas: filasTabla, expandido, alternar, total } = useLimiteFilas(filasVistas);

  // Estado contra "ahora" en tiempo real, o contra el cierre del rango (acotado
  // a la hora actual) en histórico: mismo criterio que Zonar usa con periodo.hasta.
  const refEstado = tiempoReal ? ahora : Math.min(Number.isFinite(hastaMs) ? hastaMs : Infinity, ahora);
  const clasificar = (f) => (f.fueraDeRango ? FUERA : estadoHunter(f, refEstado));
  const conteos = useMemo(() => {
    const c = {};
    for (const f of filasVistas) c[clasificar(f)] = (c[clasificar(f)] || 0) + 1;
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filasVistas, refEstado]);

  const filtroTexto = [
    mostrar === 'unidades' && opcionFiltro ? `máquina ${opcionFiltro}` : '',
    mostrar === 'grupos' && opcionFiltro ? `grupo ${opcionFiltro}` : '',
    filtroArea ? `área ${filtroArea}` : '',
    filtroGeocerca ? `geocerca ${filtroGeocerca}` : '',
  ].filter(Boolean).join(' · ');

  const estado = estadoCarga === 'listo' ? 'ok' : estadoCarga;
  const rangoTexto = tiempoReal ? 'tiempo real' : (consulta.texto || 'el rango elegido');
  const textoActualizacion = tiempoReal
    ? 'se recarga sola cada minuto'
    : `última posición dentro de ${consulta.texto || 'el rango elegido'}`;

  const mensajePendiente = rango === 'todo' && !periodo?.desde
    ? 'Esta empresa todavía no tiene posiciones Hunter guardadas, así que no hay estados que mostrar.'
    : 'Esperando el último dato Hunter para precargar el selector de rango…';

  const reportando = filasVistas.length - (conteos['Sin reporte reciente'] || 0);
  const enRango = filasVistas.length - (conteos[FUERA] || 0);
  const fueraDeRango = conteos[FUERA] || 0;
  const sinReporteReciente = conteos['Sin reporte reciente'] || 0;

  const puedeExportar = estado === 'ok' && filasVistas.length > 0;

  async function descargar() {
    setErrorDescarga('');
    try {
      await exportarStatusHunterExcel(filasVistas, {
        fecha: formatearFechaLarga,
        clasificar,
        dentro: (f) => !f.fueraDeRango,
        nota: tiempoReal ? '' : `Modo histórico (${consulta.texto || 'rango elegido'}): Hunter solo conserva la última posición de cada unidad, por lo que las filas sin posición dentro del rango aparecen como «${FUERA}» y sus columnas de posición quedan vacías.`,
      });
    } catch (e) { setErrorDescarga(e?.message || 'No se pudo generar el Excel.'); }
  }

  async function compartir() {
    setAvisoCompartir('');
    if (filasVistas.length > 150) { setAvisoCompartir('Aplica un filtro para compartir hasta 150 unidades por imagen.'); return; }
    setCompartiendo(true);
    try {
      const filtros = [
        opcionFiltro && `${mostrar === 'grupos' ? 'Grupo' : 'Unidad'}: ${opcionFiltro}`,
        filtroGeocerca && `Geocerca: ${filtroGeocerca}`,
        !tiempoReal && `Rango: ${consulta.texto || 'histórico'}`,
      ].filter(Boolean).join(' · ') || 'Todos';
      const reporte = prepararStatusCompartido(filasVistas, {
        fecha: formatearFechaHora,
        clasificar,
        geocerca: geocercaHunter,
        dentro: (f) => !f.fueraDeRango,
        filtros,
        generado: new Date().toISOString(),
      });
      const blob = await imagenStatusHunter(reporte);
      const archivo = new File([blob], 'agrilux-status-hunter.png', { type: 'image/png' });
      if (navigator.share && navigator.canShare?.({ files: [archivo] })) {
        await navigator.share({ title: 'Status de maquinaria · Hunter 360', files: [archivo] });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = archivo.name; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setAvisoCompartir('Imagen descargada. Ábrela desde Descargas para compartirla.');
      }
    } catch (e) { if (e?.name !== 'AbortError') setAvisoCompartir('No se pudo compartir la imagen. Intenta de nuevo o usa Descargar Excel.'); }
    finally { setCompartiendo(false); }
  }

  return (
    <div className="min-w-0">
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm min-w-0">
        <div className="p-4 sm:p-5 border-b border-slate-50 space-y-3">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <MapPinned size={17} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">Status de maquinaria</h2>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700">Hunter 360</span>
              </div>
              <p className="text-xs text-slate-500">
                Última posición informada por Hunter · una fila por equipo · la pantalla se recarga sola cada minuto.
              </p>
              {generadoEn ? (
                <p className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide"
                    title="Reloj de Perú. No indica la antigüedad del dato: para eso mira «leído hace…»"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
                    Hora Perú <RelojEnVivo />
                  </span>
                  <span>
                    Generado: {generadoEn.toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })}
                    {' · '}{textoActualizacion}
                  </span>
                </p>
              ) : null}
            </div>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <span
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap"
                title="Última sincronización de las unidades Hunter en Agrilux (agrotrack_hunter_estado_vivo)"
              >
                <span className={`w-1.5 h-1.5 rounded-full ${latido.viejo ? 'bg-amber-500' : 'bg-emerald-500 animate-pulse'}`} aria-hidden="true" />
                En línea · {latido.texto}
              </span>
              <button
                type="button"
                onClick={() => setIntento((n) => n + 1)}
                disabled={estado === 'cargando'}
                title="Volver a leer las posiciones Hunter ahora (también se recarga sola cada minuto)"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:border-forest hover:text-forest disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <RotateCw size={13} className={estado === 'cargando' ? 'animate-spin' : ''} />
                {estado === 'cargando' ? 'Actualizando…' : 'Actualizar'}
              </button>
              <button
                type="button"
                onClick={descargar}
                disabled={!puedeExportar}
                className="inline-flex items-center gap-1.5 rounded-lg border border-forest bg-forest px-2.5 py-1.5 text-[11px] font-semibold text-white hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <FileSpreadsheet size={13} /> Excel
              </button>
              <button
                type="button"
                onClick={compartir}
                disabled={!puedeExportar || compartiendo}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-40 transition-colors"
              >
                <Share2 size={13} /> {compartiendo ? 'Preparando…' : 'Compartir'}
              </button>
            </div>
          </div>
          {errorDescarga ? <p role="alert" className="text-[10px] text-red-600">{errorDescarga}</p> : null}
          {avisoCompartir ? <p role="status" className="text-[10px] text-slate-500">{avisoCompartir}</p> : null}

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => setTiempoReal(true)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-semibold transition-colors ${tiempoReal ? 'bg-forest text-white' : 'text-slate-500 hover:text-forest'}`}
                title="Última posición de cada unidad, tal como la informa Hunter"
              >
                <Radio size={13} className={tiempoReal ? 'animate-pulse' : ''} /> Tiempo real (Hunter)
              </button>
              <button
                type="button"
                onClick={() => setTiempoReal(false)}
                className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold transition-colors ${!tiempoReal ? 'bg-forest text-white' : 'text-slate-500 hover:text-forest'}`}
                title="Unidades cuya última posición cae dentro del rango elegido"
              >
                Histórico por rango
              </button>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold ${latido.viejo ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${latido.viejo ? 'bg-amber-500' : 'bg-emerald-500 animate-pulse'}`} aria-hidden="true" />
              {latido.texto}
            </span>
          </div>

          {!tiempoReal ? (
            <ControlesRango
              rango={rango} setRango={setRango}
              dia={dia} setDia={setDia}
              mes={mes} setMes={setMes}
              desdeHora={desdeHora} setDesdeHora={setDesdeHora}
              hastaHora={hastaHora} setHastaHora={setHastaHora}
            />
          ) : null}

          {estado === 'ok' || filasVistas.length > 0 ? (
            <div className="flex flex-wrap items-end gap-3">
              <ControlesFiltroUnidadGrupo
                mostrar={mostrar}
                setMostrar={(modo) => { if (modo === mostrar) return; setMostrar(modo); setOpcionFiltro(''); }}
                opcionFiltro={opcionFiltro}
                setOpcionFiltro={setOpcionFiltro}
                opcionesGrupos={opcionesGrupo}
                opcionesUnidades={opcionesUnidad}
              />
              <label className="min-w-0">
                <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-400 mb-1">Área</span>
                <select
                  value={filtroArea}
                  onChange={(e) => setFiltroArea(e.target.value)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                >
                  <option value="">Todas las áreas</option>
                  {opcionesAreas.map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
              </label>
              <label className="min-w-0">
                <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-400 mb-1">Geocerca</span>
                <select
                  value={filtroGeocerca}
                  onChange={(e) => setFiltroGeocerca(e.target.value)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                >
                  <option value="">Todas las geocercas</option>
                  {opcionesGeocerca.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              </label>
              {opcionFiltro || filtroGeocerca || filtroArea ? (
                <button
                  type="button"
                  onClick={() => { setOpcionFiltro(''); setFiltroGeocerca(''); setFiltroArea(''); }}
                  className="px-2 py-1.5 rounded-lg text-[10px] font-semibold text-slate-400 hover:text-slate-600 hover:bg-slate-50"
                  title="Quitar filtros de unidad/grupo, área y geocerca"
                >
                  Quitar filtros
                </button>
              ) : null}
            <span className="text-xs text-slate-500 ml-auto whitespace-nowrap">
              {filasVistas.length} de {filas.length} unidad{filas.length === 1 ? '' : 'es'}
            </span>
            </div>
          ) : null}

          <p className="text-[11px] text-slate-500">
            Clasificación orientativa de la última posición: detenido = 0 km/h; movimiento lento = más de 0 hasta 5 km/h; movimiento = más de 5 km/h.
            Estar detenido o lento no determina si la máquina está trabajando. «Sin reporte reciente»: posición mayor a 30 min o fecha no válida.
            No equivale al historial de Hunter.
          </p>
          {!tiempoReal ? (
            <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
              Histórico: Hunter solo conserva la <b>última posición</b> de cada unidad (no guarda historial), así que aquí aparecen las unidades cuya
              última posición cae dentro del rango elegido; las demás quedan como «{FUERA}» sin posición, velocidad ni dirección. El estado se calcula
              contra el cierre del rango (o la hora actual si el rango termina en el futuro). Si una unidad reportó dentro del rango y volvió a reportar
              después, aparecerá fuera: contrasta con la tabla diaria antes de concluir nada.
            </p>
          ) : null}
          {!geocercasDisponibles && <p role="status" className="text-[11px] text-amber-700">Para mostrar geocercas, ejecuta scripts/agrotrack-hunter-geocercas.sql en Supabase.</p>}
          {!departamentosDisponibles && <p role="status" className="text-[11px] text-amber-700">Para mostrar departamentos, ejecuta scripts/agrotrack-departamentos-peru.sql en Supabase.</p>}
          {!gruposDisponibles && <p role="status" className="text-[11px] text-amber-700">Para usar grupos Hunter, ejecuta scripts/agrotrack-hunter-grupos.sql en Supabase.</p>}
          {!areasDisponibles && <p role="status" className="text-[11px] text-amber-700">Para mostrar áreas Hunter, ejecuta scripts/agrotrack-hunter-grupos.sql en Supabase.</p>}
        </div>

        <CuerpoEstado
          pendienteDeFecha={!tiempoReal && pendienteDeFecha}
          mensajePendiente={mensajePendiente}
          estado={estado}
          error={error}
          onReintentar={() => setIntento((n) => n + 1)}
          mensajeVacio={`No hay posiciones Hunter en ${rangoTexto}.`}
          childrenCuandoVacio={filasVistas.length > 0}
        >
          {estado === 'ok' || filasVistas.length > 0 ? (
            <>
              <div className="max-h-[65vh] overflow-auto">
                <table className="w-full text-xs text-slate-700">
                  <thead className="sticky top-0 z-10 bg-white shadow-sm">
                    <tr className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400">
                      {COLUMNAS.map((col) => (
                        <th key={col.label} className={`px-3 py-2.5 font-bold ${col.clase}`}>{col.label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filasVistas.length === 0 ? (
                      <tr>
                        <td className="px-3 py-6 text-center text-slate-400" colSpan={COLUMNAS.length}>
                          Ninguna unidad coincide con los filtros{filtroTexto ? ` (${filtroTexto})` : ''}. Quita el filtro para ver las {filas.length} unidades.
                        </td>
                      </tr>
                    ) : null}
                    {filasTabla.map((f) => {
                      const categoria = clasificar(f);
                      const posicion = !f.fueraDeRango;
                      return (
                        <tr key={f.equipo_id} className="border-b border-slate-50 hover:bg-slate-50/60">
                          <td className="px-3 py-2">
                            <span className="font-bold text-slate-800">{f.unidad || f.equipo_id}</span>
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap text-slate-600">{f.area_operativa || 'Sin área asignada'}</td>
                          <td className="px-3 py-2">
                            {posicion ? <span className="font-semibold text-slate-800">{geocercaHunter(f)}</span> : <span className="text-slate-400">—</span>}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap text-slate-600">{posicion ? formatearFechaHora(f.fecha) : '—'}</td>
                          <td className="px-3 py-2"><ChipEstado etiqueta={categoria} /></td>
                          <td className="px-3 py-2 text-slate-500">No disponible</td>
                          <td className="px-3 py-2 text-right whitespace-nowrap">
                            {!posicion || f.velocidad_kmh == null ? '—' : `${numero(f.velocidad_kmh, 1)} km/h`}
                          </td>
                          <td className="px-3 py-2 text-slate-500 max-w-[260px]">
                            <span className="block truncate" title={posicion ? (f.direccion || '') : ''}>{posicion ? (f.direccion || '—') : '—'}</span>
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap text-slate-500">{formatearFechaHora(f.actualizado_en)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 text-slate-700 font-bold">
                      <td className="px-3 py-2.5" colSpan={2}>
                        {tiempoReal ? (
                          <>
                            {reportando} unidad{reportando === 1 ? '' : 'es'} reportando
                            {sinReporteReciente ? ` · ${sinReporteReciente} sin reporte reciente` : ''}
                          </>
                        ) : (
                          <>
                            {enRango} unidad{enRango === 1 ? '' : 'es'} reportaron en el rango
                            {fueraDeRango ? ` · ${fueraDeRango} sin reporte en el rango` : ''}
                          </>
                        )}
                        {filasVistas.length !== filas.length ? ` de ${filas.length}` : ''}
                      </td>
                      <td className="px-3 py-2.5" colSpan={4}>
                        <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-normal text-slate-500">
                          {CATEGORIAS.map((c) => (
                            <span key={c}>{CUENTAS[c]}: <b className="font-bold text-slate-700">{conteos[c] || 0}</b></span>
                          ))}
                          {!tiempoReal ? (
                            <span>{CUENTAS[FUERA]}: <b className="font-bold text-slate-700">{fueraDeRango}</b></span>
                          ) : null}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right" colSpan={3}>
                        <span className="inline-flex items-center gap-1 text-[10px] font-normal text-slate-400">
                          <Gauge size={11} /> Clasificación orientativa de la última posición
                        </span>
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <BotonVerMas expandido={expandido} onAlternar={alternar} total={total} />
            </>
          ) : null}
        </CuerpoEstado>
      </div>
    </div>
  );
}
