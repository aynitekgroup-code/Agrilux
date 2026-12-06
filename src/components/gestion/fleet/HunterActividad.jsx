import React, { useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { HunterDetalle } from './HunterReports';
import { useSolicitudReporte, BotonCalcular, AvisoCalcularReporte } from './reportesComunes';

/**
 * Reporte de actividad · Hunter 360 con las MISMAS columnas del reporte de
 * actividad de Zonar: Unidad, Día, Detenido, Ralentí, Ralentí lento, Tiempo de
 * motor encendido, Tiempo con velocidad, Distancia recorrida, Distancia parado,
 * Última posición, Última dirección, Último evento y Estado.
 *
 * Horas y distancias son el resumen agrupado ORIGINAL de Hunter: no se
 * recalculan ni se suman intervalos solapados. Hunter no informa «Ralentí
 * lento», «Distancia parado» ni «Último evento»: esas columnas se muestran
 * vacías en lugar de inventar un valor. «Última posición» y «Última dirección»
 * salen de la última posición guardada de ese día (agrotrack_hunter_posiciones)
 * y «Estado» clasifica esa posición, no el trabajo efectivo.
 *
 * Solo consulta al solicitarlo (useSolicitudReporte), como en Zonar.
 */
const COLUMNAS = [
  { id: 'unidad', label: 'Unidad', numerica: false },
  { id: 'dia', label: 'Día', numerica: false },
  { id: 'detenido', label: 'Detenido', numerica: true },
  { id: 'ralenti', label: 'Ralentí', numerica: true },
  { id: 'ralenti-lento', label: 'Ralentí lento', numerica: true },
  { id: 'motor', label: 'Tiempo de motor encendido', numerica: true },
  { id: 'movimiento', label: 'Tiempo con velocidad', numerica: true },
  { id: 'distancia', label: 'Distancia recorrida', numerica: true },
  { id: 'distancia-parado', label: 'Distancia parado', numerica: true },
  { id: 'ultima-posicion', label: 'Última posición', numerica: false },
  { id: 'ultima-direccion', label: 'Última dirección', numerica: false },
  { id: 'ultimo-evento', label: 'Último evento', numerica: false },
  { id: 'estado', label: 'Estado', numerica: false },
];

/** «—» para hueco real; objeto Hunter con horas decimales → «10,27 h». */
const texto = (v) => {
  if (v == null || v === '') return '—';
  if (typeof v === 'object') {
    if (v.total_hours != null && v.total_hours !== '') return `${String(v.total_hours).replace('.', ',')} h`;
    if (v.maxSpeed != null && v.maxSpeed !== '') return String(v.maxSpeed);
    return '—';
  }
  return String(v);
};

/** «100.52 km» (Hunter) → «100,52 km» (es-PE), igual que el reporte de Zonar. */
const distancia = (v) => {
  const t = texto(v);
  return t === '—' ? t : t.replace(/^(\d+)\.(\d+)/, '$1,$2');
};

const diaPeru = (v) => new Date(v).toLocaleDateString('es-PE', {
  timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric',
});

/** Igual formato que la columna «Última posición» de Zonar: dd/mm/aaaa hh:mm:ss. */
const horaPeru = (v) => new Date(v).toLocaleString('es-PE', {
  timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

/** Situación en la ÚLTIMA posición de ese día (no el trabajo efectivo). */
function estadoDelDia(f) {
  if (!f.ultima_posicion) return 'Sin posición';
  if (f.ignicion_ultima === false) return 'Apagado';
  if (f.ignicion_ultima !== true) return 'Desconocido';
  // Ojo: Number(null) es 0 y fingiría «detenido» con velocidad perdida.
  if (f.velocidad_ultima == null || String(f.velocidad_ultima).trim() === '') return 'Desconocido';
  const velocidad = Number(f.velocidad_ultima);
  if (!Number.isFinite(velocidad) || velocidad < 0) return 'Desconocido';
  if (velocidad === 0) return 'Encendido / detenido';
  if (velocidad <= 5) return 'Encendido / movimiento lento';
  return 'En movimiento';
}

const TONOS = {
  'En movimiento': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Encendido / movimiento lento': 'bg-amber-50 text-amber-700 border-amber-200',
  'Encendido / detenido': 'bg-orange-50 text-orange-700 border-orange-200',
  'Apagado': 'bg-slate-100 text-slate-600 border-slate-300',
  'Desconocido': 'bg-slate-50 text-slate-500 border-slate-200',
  'Sin posición': 'bg-slate-50 text-slate-500 border-slate-200',
};

function ChipEstado({ etiqueta }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${TONOS[etiqueta] || TONOS.Desconocido}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" aria-hidden="true" />
      {etiqueta}
    </span>
  );
}

/** Celda con «—» en gris para las columnas que Hunter no informa. */
function CeldaNoInformada({ motivo }) {
  return <td className="p-2 text-right text-slate-400" title={motivo}>—</td>;
}

export default function HunterActividad({ empresaId }) {
  const [desde, setDesde] = useState(() => `${fechaHoy()}T00:00`);
  const [hasta, setHasta] = useState(() => `${fechaHoy()}T23:59`);
  const [pagina, setPagina] = useState(0);
  const [intento, setIntento] = useState(0);
  const [estado, setEstado] = useState('inactivo');
  const [error, setError] = useState('');
  const [filas, setFilas] = useState([]);
  const [areas, setAreas] = useState({});
  const { solicitado, solicitar } = useSolicitudReporte('hunter-actividad');
  useEffect(() => {
    let activo = true;
    if (!solicitado) return undefined;
    if (!empresaId || !desde || !hasta || desde >= hasta) { setFilas([]); setEstado('invalido'); return undefined; }
    setEstado('cargando'); setError(''); setFilas([]);
    Promise.all([
      supabase.rpc('agrotrack_hunter_actividad', { p_empresa_id: empresaId, p_desde: `${desde}:00-05:00`, p_hasta: `${hasta}:59-05:00`, p_offset: pagina * 100, p_limite: 100 }),
      supabase.from('agrotrack_hunter_areas').select('equipo_id,area').eq('empresa_id', empresaId).limit(1000),
    ]).then(([{ data, error: e }, consultaAreas]) => {
        if (!activo) return;
        if (e) { setError(e.code === 'PGRST202' || /schema cache|could not find/i.test(e.message || '') ? 'Falta la consulta de Hunter. Ejecuta scripts/agrotrack-hunter-reportes.sql en Supabase.' : e.message); setEstado('error'); return; }
        if (consultaAreas.error) { setError('No se pudieron cargar las áreas de Hunter.'); setEstado('error'); return; }
        setAreas(Object.fromEntries((consultaAreas.data || []).map((a) => [String(a.equipo_id), a.area])));
        if (data && data.length) { setFilas(data); setEstado('listo'); return; }
        setFilas([]);
        setEstado('listo');
      }).catch((e) => { if (activo) { setError(e.message || 'No se pudo consultar Hunter.'); setEstado('error'); } });
    return () => { activo = false; };
  }, [empresaId, desde, hasta, pagina, intento, solicitado]);

  return <section className="rounded-xl border bg-white p-4 space-y-4">
    <h2 className="font-semibold text-lg">Reporte de actividad · Hunter 360</h2>
    <p className="text-sm text-slate-600">Mismas columnas que el reporte de actividad de Zonar. Las horas y distancias son el resumen original de Hunter para cada unidad y día, separadas de Zonar: los intervalos solapados no se suman ni se recortan.</p>
    <p className="text-sm text-amber-800" role="note">Para uso en pagos, compara los tiempos y las reglas con el reporte original de Hunter. La sincronización automática de estos resúmenes aún no está configurada.</p>
    <div className="flex flex-wrap gap-3 items-end text-sm"><label>Desde (hora Perú)<input className="block rounded border p-2" type="datetime-local" value={desde} onChange={(e) => { setPagina(0); setDesde(e.target.value); }} /></label><label>Hasta (hora Perú)<input className="block rounded border p-2" type="datetime-local" value={hasta} onChange={(e) => { setPagina(0); setHasta(e.target.value); }} /></label><BotonCalcular onClick={() => (solicitado ? setIntento((n) => n + 1) : solicitar())} cargando={estado === 'cargando'} disabled={!empresaId || !desde || !hasta || desde >= hasta} etiqueta={solicitado ? 'Recalcular' : 'Calcular reporte'} /></div>
    {!solicitado && <AvisoCalcularReporte onCalcular={solicitar} />}
    {estado === 'cargando' && <p role="status">Cargando reporte Hunter…</p>}
    {estado === 'invalido' && <p>Selecciona un rango válido y una empresa.</p>}
    {estado === 'error' && <p role="alert" className="text-red-700">{error}</p>}
    {estado === 'listo' && !filas.length && <><p>No hay resúmenes guardados para este período. Consulta directamente a Hunter por unidad y día:</p><HunterDetalle key={empresaId} empresaId={empresaId} diaInicial={desde.slice(0, 10)} /></>}
    {estado === 'listo' && filas.length > 0 && <><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{COLUMNAS.map((c) => <th className={`p-2 whitespace-nowrap ${c.numerica ? 'text-right' : ''}`} key={c.id}>{c.label}</th>)}</tr></thead><tbody>{filas.map((f) => <tr className="border-t" key={`${f.equipo_id}-${f.desde}-${f.hasta}`}>
      <td className="p-2 whitespace-nowrap font-semibold text-slate-900">{f.unidad || f.equipo_id}<small className="block font-normal text-slate-500">Área: {areas[String(f.equipo_id)] || 'Sin dato'}</small></td>
      <td className="p-2 whitespace-nowrap text-slate-600">{diaPeru(f.desde)}</td>
      <td className="p-2 text-right tabular-nums">{texto(f.resumen?.detenido)}</td>
      <td className="p-2 text-right tabular-nums">{texto(f.resumen?.ralenti)}</td>
      <CeldaNoInformada motivo="Hunter no informa ralentí lento en su resumen diario." />
      <td className="p-2 text-right tabular-nums">{texto(f.resumen?.motor)}</td>
      <td className="p-2 text-right tabular-nums">{texto(f.resumen?.movimiento)}</td>
      <td className="p-2 text-right tabular-nums">{distancia(f.resumen?.distancia)}</td>
      <CeldaNoInformada motivo="Hunter no informa la distancia recorrida estando detenido." />
      <td className="p-2 whitespace-nowrap text-slate-600">{f.ultima_posicion ? horaPeru(f.ultima_posicion) : '—'}</td>
      <td className="p-2 max-w-[240px] truncate text-slate-600" title={f.ultima_direccion || ''}>{f.ultima_direccion || '—'}</td>
      <td className="p-2 text-slate-500" title="Hunter no informa el último evento en el resumen diario.">No disponible</td>
      <td className="p-2"><ChipEstado etiqueta={estadoDelDia(f)} /></td>
    </tr>)}</tbody></table></div>
    <p className="text-xs text-slate-600">«—» = Hunter no informa ese dato (Ralentí lento, Distancia parado y Último evento no vienen en su resumen). El motor se informa en horas decimales (ej. 10,27 h); el resto de duraciones llega en hh:mm:ss. «Estado» describe la última posición guardada de ese día: detenido = 0 km/h, movimiento lento = más de 0 hasta 5 km/h, movimiento = más de 5 km/h; no determina si la máquina trabajó. El tiempo detenido puede incluir estacionado y ralentí; no los sumes entre sí. Detalle de estacionado, tiempo total y velocidad máxima en «Detalle por unidad».</p>
    <div className="flex gap-3 text-sm"><button disabled={pagina === 0} onClick={() => setPagina(pagina - 1)} type="button">Anterior</button><span>Página {pagina + 1}</span><button disabled={filas.length < 100} onClick={() => setPagina(pagina + 1)} type="button">Siguiente</button></div></>}
  </section>;
}

function fechaHoy() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
