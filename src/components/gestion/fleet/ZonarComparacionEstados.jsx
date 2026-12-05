import React, { useMemo, useRef, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { leerEventosOficiales } from '../../../lib/zonarEventosOficiales';
import { leerPosicionesReporte } from '../../../lib/posicionesReporte';
import { compararEstadosZonar } from '../../../lib/zonarComparacionEstados';
import { formatearHMS } from '../../../lib/agrotrackEventosResumidos';
import { hoyLima } from './reportesComunes';

const CAMPOS = [['stop', 'Stop'], ['idle', 'Idle'], ['drive', 'Drive']];
const hora = (s) => s == null ? '—' : formatearHMS(s);

export default function ZonarComparacionEstados({ empresaId, vehicles = [] }) {
  const [dia, setDia] = useState(hoyLima);
  const [placa, setPlaca] = useState('');
  const [filas, setFilas] = useState([]);
  const [estado, setEstado] = useState('inactivo');
  const [error, setError] = useState('');
  const [progreso, setProgreso] = useState('');
  const solicitud = useRef(0);
  const placas = useMemo(() => [...new Set(vehicles.map((v) => String(v.placa || '').trim())
    .filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true })), [vehicles]);

  const invalidar = () => {
    solicitud.current += 1;
    setFilas([]);
    setEstado('inactivo');
    setError('');
    setProgreso('');
  };

  const calcular = async () => {
    if (!empresaId || !dia) return;
    const id = ++solicitud.current;
    setEstado('cargando'); setFilas([]); setError(''); setProgreso('');
    try {
      const inicio = `${dia}T00:00:00-05:00`;
      const fin = `${dia}T23:59:59-05:00`;
      const oficiales = await leerEventosOficiales(empresaId, inicio, fin, placa || null);
      if (id !== solicitud.current) return;
      const porPlaca = new Map(oficiales.map((f) => [String(f.placa).toUpperCase(), f]));
      const lista = placa ? [placa] : [...new Set([...placas, ...oficiales.map((f) => f.placa)])];
      if (lista.length > 100) throw new Error('Hay más de 100 unidades. Selecciona una placa para evitar una lectura incompleta.');
      if (!lista.length) throw new Error('No hay unidades ni cierres oficiales para este día.');
      const resultados = new Array(lista.length);
      let siguiente = 0;
      let procesadas = 0;
      async function trabajador() {
        while (siguiente < lista.length && id === solicitud.current) {
          const n = siguiente++;
          const equipo = lista[n];
          try {
            const puntos = await leerPosicionesReporte(supabase, {
              empresaId, placa: equipo, desde: inicio, hasta: fin,
              cancelado: () => id !== solicitud.current,
            });
            if (id !== solicitud.current) return;
            resultados[n] = { placa: equipo, ...compararEstadosZonar(puntos, dia, porPlaca.get(equipo.toUpperCase())) };
          } catch (e) {
            resultados[n] = { placa: equipo, error: e?.message || 'No se pudieron leer los puntos completos.' };
          }
          procesadas += 1;
          if (id === solicitud.current) setProgreso(`${procesadas} de ${lista.length}`);
        }
      }
      await Promise.all([trabajador(), trabajador(), trabajador()]);
      if (id !== solicitud.current) return;
      setFilas(resultados);
      setEstado('listo');
    } catch (e) {
      if (id !== solicitud.current) return;
      setError(e?.message || 'No se pudo comparar el día.');
      setEstado('error');
    }
  };

  const conOficial = filas.filter((f) => f?.oficialDisponible).length;
  const conCalculo = filas.filter((f) => f?.calculado).length;
  const comparables = filas.filter((f) => f?.errorDelDiaPct != null);
  const dentro5 = comparables.filter((f) => f.errorDelDiaPct <= 5).length;
  const coberturaBaja = comparables.filter((f) => f.cobertura.coberturaPct < 50).length;
  const mayores50 = filas.filter((f) => CAMPOS.some(([k]) => (f?.estados?.[k]?.diferenciaPct ?? 0) > 50)).length;
  return <section className="space-y-3 rounded-xl border border-amber-200 bg-white p-4">
    <h2 className="text-lg font-bold text-slate-900">Auditoría Zonar · oficial frente a cálculo GPS</h2>
    <p className="text-sm text-slate-700">Este comparador muestra la diferencia real, no la oculta. El cálculo local es experimental: atribuye Stop a los extremos del día y prolonga el estado anterior por huecos sin señal. No es un cierre Zonar ni horas pagables.</p>
    <div className="flex flex-wrap items-end gap-3 text-sm">
      <label>Día cerrado (Perú)<input type="date" max={hoyLima()} value={dia}
        onChange={(e) => { setDia(e.target.value); invalidar(); }} className="mt-1 block rounded-lg border p-2" /></label>
      <label>Unidad<select value={placa} onChange={(e) => { setPlaca(e.target.value); invalidar(); }}
        className="mt-1 block rounded-lg border p-2">
        <option value="">Toda la flota (hasta 100 unidades)</option>
        {placas.map((p) => <option key={p} value={p}>{p}</option>)}
      </select></label>
      <button type="button" disabled={!dia || estado === 'cargando'} onClick={calcular}
        className="rounded-lg bg-emerald-800 px-3 py-2 font-semibold text-white disabled:opacity-40">
        {estado === 'cargando' && <Loader2 size={14} className="mr-1 inline animate-spin" />}Comparar
      </button>
      {estado === 'cargando' && <button type="button" onClick={invalidar} className="rounded-lg border p-2">Cancelar</button>}
    </div>
    {estado === 'cargando' && <p role="status" className="text-xs">Consultando {progreso || 'cierres oficiales…'}</p>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {estado === 'listo' && <>
      <p role="status" className="text-xs font-semibold text-slate-700">
        {filas.length} unidad(es) · {conOficial} con cierre Zonar · {conCalculo} con cálculo GPS · {mayores50} con diferencia superior al 50 % en al menos un estado.
      </p>
      <p className="text-xs font-semibold text-slate-700">
        Diferencia agregada del día ≤5 %: {dentro5}/{comparables.length} comparables. Cobertura de tramos cortos &lt;50 %: {coberturaBaja}/{comparables.length}.
        El error agregado y el porcentaje de cada estado tienen denominadores diferentes; una diferencia pequeña en minutos puede superar 50 % si ese estado duró poco.
      </p>
      <p className="text-xs text-amber-800"><AlertTriangle size={13} className="inline" /> La cobertura es tiempo entre puntos separados como máximo 10 minutos, no una prueba de estado continuo. La diferencia porcentual de cada estado usa las horas oficiales como denominador; si el oficial es 0 se muestra «—».</p>
      <div className="max-h-[70vh] overflow-auto rounded-lg border">
        <table className="w-full min-w-[1050px] text-left text-xs">
          <thead className="sticky top-0 bg-emerald-50"><tr>
            {['Unidad', 'Puntos', 'Tramos ≤10 min', 'No respaldado', 'Stop Zonar / Agrilux / Δ', 'Idle Zonar / Agrilux / Δ', 'Drive Zonar / Agrilux / Δ', 'Error del día', 'Lectura'].map((h) =>
              <th key={h} className="border-b px-2 py-2">{h}</th>)}
          </tr></thead>
          <tbody>{filas.map((f) => <tr key={f.placa} className="border-b">
            <td className="px-2 py-2 font-bold">{f.placa}</td>
            <td className="px-2 py-2">{f.cobertura?.instantes ?? '—'}</td>
            <td className="px-2 py-2">{f.cobertura ? `${hora(f.cobertura.tramoCortoSeg)} (${f.cobertura.coberturaPct} %)` : '—'}</td>
            <td className="px-2 py-2">{f.cobertura ? `${hora(f.cobertura.noRespaldadoSeg)} · ${f.cobertura.huecosLargos} huecos` : '—'}</td>
            {CAMPOS.map(([k]) => {
              const c = f.estados?.[k];
              return <td key={k} className={`px-2 py-2 tabular-nums ${c?.diferenciaPct > 50 ? 'bg-rose-50 font-semibold text-rose-800' : ''}`}>
                {c ? `${hora(c.oficial)} / ${hora(c.calculado)} / ${c.diferenciaSeg == null ? '—' : `${c.diferenciaSeg >= 0 ? '+' : '−'}${hora(Math.abs(c.diferenciaSeg))}`}${c.diferenciaPct == null ? '' : ` (${c.diferenciaPct} %)`}` : '—'}
              </td>;
            })}
            <td className="px-2 py-2">{f.errorDelDiaPct == null ? '—' : `${f.errorDelDiaPct} % del día`}</td>
            <td className="px-2 py-2 text-amber-800">{f.error || (!f.oficialDisponible ? 'Sin cierre oficial' : !f.calculado ? 'Sin dos instantes GPS' : f.cobertura.noRespaldadoSeg ? 'Incluye hipótesis en huecos y bordes' : 'Comparación disponible')}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </>}
  </section>;
}
