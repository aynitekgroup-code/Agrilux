import React, { useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { hoyLima } from './reportesComunes';
import { estadosResumenHunter, resumenHunterSinDuracion } from '../../../lib/hunterResumenDisponible';
import { formatearHMS } from '../../../lib/agrotrackEventosResumidos';

const texto = (v) => v == null || v === '' ? '—' : typeof v === 'object' ? String(v.total_hours ?? v.maxSpeed ?? '—') : String(v);
const fecha = (v) => new Date(v).toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' });
const diaLima = (v) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(v));
const fechaAnterior = (dia, n) => new Date(Date.parse(`${dia}T12:00:00Z`) - n * 86400000).toISOString().slice(0, 10);

async function leerResumenes(empresaId, desde, hasta) {
  const filas = [];
  for (let offset = 0; ; offset += 200) {
    const { data, error } = await supabase.rpc('agrotrack_hunter_actividad', {
      p_empresa_id: empresaId, p_desde: `${desde}T00:00:00-05:00`,
      p_hasta: `${hasta}T23:59:59-05:00`, p_offset: offset, p_limite: 200,
    });
    if (error) throw error;
    filas.push(...(data || []));
    if (!data || data.length < 200) return filas;
    if (offset >= 9800) throw new Error('Se alcanzó el límite de filas; reduce el rango.');
  }
}

const CONFIG = {
  actividad: { titulo: 'Reporte de actividad', columnas: ['Placa', 'Área', 'Período', 'Recorrido (km)', 'Horas prendido', 'Hora de viaje', 'Ralentí', 'Vel. máx.', 'Alertas'] },
  eventos: { titulo: 'Eventos resumidos (Stop / Idle / Drive)', columnas: ['Unidad', 'Área', 'Período', 'Stop', 'Idle', 'Drive', 'Total'] },
  kilometros: { titulo: 'Kilómetros diarios por unidad', columnas: [] },
};

