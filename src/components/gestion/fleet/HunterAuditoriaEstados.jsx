import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { calcularAuditoriaHunter } from '../../../lib/hunterAuditoria';
import { CAMPOS_AUDITORIA, estadoVisibleAuditoria, lecturaAuditoriaHunter } from '../../../features/agrotrack-fleet/lib/hunterAuditoriaPuro';
import { formatearHMS } from '../../../lib/agrotrackEventosResumidos';
import { hoyLima } from './reportesComunes';

const hora = (s) => (s == null ? '—' : formatearHMS(s));
const textoDelta = (c) => (c.diferenciaSeg == null
  ? '—'
  : `${c.diferenciaSeg >= 0 ? '+' : '−'}${hora(Math.abs(c.diferenciaSeg))}${c.diferenciaPct == null ? '' : ` (${c.diferenciaPct} %)`}`);
const ayerLima = () => {
  const hoy = hoyLima();
  return new Date(Date.parse(`${hoy}T12:00:00Z`) - 86400000).toISOString().slice(0, 10);
};

/**
 * Auditoría Hunter: resumen oficial del proveedor frente al cálculo propio
 * desde las posiciones guardadas. No consulta el portal ni el histórico de
 * Zonar; solo se ejecuta al pulsar «Calcular reporte».
 */
