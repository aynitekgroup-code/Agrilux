import React, { useEffect, useMemo, useState } from 'react';
import { prepararRecorrido } from '../../../../agentes/hunter/parse-core.mjs';
import { listarGeocercas } from '../../../lib/agrotrackGeocercas';
import { coberturaHunter, estimarHunterPorGeocerca, intervalosHunter, recortarEstimacionHunter, tablaAproximadaHunter, GEO_FUERA } from '../../../lib/hunterGeocercasEstimadas';
import { clasificarReporteDia, resumenReporteDia } from '../../../lib/hunterReporteDia';
import { formatearDuracion } from '../../../lib/duracionReporte';
import { supabase } from '../../../lib/supabase';
import { HunterDetalle } from './HunterReports';

const hoyPeru = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const duracionBalance = (valor) => {
  const segundos = Math.max(0, Math.floor(valor));
  return `${Math.floor(segundos / 3600)} h ${String(Math.floor(segundos % 3600 / 60)).padStart(2, '0')} min ${String(segundos % 60).padStart(2, '0')} s`;
};

export default function HunterTablaDiaria({ empresaId }) {
  const [dia, setDia] = useState(hoyPeru);
  const [busqueda, setBusqueda] = useState('');
  const [filas, setFilas] = useState([]);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  const [intento, setIntento] = useState(0);
  const [detalle, setDetalle] = useState(false);
  // Pomalca usa estos informes para pagos: nunca activar una hipótesis de
  // apagado por defecto. El usuario puede verla explícitamente para revisión.
  const [aproximar, setAproximar] = useState(false);
  const [equipoDetalle, setEquipoDetalle] = useState('');
  const [horaInicio, setHoraInicio] = useState('00:00');
  const [horaFin, setHoraFin] = useState('23:59');
  const [rango, setRango] = useState(null);
  const [errorRango, setErrorRango] = useState('');

  useEffect(() => {
    if (!empresaId || !dia || detalle) return undefined;
    if (dia > hoyPeru()) { setFilas([]); setCargando(false); setError('Elige una fecha hasta hoy; los días futuros aún no tienen datos.'); return undefined; }
    let activo = true;
    setCargando(true); setError(''); setFilas([]);
    (async () => {
      try {
        const [{ data: unidades, error: err }, geocercas, areas] = await Promise.all([
          supabase.from('agrotrack_hunter_estado_vivo').select('equipo_id,unidad').eq('empresa_id', empresaId).order('unidad').limit(1000),
          listarGeocercas(empresaId),
          supabase.from('agrotrack_hunter_areas').select('equipo_id,area').eq('empresa_id', empresaId).limit(1000),
        ]);
        if (err) throw new Error('No se pudo cargar el padrón Hunter.');
        if (!unidades?.length) throw new Error('No hay unidades Hunter disponibles para esta empresa.');
        if (areas.error) throw new Error('No se pudieron cargar las áreas de Hunter; vuelve a intentar.');
        const validas = geocercas.filter((g) => ['Polygon', 'MultiPolygon'].includes(g.geometria?.type) && Array.isArray(g.geometria?.coordinates));
        if (!validas.length) throw new Error('No hay geocercas activas con geometría disponible.');
        const areaPorEquipo = new Map((areas.data || []).map((a) => [a.equipo_id, a.area]));
        const inicial = unidades.map((u) => ({ ...u, area: areaPorEquipo.get(u.equipo_id) || '', estado: 'pendiente' }));
        if (!activo) return;
        setFilas(inicial);
        let siguiente = 0;
        async function trabajador() {
          while (activo) {
            const indice = siguiente++;
            if (indice >= inicial.length) break;
            const unidad = inicial[indice];
            let actual;
            try {
              const { data, error: fallo } = await supabase.functions.invoke('hunter-recorrido', { body: { equipo: unidad.equipo_id, dia } });
              if (fallo) throw fallo;
              const recorrido = prepararRecorrido(data);
              const ahora = Math.floor(Date.now() / 1000) * 1000;
              const puntos = recorrido.puntos.filter((p) => Date.parse(p.fecha) <= ahora);
              const estimacion = puntos.length >= 2 ? estimarHunterPorGeocerca(puntos, validas) : null;
              const inicioDia = Date.parse(`${dia}T00:00:00-05:00`);
              const cobertura = coberturaHunter(puntos, estimacion, new Date(inicioDia).toISOString(), new Date(inicioDia + 86400000).toISOString(), ahora);
              if (!cobertura) throw new Error('No se pudo calcular un balance válido.');
              actual = { ...unidad, estado: 'listo', puntos: puntos.length, paradas: (data.agrupado?.data || []).filter((p) => p.stopNum || p.parado_desde || p.parado_hasta).length, resumenDisponible: !!data.agrupado, resumen: recorrido.resumen_hunter, estimacion, cobertura };
            } catch { actual = { ...unidad, estado: 'error' }; }
            if (activo) setFilas((anteriores) => anteriores.map((f, i) => i === indice ? actual : f));
          }
        }
        await Promise.all([trabajador(), trabajador()]);
      } catch (e) { if (activo) setError(e.message || 'No se pudo cargar el reporte.'); }
      finally { if (activo) setCargando(false); }
    })();
    return () => { activo = false; };
  }, [empresaId, dia, intento, detalle]);

  const filasRango = useMemo(() => filas.map((f) => {
    if (!rango || !f.cobertura) return f;
    const desde = Date.parse(`${dia}T${rango.inicio}:00-05:00`);
    const hasta = Date.parse(`${dia}T${rango.fin}:00-05:00`);
    const corte = Math.max(desde, Math.min(hasta, f.cobertura.corte));
    const estimacion = corte > desde ? recortarEstimacionHunter(f.estimacion, new Date(desde).toISOString(), new Date(corte).toISOString()) : f.estimacion && { filas: [], intervalos: [], hipotesisApagado: [], incierto: 0 };
    const cobertura = coberturaHunter([], estimacion, new Date(desde).toISOString(), new Date(hasta).toISOString(), corte);
    return { ...f, estimacion, cobertura };
  }), [filas, rango, dia]);
  const visibles = useMemo(() => filasRango.filter((f) => `${f.unidad || ''} ${f.equipo_id || ''} ${f.area || ''} ${(f.estimacion?.filas || []).map((g) => g.geocerca).join(' ')}`.toLocaleLowerCase('es').includes(busqueda.trim().toLocaleLowerCase('es'))), [filasRango, busqueda]);
  const terminadas = filas.filter((f) => f.estado !== 'pendiente').length;
  return <section className="space-y-4 rounded-xl border border-emerald-200 bg-white p-4">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-bold text-slate-900">Horas diarias por geocerca <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs text-emerald-800">HUNTER 360</span></h2><p className="mt-1 text-sm text-slate-600">Estimación por unidad y geocerca · hora Perú · consulta directa a Hunter.</p></div><button type="button" onClick={() => setDetalle(!detalle)} className="rounded-lg border border-emerald-700 px-3 py-2 text-sm font-semibold text-forest">{detalle ? 'Volver a todas las unidades' : 'Detalle y descargas por unidad'}</button></div>
    {detalle ? <HunterDetalle empresaId={empresaId} equipoInicial={equipoDetalle} diaInicial={dia} /> : <>
      <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">Estimación para revisión, no liquidación. Encendido / detenido: 0 km/h; movimiento lento: más de 0 y hasta 5 km/h; movimiento: más de 5 km/h. El estado del tramo es el del punto final y un punto puede sumar en varias geocercas solapadas, igual que en Zonar. El tiempo con estado conocido pero fuera de toda geocerca se muestra en la fila «Fuera de geocerca»: no es tiempo sin determinar. La vista aproximada suma como posible apagado ciertos huecos entre puntos cercanos en una geocerca única, suponiendo continuidad sin eventos ausentes; no es un dato comprobado. Las horas pendientes aún no transcurrieron. Contrasta con Hunter y los partes diarios.</p>
      <p className="text-xs text-slate-600">Transcurrido sin determinar: huecos ya pasados sin datos entre puntos (más de 10 min) o con estado desconocido. Los bordes del día sin ningún reporte se cuentan aparte en la cobertura. Pendiente del rango: tiempo futuro. Cobertura estimada: porcentaje del tiempo transcurrido asignado, no precisión ni validación para pagos.</p>
      <label className="flex items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={aproximar} onChange={(e) => setAproximar(e.target.checked)} />Incluir posible apagado aproximado en la tabla</label>
      <div className="flex flex-wrap items-end gap-3 text-sm"><label>Desde (hora Perú)<input type="time" value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} className="block rounded border p-2" /></label><label>Hasta (hora Perú)<input type="time" value={horaFin} onChange={(e) => setHoraFin(e.target.value)} className="block rounded border p-2" /></label><button type="button" className="rounded bg-emerald-800 px-3 py-2 font-semibold text-white" onClick={() => { if (!horaInicio || !horaFin || horaFin <= horaInicio) { setErrorRango('La hora final debe ser posterior a la inicial en el mismo día.'); return; } setErrorRango(''); setRango({ inicio: horaInicio, fin: horaFin }); }}>Aplicar horario</button><button type="button" className="rounded border px-3 py-2" onClick={() => { setRango(null); setErrorRango(''); }}>Día completo</button></div>
      {errorRango && <p role="alert" className="text-sm text-red-700">{errorRango}</p>}
      <p className="text-xs text-slate-600">{rango ? `Horario aplicado: ${rango.inicio}–${rango.fin} (Perú), fin exclusivo. El resumen oficial mostrado corresponde al día completo, no a este horario.` : 'Horario aplicado: día completo (00:00–24:00, Perú).' } Los horarios entre días requieren consultas separadas.</p>
      <div className="flex flex-wrap items-end gap-3 text-sm"><label className="font-semibold text-slate-700">Fecha<input type="date" max={hoyPeru()} value={dia} onChange={(e) => setDia(e.target.value)} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label><label className="min-w-52 flex-1 font-semibold text-slate-700">Buscar máquina, identificador, área o geocerca<input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Nombre o identificador de máquina…" className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label><button type="button" onClick={() => setIntento((n) => n + 1)} className="rounded-lg border border-slate-300 px-3 py-2 font-semibold">Actualizar</button></div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <p role="status" className="text-xs text-slate-600">{cargando ? `Consultando Hunter: ${terminadas} de ${filas.length || '…'} unidades.` : `${terminadas} unidades consultadas · ${filas.filter((f) => f.estado === 'error').length} con error.`}{' '}{areasMensaje(filas)}</p>
      {visibles.length > 0 && (() => { const r = resumenReporteDia(visibles); return <p className="text-xs text-slate-600">Reporte del día {busqueda.trim() ? '(filas visibles)' : ''}: <b className="font-semibold text-emerald-700">{r.reporto} reportaron</b> · <b className="font-semibold text-rose-700">{r.sinReporte} sin reporte</b>{r.pendiente > 0 ? ` · ${r.pendiente} sin concluir` : ''}. «Sin reporte» significa que Hunter no devolvió posiciones, no que la máquina haya trabajado cero horas.</p>; })()}
      {!error && filas.length > 0 && !visibles.length && <p className="text-sm text-slate-600">No hay unidades que coincidan con la búsqueda.</p>}
      {visibles.length > 0 && <div className="max-h-[65vh] overflow-auto rounded-lg border border-slate-200"><table className="w-full min-w-[1240px] text-left text-xs"><thead className="sticky top-0 z-10 bg-emerald-50 text-[11px] uppercase tracking-wide text-emerald-900"><tr>{['Unidad', 'Área', 'Geocerca', 'Reporte del día', 'Apagado', 'Encendido / detenido', 'Encendido / movimiento lento', 'Movimiento', 'Transcurrido sin determinar', 'Pendiente del rango', 'Cobertura estimada'].map((x) => <th key={x} className="border-b px-3 py-2">{x}</th>)}</tr></thead><tbody>{visibles.flatMap((u) => {
        const proyeccion = aproximar ? tablaAproximadaHunter(u.estimacion, u.cobertura) : null;
        const base = proyeccion?.filas || u.estimacion?.filas || [];
        // El tiempo con estado conocido pero sin geocerca no es «sin determinar»:
        // se muestra en su propia fila para que el balance cierre en cero.
        const fuera = proyeccion ? proyeccion.filasFuera : u.estimacion?.filasFuera;
        const geos = fuera?.length ? [...base, { ...fuera[0], id: null, geocerca: GEO_FUERA }] : base;
        const sinAsignarTabla = proyeccion ? proyeccion.escenario.resto : u.cobertura?.sinAsignar;
        const coberturaTabla = proyeccion && u.cobertura?.total ? 100 * proyeccion.escenario.asignado / u.cobertura.total : u.cobertura?.porcentaje;
        const lineas = geos.length ? geos : [null];
        return [...lineas.map((g, i) => <tr key={`${u.equipo_id}-${g?.id || 'sin'}`} className="border-b border-slate-100 hover:bg-emerald-50/50"><th className="px-3 py-2 font-semibold text-slate-900">{<button type="button" onClick={() => { setEquipoDetalle(u.equipo_id); setDetalle(true); }} className="text-left text-emerald-800 underline">{u.unidad || u.equipo_id}</button>}</th><td className="px-3 py-2 text-slate-600">{u.area || 'Sin dato'}</td><td className="px-3 py-2">{g?.geocerca || (u.estado === 'pendiente' ? 'Consultando…' : u.estado === 'error' ? 'Error al consultar' : u.puntos < 2 ? 'Puntos insuficientes' : 'Sin intervalos asignables')}</td>{i === 0 ? (() => { const r = clasificarReporteDia(u); return <td className="px-3 py-2 whitespace-nowrap"><span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${r.codigo === 'reporto' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : r.codigo === 'sin-reporte' ? 'border-rose-200 bg-rose-50 text-rose-700' : r.codigo === 'insuficiente' ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-slate-200 bg-slate-50 text-slate-500'}`} title={r.detalle}><span className={`h-1.5 w-1.5 rounded-full ${r.codigo === 'reporto' ? 'bg-emerald-500' : r.codigo === 'sin-reporte' ? 'bg-rose-500' : r.codigo === 'insuficiente' ? 'bg-amber-500' : 'bg-slate-400'}`} aria-hidden="true" />{r.etiqueta}</span></td>; })() : <td className="px-3 py-2" />}{['apagado', 'detenido', 'ralenti', 'movimiento'].map((k) => <td className="px-3 py-2 tabular-nums" key={k}>{g ? formatearDuracion(g[k]) : '—'}{k === 'apagado' && g?.apagadoHipotesis > 0 && <span className="block text-[10px] text-blue-700">Incluye {formatearDuracion(g.apagadoHipotesis)} aproximado</span>}</td>)}<td className="px-3 py-2">—</td><td className="px-3 py-2">—</td><td className="px-3 py-2 text-slate-600">{i === 0 && u.estado === 'listo' ? `${u.cobertura ? coberturaTabla.toFixed(1) + '% · ' : ''}${u.puntos} puntos · ${u.resumenDisponible ? u.paradas + ' paradas' : 'resumen no disponible'}` : '—'}</td></tr>), u.cobertura && <tr key={`${u.equipo_id}-total`} className="border-b bg-slate-50 font-semibold"><th className="px-3 py-2" colSpan={4}>Balance del rango · {duracionBalance(u.cobertura.totalDia)}{u.cobertura.pendiente > 0 && <span className="block text-xs font-normal">Corte: {new Date(u.cobertura.corte).toLocaleTimeString('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', second: '2-digit' })} (Perú)</span>}</th>{['apagado', 'detenido', 'ralenti', 'movimiento'].map((k) => <td key={k} className="px-3 py-2 tabular-nums">{duracionBalance(geos.reduce((s, g) => s + g[k], 0))}</td>)}<td className="px-3 py-2 tabular-nums text-amber-800">{duracionBalance(sinAsignarTabla)}</td><td className="px-3 py-2 tabular-nums text-slate-600">{duracionBalance(u.cobertura.pendiente)}</td><td /></tr>, u.cobertura && <tr key={`${u.equipo_id}-hunter`} className="border-b border-slate-200 bg-white"><td colSpan={11} className="px-3 py-1 text-[11px] text-slate-500">Hunter informa (día completo): movimiento {resumenTexto(u.resumen?.movimiento)} · ralentí {resumenTexto(u.resumen?.ralenti)} · estacionado {resumenTexto(u.resumen?.estacionado)} · motor {resumenTexto(u.resumen?.motor)} · distancia {resumenTexto(u.resumen?.distancia)}. Valores oficiales de Hunter, separados de la estimación.</td></tr>];
      })}</tbody></table></div>}
      {visibles.filter((u) => u.estado === 'listo').map((u) => {
        const tramos = intervalosHunter(u.estimacion, aproximar && !!tablaAproximadaHunter(u.estimacion, u.cobertura));
        return <details key={`horarios-${u.equipo_id}`} className="rounded-lg border border-slate-200 p-3 text-sm">
          <summary className="cursor-pointer font-semibold">Rangos horarios · {u.unidad || u.equipo_id}</summary>
          <p className="my-2 text-xs text-slate-600">Hora Perú. Intervalos estimados entre puntos, no entradas o salidas exactas. Los huecos sin asignar no aparecen como actividad; contrasta con Hunter y partes diarios.</p>
          {tramos.length ? <div className="max-h-80 overflow-auto"><table className="w-full min-w-[580px] text-left text-xs"><thead><tr>{['Desde', 'Hasta', 'Geocerca', 'Estado', 'Duración', 'Origen'].map((x) => <th key={x} className="p-2">{x}</th>)}</tr></thead><tbody>{tramos.map((t, i) => <tr key={`${t.inicio}-${i}`} className="border-t"><td className="p-2">{horaPeru(t.inicio)}</td><td className="p-2">{horaPeru(t.fin)}</td><td className="p-2">{t.geocerca}</td><td className="p-2">{({ apagado: 'Apagado', detenido: 'Encendido / detenido', ralenti: 'Movimiento lento', movimiento: 'Movimiento' })[t.estado]}</td><td className="p-2">{duracionBalance(t.segundos)}</td><td className="p-2">{t.hipotesis ? 'Hipótesis de apagado' : 'Estimado entre puntos'}</td></tr>)}</tbody></table></div> : <p className="text-xs text-slate-600">No hay intervalos asignables para esta unidad.</p>}
        </details>;
      })}
    </>}
  </section>;
}

function areasMensaje(filas) { return filas.some((f) => !f.area) ? 'Área sin asignación disponible: «Sin dato».' : ''; }
function horaPeru(fecha) { return new Date(fecha).toLocaleString('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }); }
function resumenTexto(valor) {
  if (valor == null) return 'no disponible';
  if (typeof valor !== 'object') return String(valor);
  if (valor.total_hours != null) return `${valor.total_hours} h`;
  if (valor.maxSpeed != null) return `${valor.maxSpeed} km/h`;
  return JSON.stringify(valor);
}
