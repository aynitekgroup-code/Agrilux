import React, { useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { HunterDetalle } from './HunterReports';
import { useSolicitudReporte, BotonCalcular, AvisoCalcularReporte } from './reportesComunes';

const texto = (v) => v == null || v === '' ? '—' : typeof v === 'object' ? String(v.maxSpeed ?? v.total_hours ?? '—') : String(v);
const fechaPeru = (v) => new Date(v).toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' });
const fechaHoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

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
    <p className="text-sm text-slate-600">Horas originales de Hunter para cada unidad y período completo, separadas de Zonar. No son horas por geocerca: los intervalos solapados no se suman ni se recortan.</p>
    <p className="text-sm text-amber-800" role="note">Para uso en pagos, compara los tiempos y las reglas con el reporte original de Hunter. La sincronización automática de estos resúmenes aún no está configurada.</p>
    <div className="flex flex-wrap gap-3 items-end text-sm"><label>Desde (hora Perú)<input className="block rounded border p-2" type="datetime-local" value={desde} onChange={(e) => { setPagina(0); setDesde(e.target.value); }} /></label><label>Hasta (hora Perú)<input className="block rounded border p-2" type="datetime-local" value={hasta} onChange={(e) => { setPagina(0); setHasta(e.target.value); }} /></label><BotonCalcular onClick={() => (solicitado ? setIntento((n) => n + 1) : solicitar())} cargando={estado === 'cargando'} disabled={!empresaId || !desde || !hasta || desde >= hasta} etiqueta={solicitado ? 'Recalcular' : 'Calcular reporte'} /></div>
    {!solicitado && <AvisoCalcularReporte onCalcular={solicitar} />}
    {estado === 'cargando' && <p role="status">Cargando reporte Hunter…</p>}
    {estado === 'invalido' && <p>Selecciona un rango válido y una empresa.</p>}
    {estado === 'error' && <p role="alert" className="text-red-700">{error}</p>}
    {estado === 'listo' && !filas.length && <><p>No hay resúmenes guardados para este período. Consulta directamente a Hunter por unidad y día:</p><HunterDetalle key={empresaId} empresaId={empresaId} diaInicial={desde.slice(0, 10)} /></>}
    {estado === 'listo' && filas.length > 0 && <><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Unidad', 'Área', 'Período', 'Recorrido', 'Estacionado', 'Ralentí', 'Movimiento', 'Uso de motor', 'Detenido total', 'Tiempo total', 'Vel. máxima'].map (x => <th className="p-2 whitespace-nowrap" key={x}>{x}</th>)}</tr></thead><tbody>{filas.map((f) => <tr className="border-t" key={`${f.equipo_id}-${f.desde}-${f.hasta}`}><td className="p-2">{f.unidad || f.equipo_id}</td><td className="p-2">{areas[String(f.equipo_id)] || 'Sin dato'}</td><td className="p-2">{fechaPeru(f.desde)} – {fechaPeru(f.hasta)}</td><td className="p-2">{texto(f.resumen?.distancia)}</td><td className="p-2">{texto(f.resumen?.estacionado)}</td><td className="p-2">{texto(f.resumen?.ralenti)}</td><td className="p-2">{texto(f.resumen?.movimiento)}</td><td className="p-2">{texto(f.resumen?.motor)}</td><td className="p-2">{texto(f.resumen?.detenido)}</td><td className="p-2">{texto(f.resumen?.total)}</td><td className="p-2">{texto(f.resumen?.velocidad_maxima)}</td></tr>)}</tbody></table></div><p className="text-xs text-slate-600">El tiempo detenido puede incluir estacionado y ralentí; no los sumes entre sí.</p><div className="flex gap-3 text-sm"><button disabled={pagina === 0} onClick={() => setPagina(pagina - 1)} type="button">Anterior</button><span>Página {pagina + 1}</span><button disabled={filas.length < 100} onClick={() => setPagina(pagina + 1)} type="button">Siguiente</button></div></>}
  </section>;
}