export default function HunterAuditoriaEstados({ empresaId }) {
  const [dia, setDia] = useState(ayerLima);
  const [equipo, setEquipo] = useState('');
  const [unidades, setUnidades] = useState([]);
  const [filas, setFilas] = useState([]);
  const [estado, setEstado] = useState('inactivo');
  const [error, setError] = useState('');
  const [exportError, setExportError] = useState('');
  const solicitud = useRef(0);

  // El padrón es una tabla pequeña; no se calcula ningún estado aquí.
  useEffect(() => {
    let vivo = true;
    if (!empresaId) { setUnidades([]); return undefined; }
    supabase
      .from('agrotrack_hunter_estado_vivo')
      .select('equipo_id,unidad')
      .eq('empresa_id', empresaId)
      .order('unidad')
      .limit(1000)
      .then(({ data, error: e }) => {
        if (!vivo) return;
        if (e) { setUnidades([]); return; }
        setUnidades((data || []).map((u) => ({
          id: String(u.equipo_id),
          nombre: u.unidad || String(u.equipo_id),
        })));
      });
    return () => { vivo = false; };
  }, [empresaId]);

  const invalidar = () => {
    solicitud.current += 1;
    setFilas([]);
    setEstado('inactivo');
    setError('');
    setExportError('');
  };

  const calcular = async () => {
    if (!empresaId || !dia) return;
    const id = ++solicitud.current;
    setEstado('cargando'); setFilas([]); setError(''); setExportError('');
    try {
      const resultado = await calcularAuditoriaHunter(empresaId, { dia, equipo: equipo || null });
      if (id !== solicitud.current) return;
      setFilas(resultado);
      setEstado('listo');
    } catch (e) {
      if (id !== solicitud.current) return;
      setError(e?.message || 'No se pudo calcular la auditoría.');
      setEstado('error');
    }
  };

  const resumen = useMemo(() => {
    const conOficial = filas.filter((f) => f.tieneResumen && f.valido).length;
    const conCalculo = filas.filter((f) => f.cobertura.tramoCortoSeg > 0).length;
    const comparables = filas.filter((f) => f.valido && f.cobertura.tramoCortoSeg > 0);
    const dentro5 = comparables.filter((f) => f.errorDelDiaPct != null && f.errorDelDiaPct <= 5).length;
    const coberturaBaja = comparables.filter((f) => f.cobertura.coberturaPct < 50).length;
    const mayores50 = filas.filter((f) => CAMPOS_AUDITORIA.some(([k]) => (f.estados[k]?.diferenciaPct ?? 0) > 50)).length;
    const sinResumen = filas.filter((f) => !f.tieneResumen).length;
    const cero = filas.filter((f) => f.tieneResumen && !f.valido).length;
    return { conOficial, conCalculo, comparables: comparables.length, dentro5, coberturaBaja, mayores50, sinResumen, cero };
  }, [filas]);

  const exportar = async () => {
    if (!filas.length) return;
    setExportError('');
    try {
      const { exportarTablaExcel } = await import('../../../lib/exportExcelReportes');
      const objetos = filas.map((f) => {
        const fila = {
          Unidad: f.unidad,
          Área: f.area || '—',
          Puntos: f.cobertura.puntos,
          'Tramos ≤10 min': hora(f.cobertura.tramoCortoSeg),
          'Cobertura %': f.cobertura.coberturaPct,
          'No respaldado': hora(f.cobertura.noRespaldadoSeg),
          'Huecos >10 min': f.cobertura.huecosLargos,
        };
        for (const [clave, etiqueta] of [['stop', 'Stop'], ['idle', 'Idle'], ['drive', 'Drive']]) {
          const c = estadoVisibleAuditoria(f, f.estados[clave]);
          fila[`${etiqueta} Hunter`] = c.oficial == null ? '—' : hora(c.oficial);
          fila[`${etiqueta} Agrilux`] = hora(c.calculado);
          fila[`${etiqueta} Δ`] = c.diferenciaSeg == null ? '—' : `${c.diferenciaSeg >= 0 ? '+' : '−'}${hora(Math.abs(c.diferenciaSeg))}`;
          fila[`${etiqueta} Δ %`] = c.diferenciaPct == null ? '—' : c.diferenciaPct;
        }
        fila['Error del día %'] = f.errorDelDiaPct == null ? '—' : f.errorDelDiaPct;
        fila.Lectura = lecturaAuditoriaHunter(f);
        return fila;
      });
      await exportarTablaExcel('Agrilux_Hunter_auditoria_estados', objetos, {
        // exportarTablaExcel exige el mapeo clave→etiqueta; las claves ya son
        // las etiquetas de la tabla, así que se conservan tal cual.
        columnas: Object.keys(objetos[0]).map((k) => [k, k]),
        modelo: 'Auditoría Hunter · oficial frente a cálculo GPS',
        criterio: [
          { Concepto: 'Fuente oficial', Detalle: 'Resumen original de Hunter 360 (Stop = detenido − ralentí).' },
          { Concepto: 'Fuente calculada', Detalle: 'Posiciones guardadas en Agrilux; ignición/velocidad por tramo.' },
          { Concepto: 'Período', Detalle: `${dia} · hora Perú` },
          { Concepto: 'Advertencia', Detalle: 'No es un cierre oficial ni horas pagables. Los huecos no se reparten.' },
        ],
      });
    } catch (e) {
      setExportError(e?.message || 'No se pudo generar el Excel.');
    }
  };

  return <section className="space-y-3 rounded-xl border border-amber-200 bg-white p-4">
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="text-lg font-bold text-slate-900">Auditoría Hunter · oficial frente a cálculo GPS</h2>
      <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs text-emerald-800">Hunter 360</span>
      <button type="button" onClick={exportar} disabled={!filas.length} className="ml-auto rounded border px-3 py-2 text-sm disabled:opacity-40">Descargar Excel</button>
    </div>
    <p className="text-sm text-slate-700">
      Compara el resumen original de Hunter con el cálculo propio desde las posiciones guardadas.
      El cálculo es experimental: no es un cierre Hunter ni horas pagables, y los huecos de más de 10 minutos
      no se reparten ni se convierten en Stop. No existe mapeo entre el <code>equipo_id</code> de Hunter y la placa de Zonar.
    </p>
    <div className="flex flex-wrap items-end gap-3 text-sm">
      <label>Día cerrado (Perú)<input type="date" max={ayerLima()} value={dia}
        onChange={(e) => { setDia(e.target.value); invalidar(); }} className="mt-1 block rounded-lg border p-2" /></label>
      <label>Unidad<select value={equipo} onChange={(e) => { setEquipo(e.target.value); invalidar(); }}
        className="mt-1 block max-w-[22rem] rounded-lg border p-2">
        <option value="">Toda la flota</option>
        {unidades.map((u) => <option key={u.id} value={u.id}>{u.nombre} · {u.id}</option>)}
      </select></label>
      <button type="button" disabled={!dia || estado === 'cargando'} onClick={calcular}
        className="rounded-lg bg-emerald-800 px-3 py-2 font-semibold text-white disabled:opacity-40">
        {estado === 'cargando' && <Loader2 size={14} className="mr-1 inline animate-spin" />}Calcular reporte
      </button>
      {estado === 'cargando' && <button type="button" onClick={invalidar} className="rounded-lg border p-2">Cancelar</button>}
    </div>
    {estado === 'inactivo' && <p role="note" className="rounded bg-emerald-50 p-2 text-xs text-emerald-900">
      La consulta se ejecuta únicamente al pulsar «Calcular reporte». No se inicia sesión en el portal Hunter.
    </p>}
    {estado === 'cargando' && <p role="status" className="text-xs">Leyendo posiciones y resúmenes guardados del {dia}…</p>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {exportError && <p role="alert" className="text-sm text-red-700">{exportError}</p>}
    {estado === 'listo' && <>
      <p role="status" className="text-xs font-semibold text-slate-700">
        {filas.length} unidad(es) · {resumen.conOficial} con resumen oficial válido · {resumen.sinResumen} sin cierre oficial ·
        {' '}{resumen.cero} con resumen de duración cero o inconsistente · {resumen.conCalculo} con cálculo GPS ·
        {' '}{resumen.mayores50} con diferencia superior al 50 % en al menos un estado.
      </p>
      <p className="text-xs font-semibold text-slate-700">
        Diferencia agregada del día ≤5 %: {resumen.dentro5}/{resumen.comparables} comparables.
        {' '}Cobertura de tramos cortos &lt;50 %: {resumen.coberturaBaja}/{resumen.comparables}.
      </p>
      <p className="text-xs text-amber-800"><AlertTriangle size={13} className="inline" /> La cobertura es tiempo entre puntos separados como máximo 10 minutos, no una prueba de estado continuo.
        La diferencia porcentual de cada estado usa las horas oficiales como denominador; si el oficial es 0 se muestra «—».
        Un resumen con duración total distinta de 24 h o con detenido + movimiento ≠ total no se usa como oficial.</p>
      <div className="max-h-[70vh] overflow-auto rounded-lg border">
        <table className="w-full min-w-[1100px] text-left text-xs">
          <thead className="sticky top-0 bg-emerald-50"><tr>
            {['Unidad', 'Área', 'Puntos', 'Tramos ≤10 min', 'No respaldado', 'Stop Hunter / Agrilux / Δ', 'Idle Hunter / Agrilux / Δ', 'Drive Hunter / Agrilux / Δ', 'Error del día', 'Lectura'].map((h) =>
              <th key={h} className="border-b px-2 py-2">{h}</th>)}
          </tr></thead>
          <tbody>{filas.map((f) => <tr key={f.equipoId} className="border-b">
            <td className="px-2 py-2 font-bold">{f.unidad}<span className="block text-[10px] font-normal text-slate-500">{f.equipoId}</span></td>
            <td className="px-2 py-2">{f.area || '—'}</td>
            <td className="px-2 py-2">{f.cobertura.puntos || '—'}</td>
            <td className="px-2 py-2">{f.cobertura.puntos ? `${hora(f.cobertura.tramoCortoSeg)} (${f.cobertura.coberturaPct} %)` : '—'}</td>
            <td className="px-2 py-2">{f.cobertura.puntos ? `${hora(f.cobertura.noRespaldadoSeg)} · ${f.cobertura.huecosLargos} huecos` : '—'}</td>
            {CAMPOS_AUDITORIA.map(([k]) => {
              const c = estadoVisibleAuditoria(f, f.estados[k]);
              return <td key={k} className={`px-2 py-2 tabular-nums ${c.diferenciaPct > 50 ? 'bg-rose-50 font-semibold text-rose-800' : ''}`}>
                {`${hora(c.oficial)} / ${hora(c.calculado)} / ${textoDelta(c)}`}
              </td>;
            })}
            <td className="px-2 py-2">{f.errorDelDiaPct == null ? '—' : `${f.errorDelDiaPct} % del día`}</td>
            <td className="px-2 py-2 text-amber-800">{lecturaAuditoriaHunter(f)}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </>}
  </section>;
}