/** Los valores provienen de resúmenes agrupados Hunter guardados; nunca de Zonar. */
export default function HunterReportesEquivalentes({ empresaId, tipo }) {
  const config = CONFIG[tipo];
  const [hasta, setHasta] = useState(hoyLima);
  const [desde, setDesde] = useState(hoyLima);
  const [resultado, setResultado] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [exportError, setExportError] = useState('');

  async function calcular() {
    if (!empresaId || !hasta || (tipo !== 'kilometros' && (!desde || desde > hasta))) return;
    const inicio = tipo === 'kilometros' ? fechaAnterior(hasta, 6) : desde;
    setCargando(true); setError(''); setResultado(null);
    try {
      const [resumenes, areas, padron] = await Promise.all([
        leerResumenes(empresaId, inicio, hasta),
        supabase.from('agrotrack_hunter_areas').select('equipo_id,area').eq('empresa_id', empresaId).limit(1000),
        tipo === 'kilometros'
          ? supabase.from('agrotrack_hunter_estado_vivo').select('equipo_id,unidad').eq('empresa_id', empresaId).order('equipo_id').limit(1000)
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (areas.error) throw areas.error;
      if (padron.error) throw padron.error;
      if ((padron.data || []).length >= 1000) throw new Error('El padrón Hunter podría estar incompleto; no se generó la matriz.');
      const porArea = new Map((areas.data || []).map((a) => [String(a.equipo_id), a.area]));
      setResultado({ resumenes, porArea, unidades: padron.data || [], desde: inicio, hasta });
    } catch (e) { setError(e.message || 'No se pudo consultar Hunter.'); }
    finally { setCargando(false); }
  }

  const dias = resultado && tipo === 'kilometros' ? Array.from({ length: 7 }, (_, i) => fechaAnterior(resultado.hasta, 6 - i)) : [];
  let columnas = config.columnas;
  let filas = [];
  if (resultado && tipo === 'kilometros') {
    columnas = ['Unidad', 'Área', ...dias];
    const unidades = new Map();
    for (const u of resultado.unidades) {
      const id = String(u.equipo_id);
      unidades.set(id, { nombre: u.unidad || id, dias: {} });
    }
    for (const r of resultado.resumenes) {
      const id = String(r.equipo_id);
      if (!unidades.has(id)) unidades.set(id, { nombre: r.unidad || id, dias: {} });
      const d = diaLima(r.desde);
      const inicioDia = Date.parse(`${d}T00:00:00-05:00`);
      const finDia = Date.parse(`${d}T23:59:59-05:00`);
      if (Date.parse(r.desde) !== inicioDia || Date.parse(r.hasta) !== finDia) continue;
      // No sumar ni elegir arbitrariamente resúmenes superpuestos.
      const u = unidades.get(id);
      u.dias[d] = d in u.dias ? 'Duplicado: revisar' : resumenHunterSinDuracion(r.resumen) ? 'Sin duración informada' : texto(r.resumen?.distancia);
    }
    filas = [...unidades.entries()].sort((a, b) => a[1].nombre.localeCompare(b[1].nombre, 'es', { numeric: true })).map(([id, u]) => [u.nombre, resultado.porArea.get(id) || '—', ...dias.map((d) => u.dias[d] || '—')]);
  } else if (resultado) {
    filas = resultado.resumenes.map((r) => {
      const base = [r.unidad || r.equipo_id, resultado.porArea.get(String(r.equipo_id)) || '—', `${fecha(r.desde)} – ${fecha(r.hasta)}`];
      if (resumenHunterSinDuracion(r.resumen)) return [...base, ...Array(config.columnas.length - base.length).fill('—')];
      if (tipo === 'eventos') {
        // Hunter informa detenido, ralentí y movimiento. La equivalencia
        // Stop = detenido − ralentí, Idle = ralentí, Drive = movimiento se
        // verificó contra el total del propio resumen; si no cuadra, «—».
        const estados = estadosResumenHunter(r.resumen);
        if (!estados) return [...base, '—', '—', '—', '—'];
        return [...base,
          formatearHMS(estados.stop),
          formatearHMS(estados.idle),
          formatearHMS(estados.drive),
          formatearHMS(estados.total)];
      }
      return [...base, texto(r.resumen?.distancia), r.resumen?.motor?.total_hours != null ? `${texto(r.resumen.motor)} h` : '—', texto(r.resumen?.movimiento), texto(r.resumen?.ralenti), texto(r.resumen?.velocidad_maxima), texto(r.resumen?.alertas)];
    });
  }
  const visibles = filas.filter((f) => f.some((v) => String(v).toLocaleLowerCase('es').includes(busqueda.toLocaleLowerCase('es').trim())));
  async function exportar() {
    setExportError('');
    try {
      const { exportarTablaExcel } = await import('../../../lib/exportExcelReportes');
      const objetos = visibles.map((f) => Object.fromEntries(columnas.map((c, i) => [c, f[i]])));
      await exportarTablaExcel(`Agrilux_Hunter_${tipo}`, objetos, {
        columnas: columnas.map((c) => [c, c]), modelo: `${config.titulo} · Hunter 360`,
        criterio: [{ Concepto: 'Fuente', Detalle: 'Resúmenes agrupados Hunter guardados; cobertura potencialmente incompleta.' }, { Concepto: 'Período', Detalle: `${resultado.desde} a ${resultado.hasta} · hora Perú` }],
      });
    } catch (e) { setExportError(e.message || 'No se pudo generar el Excel.'); }
  }
  return <section className="space-y-4 rounded-xl border bg-white p-4">
    <div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-bold">{config.titulo}</h2><span className="rounded-full bg-emerald-50 px-2 py-1 text-xs text-emerald-800">Hunter 360</span><button type="button" onClick={exportar} disabled={!visibles.length} className="ml-auto rounded border px-3 py-2 text-sm disabled:opacity-40">Descargar Excel</button></div>
    <p className="text-sm text-slate-600">Datos de resúmenes originales de Hunter guardados en Agrilux; no se consulta Zonar. Se muestran únicamente períodos completos guardados.</p>
    <p role="note" className="rounded bg-amber-50 p-2 text-xs text-amber-900">La cobertura de resúmenes puede ser incompleta: una fila ausente no significa cero ni que la máquina no trabajó. Para pagos se requieren partes de campo validados.</p>
    <p className="text-xs text-slate-600">Un resumen Hunter con duración total cero no acredita datos del período; se muestra sin métricas en vez de interpretarlo como inactividad.</p>
    {tipo === 'eventos' && <p className="text-xs text-amber-800">Equivalencia Hunter: Stop = detenido − ralentí; Idle = ralentí; Drive = movimiento. Son campos del resumen original de Hunter, no una estimación por posiciones; si la suma no cuadra con el total, se muestra «—».</p>}
    <div className="flex flex-wrap items-end gap-3 text-sm">
      {tipo !== 'kilometros' && <label>Desde (Perú)<input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className="block rounded border p-2" /></label>}
      <label>{tipo === 'kilometros' ? 'Último día de la semana' : 'Hasta (Perú)'}<input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className="block rounded border p-2" /></label>
      <button type="button" onClick={calcular} disabled={cargando || !empresaId || !hasta || (tipo !== 'kilometros' && (!desde || desde > hasta))} className="rounded bg-forest px-3 py-2 font-semibold text-white disabled:opacity-40">{cargando ? 'Consultando…' : 'Calcular reporte'}</button>
      <label>Buscar unidad o área<input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} className="block rounded border p-2" /></label>
    </div>
    {!resultado && !cargando && !error && <p className="text-sm text-slate-500">Este reporte solo se consulta al solicitarlo.</p>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {exportError && <p role="alert" className="text-sm text-red-700">{exportError}</p>}
    {resultado && <><p className="text-xs text-slate-600">{resultado.desde} a {resultado.hasta} · {visibles.length} filas · «—» = sin dato disponible.</p>
      {!visibles.length ? <p className="text-sm text-slate-600">No hay resúmenes guardados que coincidan con este período y filtro.</p> : <div className="max-h-[65vh] overflow-auto"><table className="w-full text-xs text-slate-700"><thead className="sticky top-0 bg-white"><tr>{columnas.map((c) => <th key={c} className="whitespace-nowrap border-b px-3 py-2 text-left">{c}</th>)}</tr></thead><tbody>{visibles.map((fila, i) => <tr key={i} className="border-b">{fila.map((v, j) => <td key={j} className="whitespace-nowrap px-3 py-2">{v}</td>)}</tr>)}</tbody></table></div>}</>}
  </section>;
}
