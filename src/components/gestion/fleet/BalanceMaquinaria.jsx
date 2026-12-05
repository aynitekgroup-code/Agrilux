import React, { useMemo, useRef, useState } from 'react';
import { Scale, Loader2, FileSpreadsheet, AlertTriangle, Clock } from 'lucide-react';
import { hoyLima } from './reportesComunes';
import { leerBalanceMaquinaria, UMBRAL_SIN_SENAL_DEFECTO } from '../../../lib/balanceMaquinaria';
import { formatearDuracion } from '../../../lib/duracionReporte';

const fmt = (seg) => formatearDuracion(seg);

/**
 * Balance diagnóstico de maquinaria (Zonar y Hunter 360):
 * 24 h = ENCENDIDO + APAGADO + SIN SEÑAL, por unidad y día.
 * La suma está garantizada por la RPC (sin señal = tiempo transcurrido - clasificado).
 */
export default function BalanceMaquinaria({ empresaId }) {
  const [fuente, setFuente] = useState('zonar');
  const [dia, setDia] = useState(hoyLima);
  const [umbral, setUmbral] = useState(UMBRAL_SIN_SENAL_DEFECTO);
  const [estado, setEstado] = useState('inactivo');
  const [filas, setFilas] = useState([]);
  const [error, setError] = useState('');
  const [avisoSincronizacion, setAvisoSincronizacion] = useState('');
  const [exportError, setExportError] = useState('');
  const [abierto, setAbierto] = useState('');
  const [balance, setBalance] = useState(null);
  const consultaActual = useRef(0);
  const invalidar = () => {
    consultaActual.current += 1;
    setFilas([]);
    setEstado('inactivo');
    setAvisoSincronizacion('');
    setError('');
  };

  const ejecutar = async () => {
    if (!empresaId || !dia) return;
    const consulta = ++consultaActual.current;
    setEstado('cargando'); setError(''); setAvisoSincronizacion(''); setFilas([]);
    try {
      // Hunter: primero se completa el día con el recorrido real (30 s por
      // punto, incluidos los bufferizados); el histórico de 2 min es solo respaldo.
      if (fuente === 'hunter') {
        const { supabase } = await import('../../../lib/supabase');
        // Por lotes de 25 unidades: cada punto del día pesa y el runtime tiene
        // poca memoria. Se completa el día antes de calcular el balance.
        let completos = 0;
        let fallos = 0;
        let alcanzadoLimite = true;
        for (let offset = 0; offset < 300; offset += 25) {
          // eslint-disable-next-line no-await-in-loop
          const { data, error: fallo } = await supabase.functions.invoke('hunter-sincra-dia', { body: { dia, offset, limite: 25 } });
          if (fallo || !data?.ok) throw new Error('No se pudo completar la sincronización Hunter. El balance no acredita cobertura completa.');
          completos += Number(data.unidades || 0);
          fallos += Number(data.fallos || 0);
          if (!data.unidades || data.unidades < 25) {
            alcanzadoLimite = false;
            break;
          }
        }
        if (consulta !== consultaActual.current) return;
        const avisos = [];
        if (fallos) avisos.push(`${fallos} equipos Hunter fallaron durante la sincronización.`);
        if (!completos) avisos.push('Hunter no devolvió equipos sincronizados.');
        if (alcanzadoLimite) avisos.push('Se alcanzó el límite de 300 equipos; pueden existir más.');
        if (avisos.length) setAvisoSincronizacion(`${avisos.join(' ')} El balance puede estar incompleto.`);
      }
      const resultado = await leerBalanceMaquinaria(empresaId, {
        fuente, dia, umbral: Number(umbral) || UMBRAL_SIN_SENAL_DEFECTO,
      });
      if (consulta !== consultaActual.current) return;
      setFilas(resultado);
      setEstado(resultado.length ? 'ok' : 'vacio');
    } catch (e) {
      if (consulta !== consultaActual.current) return;
      setError(e?.message || 'No se pudo calcular el balance.');
      setEstado('error');
    }
  };

  const totales = useMemo(() => filas.reduce((acc, f) => ({
    encendido: acc.encendido + f.encendido_seg,
    apagado: acc.apagado + f.apagado_seg,
    sinSenal: acc.sinSenal + f.sin_senal_seg,
    unidades: acc.unidades + 1,
    noCuadra: acc.noCuadra + (f.cuadra ? 0 : 1),
  }), { encendido: 0, apagado: 0, sinSenal: 0, unidades: 0, noCuadra: 0 }), [filas]);

  const descargarExcel = async () => {
    setExportError('');
    try {
      const { exportarTablaExcel } = await import('../../../lib/exportExcelReportes');
      const planas = filas.map((f) => ({
        Unidad: f.unidad, Identificador: f.placa,
        Encendido: fmt(f.encendido_seg), Apagado: fmt(f.apagado_seg), 'Sin señal': fmt(f.sin_senal_seg),
        Total: fmt(f.total_seg), 'Cobertura (%)': f.cobertura_pct,
        'Cobertura sin hipótesis (%)': f.cobertura_observada_pct ?? '',
        'Resumen oficial': f.resumen_oficial ? 'Día completo · no prueba cobertura GPS' : 'Sin dato oficial',
        'Encendido oficial': f.resumen_oficial ? fmt(f.resumen_oficial.encendido_seg) : '',
        'Apagado oficial': f.resumen_oficial ? fmt(f.resumen_oficial.apagado_seg) : '',
        'Apagado hipotético incluido': fmt(f.apagado_hipotesis_seg || 0),
         'Huecos sin señal': f.huecos.length,
         'Horas pagables': 'Pendiente de parte de campo validado',
        Cuadra: f.cuadra ? 'Sí' : 'No',
      }));
      exportarTablaExcel(`Agrilux_Balance_Maquinaria_${fuente}`, planas, {
        columnas: [['Unidad', 'Unidad'], ['Identificador', 'Identificador'], ['Encendido', 'Encendido'],
          ['Apagado', 'Apagado'], ['Sin señal', 'Sin señal'], ['Total', 'Total'], ['Cobertura (%)', 'Cobertura (%)'],
          ['Cobertura sin hipótesis (%)', 'Cobertura sin hipótesis (%)'],
          ['Resumen oficial', 'Resumen oficial'], ['Encendido oficial', 'Encendido oficial'],
          ['Apagado oficial', 'Apagado oficial'], ['Apagado hipotético incluido', 'Apagado hipotético incluido'],
           ['Huecos sin señal', 'Huecos sin señal'], ['Cuadra', 'Cuadra'],
           ['Horas pagables', 'Horas pagables']],
        modelo: 'Balance de maquinaria 24 h (encendido + apagado + sin señal)',
        criterio: [
          { Concepto: 'Fuente', Detalle: fuente === 'hunter' ? 'Hunter 360' : 'Zonar' },
          { Concepto: 'Día', Detalle: dia },
          { Concepto: 'Umbral sin señal', Detalle: `${umbral} s` },
          { Concepto: 'Regla', Detalle: 'Encendido + Apagado + Sin señal = tiempo transcurrido del día (24 h en un día pasado).' },
           { Concepto: 'Coberturas', Detalle: 'La cobertura del balance incluye hipótesis de apagado; la columna sin hipótesis las excluye. El resumen oficial son estados agregados por día, no ubicaciones ni tiempos por geocerca.' },
           { Concepto: 'Pago', Detalle: 'Las horas pagables provienen exclusivamente de un parte de campo aprobado por un administrador distinto del presentador. Este archivo no es una liquidación.' },
        ],
      });
    } catch (e) {
      setExportError(e?.message || 'No se pudo generar el Excel.');
    }
  };

  const noCuadra = filas.filter((f) => !f.cuadra);

  return <section className="space-y-4 rounded-xl border border-emerald-200 bg-white p-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Balance de maquinaria · 24 horas</h2>
         <p className="mt-1 text-sm text-slate-600">Balance diagnóstico: encendido + apagado + sin señal = tiempo transcurrido del día. Que cuadre 24 h no demuestra 24 h trabajadas. Horas pagables: pendientes de un parte de campo validado por otro responsable.</p>
         {fuente === 'zonar' && <p className="mt-1 text-xs text-slate-600">Contrasta el parte con el resumen oficial Zonar del día cerrado, no con el «Encendido» derivado de este balance. El cierre diario no demuestra por sí solo actividad en un campo ni continuidad GPS. La cobertura del balance incluye hipótesis; se muestra también sin hipótesis.</p>}
        {fuente === 'hunter' && <p className="mt-1 text-xs text-amber-700">Hunter 360 aún no está homologado contra su reporte oficial: este balance no certifica horas pagables.</p>}
      </div>
      <button type="button" onClick={descargarExcel} disabled={!filas.length} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 px-3 py-2 text-sm font-semibold text-forest disabled:opacity-40">
        <FileSpreadsheet size={15} /> Descargar Excel
      </button>
    </div>

    <div className="flex flex-wrap items-end gap-3 text-sm">
      <label className="font-semibold text-slate-700">Fuente
         <select value={fuente} onChange={(e) => { setFuente(e.target.value); invalidar(); }} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 font-normal">
          <option value="zonar">Zonar</option>
          <option value="hunter">Hunter 360</option>
        </select>
      </label>
       <label className="font-semibold text-slate-700">Día<input type="date" max={hoyLima()} value={dia} onChange={(e) => { setDia(e.target.value); invalidar(); }} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>
       <label className="font-semibold text-slate-700">Umbral sin señal (s)<input type="number" min={60} max={3600} value={umbral} onChange={(e) => { setUmbral(e.target.value); invalidar(); }} className="mt-1 block w-32 rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>
      <button type="button" onClick={ejecutar} disabled={estado === 'cargando' || !dia} className="rounded-lg bg-emerald-800 px-3 py-2 font-semibold text-white disabled:opacity-40">
        {estado === 'cargando' ? <Loader2 size={15} className="inline animate-spin" /> : <Scale size={15} className="inline" />} Calcular balance
      </button>
    </div>

    {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
    {avisoSincronizacion ? <p role="alert" className="text-sm text-amber-800">{avisoSincronizacion}</p> : null}
    {exportError ? <p role="alert" className="text-sm text-red-700">{exportError}</p> : null}
    {noCuadra.length ? <p role="status" className="text-xs text-amber-800"><AlertTriangle size={12} className="inline" /> {noCuadra.length} unidades no cuadran exactamente 24 h; revisa el umbral.</p> : null}

    {estado === 'ok' && filas.length ? <>
      <p className="text-xs text-slate-600">{totales.unidades} unidades · <b className="text-emerald-700">Encendido {fmt(totales.encendido)}</b> · <b className="text-rose-700">Apagado {fmt(totales.apagado)}</b> · <b className="text-amber-700">Sin señal {fmt(totales.sinSenal)}</b>{totales.noCuadra ? ` · ${totales.noCuadra} no cuadran` : ' · todas cuadran 24 h'}</p>
      <div className="overflow-auto rounded-lg border border-slate-200">
        <table className="w-full min-w-[820px] text-left text-xs">
          <thead className="sticky top-0 bg-emerald-50 text-[11px] uppercase tracking-wide text-emerald-900">
            <tr>{['Unidad', 'Encendido', 'Apagado', 'Sin clasificar por GPS', 'Total', 'Cobertura del balance', 'Huecos', ...(fuente === 'zonar' ? ['Resumen oficial Zonar'] : [])].map((h) => <th key={h} className="border-b px-3 py-2">{h}</th>)}</tr>
          </thead>
          <tbody>{filas.map((f) => <React.Fragment key={f.placa}>
            <tr className="border-b border-slate-100 hover:bg-emerald-50/50">
              <td className="px-3 py-2 font-semibold text-slate-900">{f.unidad || f.placa}</td>
              <td className="px-3 py-2 tabular-nums text-emerald-700">{fmt(f.encendido_seg)}</td>
              <td className="px-3 py-2 tabular-nums text-rose-700">{fmt(f.apagado_seg)}{f.apagado_hipotesis_seg > 0 ? <span className="block text-[10px] text-blue-700">Incluye {fmt(f.apagado_hipotesis_seg)} hipotético</span> : null}</td>
              <td className="px-3 py-2 tabular-nums text-amber-700">{fmt(f.sin_senal_seg)}</td>
              <td className="px-3 py-2 tabular-nums font-semibold">{fmt(f.total_seg)}</td>
              <td className="px-3 py-2 tabular-nums">{f.cobertura_pct} %{fuente === 'zonar' && <span className="block text-[10px] text-slate-500">Sin hipótesis: {f.cobertura_observada_pct ?? '—'} %</span>}</td>
              <td className="px-3 py-2">
                <span className="inline-flex items-center gap-1 text-slate-500"><Clock size={11} /> {f.huecos.length}</span>
                {f.huecos.length ? <button type="button" onClick={() => setAbierto(abierto === f.placa ? '' : f.placa)} className="ml-2 underline">Ver</button> : null}
              </td>
              {fuente === 'zonar' && <td className="px-3 py-2 whitespace-nowrap">
                {f.resumen_oficial ? <><span className="font-semibold text-emerald-700">Día completo disponible</span><span className="block">Encendido {fmt(f.resumen_oficial.encendido_seg)}</span><span className="block">Apagado {fmt(f.resumen_oficial.apagado_seg)}</span><span className="block text-[10px] text-slate-500">No prueba continuidad GPS</span></> : <span className="text-amber-700">{f.aviso_oficial || 'Sin dato oficial'}</span>}
              </td>}
            </tr>
            {abierto === f.placa ? <tr><td colSpan={fuente === 'zonar' ? 8 : 7} className="bg-slate-50 px-3 py-2">
              <table className="w-full text-left text-[11px]">
                <thead><tr>{['Desde', 'Hasta', 'Duración'].map((h) => <th key={h} className="px-2 py-1">{h}</th>)}</tr></thead>
                <tbody>{f.huecos.map((h, i) => <tr key={`${h.desde}-${i}`} className="border-t">
                  <td className="px-2 py-1">{new Date(h.desde).toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'medium' })}</td>
                  <td className="px-2 py-1">{new Date(h.hasta).toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'medium' })}</td>
                  <td className="px-2 py-1">{fmt(h.segundos)}</td>
                </tr>)}</tbody>
              </table>
            </td></tr> : null}
          </React.Fragment>)}</tbody>
        </table>
      </div>
    </> : null}

    {estado === 'vacio' ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Sin unidades para esta fuente y día.</p> : null}
    {estado === 'inactivo' ? <p className="text-xs text-slate-500">Elige fuente y día, ajusta el umbral y pulsa «Calcular balance».</p> : null}
  </section>;
}
