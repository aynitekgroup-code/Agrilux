import React, { useEffect, useState } from 'react';
import { prepararRecorrido } from '../../../../agentes/hunter/parse-core.mjs';
import { generarDetalleGeocercasCsv, generarReportesCsv } from '../../../../agentes/hunter/reportes.mjs';
import { listarGeocercas } from '../../../lib/agrotrackGeocercas';
import { estimarHunterPorGeocerca, geocercasPuntoHunter } from '../../../lib/hunterGeocercasEstimadas';
import { formatearDuracion } from '../../../lib/duracionReporte';
import { supabase } from '../../../lib/supabase';

const seccionesResumen = [
  ['Distancia recorrida', [['distancia', 'Distancia'], ['distancia_recta', 'Distancia recta']]],
  ['Velocidad', [['velocidad_maxima', 'Velocidad máxima'], ['velocidad_promedio', 'Velocidad promedio']]],
  ['Tiempos', [['detenido', 'Tiempo total detenido'], ['movimiento', 'Tiempo en movimiento'], ['estacionado', 'Tiempo estacionado'], ['ralenti', 'Tiempo ralentí'], ['total', 'Tiempo total'], ['motor', 'Horas uso de motor'], ['parada_minima', 'Tiempo mínimo parada']]],
];
const valor = (v) => v == null ? 'No disponible' : typeof v === 'object' ? (v.maxSpeed ?? v.total_hours ?? JSON.stringify(v)) : String(v);

export function HunterDetalle({ empresaId, equipoInicial = '', diaInicial = '' }) {
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  const [pagina, setPagina] = useState(0);
  const [estimacion, setEstimacion] = useState(null);
  const [errorGeocerca, setErrorGeocerca] = useState('');
  const [calculando, setCalculando] = useState(false);
  const [geocercasPuntos, setGeocercasPuntos] = useState(null);
  const [unidades, setUnidades] = useState([]);
  const [equipo, setEquipo] = useState(equipoInicial);
  const [dia, setDia] = useState(() => diaInicial || new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()));
  const [errorUnidades, setErrorUnidades] = useState('');

  useEffect(() => {
    if (!empresaId) return undefined;
    let activo = true;
    (async () => {
      const [{ data, error: e }, areas] = await Promise.all([
        supabase.from('agrotrack_hunter_estado_vivo').select('equipo_id,unidad').eq('empresa_id', empresaId).order('unidad').limit(1000),
        supabase.from('agrotrack_hunter_areas').select('equipo_id,area').eq('empresa_id', empresaId).limit(1000),
      ]);
      if (!activo) return;
      if (e) { setErrorUnidades('No se pudo cargar la lista de equipos Hunter.'); return; }
      const areaPorEquipo = new Map((areas.data || []).map((a) => [a.equipo_id, a.area]));
      setUnidades((data || []).map((u) => ({ ...u, area: areaPorEquipo.get(u.equipo_id) })));
    })();
    return () => { activo = false; };
  }, [empresaId]);

  useEffect(() => {
    if (!empresaId || !equipo || !dia) {
      setResultado(null); setEstimacion(null); setGeocercasPuntos(null); setCargando(false);
      return undefined;
    }
    let activo = true;
    setResultado(null); setEstimacion(null); setGeocercasPuntos(null); setError(''); setErrorGeocerca(''); setCargando(true);
    (async () => {
      try {
        const { data, error: e } = await supabase.functions.invoke('hunter-recorrido', { body: { equipo, dia } });
        if (e) throw new Error('No se pudo consultar el recorrido en Hunter.');
        const procesado = prepararRecorrido(data);
        if (activo) { setResultado(procesado); setPagina(0); }
        try {
          const geocercas = await listarGeocercas(empresaId);
          const validas = geocercas.filter((g) => ['Polygon', 'MultiPolygon'].includes(g.geometria?.type) && Array.isArray(g.geometria?.coordinates));
          if (!validas.length) throw new Error('No hay geocercas activas con geometría disponible.');
          if (activo) {
            setGeocercasPuntos(validas);
            setEstimacion(estimarHunterPorGeocerca(procesado.puntos.filter((p) => Date.parse(p.fecha) <= Date.now()), validas));
          }
        } catch (e) { if (activo) setErrorGeocerca(e.message || 'No se pudo calcular la estimación por geocerca.'); }
      } catch (e) { if (activo) setError(e.message || 'No se pudo cargar Hunter.'); }
      finally { if (activo) setCargando(false); }
    })();
    return () => { activo = false; };
  }, [empresaId, equipo, dia]);

  async function calcularGeocercas() {
    if (!empresaId || !resultado) return;
    setCalculando(true); setErrorGeocerca(''); setEstimacion(null);
    try {
      const geocercas = await listarGeocercas(empresaId);
      const validas = geocercas.filter((g) => ['Polygon', 'MultiPolygon'].includes(g.geometria?.type) && Array.isArray(g.geometria?.coordinates));
      if (!validas.length) throw new Error('No hay geocercas activas con geometría disponible.');
      setGeocercasPuntos(validas);
      setEstimacion(estimarHunterPorGeocerca(resultado.puntos.filter((p) => Date.parse(p.fecha) <= Date.now()), validas));
    } catch (e) { setErrorGeocerca(e.message || 'No se pudo calcular la estimación.'); }
    finally { setCalculando(false); }
  }

  function descargar(nombre) {
    const contenido = nombre === 'hunter-detalle-geocercas.csv'
      ? generarDetalleGeocercasCsv(puntosDetalle)
      : generarReportesCsv(resultado)[nombre];
    const url = URL.createObjectURL(new Blob([contenido], { type: 'text/csv;charset=utf-8' }));
    const enlace = document.createElement('a'); enlace.href = url; enlace.download = nombre; enlace.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const unidadActual = unidades.find((u) => String(u.equipo_id) === String(equipo));
  const puntosDetalle = (resultado?.puntos || []).map((p) => ({
    ...p,
    unidad: unidadActual?.unidad || p.unidad || '—',
    area: unidadActual?.area || '—',
    geocerca: geocercasPuntos ? (geocercasPuntoHunter(p, geocercasPuntos).join(' / ') || 'Fuera de geocercas disponibles') : 'No disponible',
  }));

  return <section className="rounded-xl border border-emerald-200 bg-white p-4 space-y-4">
    <div><h2 className="text-lg font-semibold">Horas diarias por geocerca · Hunter 360</h2>
      <p className="text-sm font-semibold text-amber-800">Estimación para revisión, no apta para liquidaciones sin contrastar con los partes diarios y resolver intervalos inciertos.</p>
      <p className="text-sm text-slate-600">Consulta directa por equipo y día a Hunter; el cálculo se procesa en este navegador y no se mezcla con Zonar.</p>
      <p className="text-sm text-amber-700">Hunter agrupa algunas paradas: se cuentan por separado y no se duplican como puntos GPS. El detalle de viajes y paradas se muestra solo si la captura lo incluye; los eventos dentro de una parada pueden no estar disponibles. El resumen conserva los valores de Hunter y no usa los criterios de Zonar.</p></div>
    <div className="flex flex-wrap gap-3 text-sm"><label>Unidad Hunter<select className="block rounded border p-2" value={equipo} onChange={(e) => setEquipo(e.target.value)}><option value="">Selecciona unidad</option>{unidades.map((u) => <option key={u.equipo_id} value={u.equipo_id}>{u.unidad || u.equipo_id}</option>)}</select></label><label>Fecha (Perú)<input className="block rounded border p-2" type="date" value={dia} onChange={(e) => setDia(e.target.value)} /></label></div>
    {errorUnidades && <p role="alert" className="text-red-700">{errorUnidades}</p>}
    {cargando && <p role="status">Procesando captura…</p>}
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {!resultado && !cargando && !error && <p className="text-sm text-slate-500">Selecciona una unidad y una fecha para consultar el reporte.</p>}
    {resultado && <>
      <p>Unidad: {unidades.find((u) => String(u.equipo_id) === String(equipo))?.unidad || equipo} · Área: {unidades.find((u) => String(u.equipo_id) === String(equipo))?.area || 'Sin dato'}</p>
      <p className="text-sm">Unidad: {unidades.find((u) => String(u.equipo_id) === String(equipo))?.unidad || resultado.equipo_id} · {resultado.desde} a {resultado.hasta} · respuesta sin agrupar: {resultado.total_original} filas · {resultado.puntos.length} puntos ubicables · {resultado.descartes.invalidos} inválidos · {resultado.descartes.duplicados} duplicados{resultado.total_agrupado == null ? '' : ` · respuesta agrupada: ${resultado.total_agrupado} filas`} · {resultado.descartes.paradas_agrupadas} paradas agrupadas en la respuesta sin agrupar.</p>
      <p className="text-xs text-amber-800">Estos recuentos describen la respuesta recibida; no garantizan que el portal haya enviado todos los puntos que conserva Hunter.</p>
      <section aria-label="Resumen informado por Hunter" className="overflow-hidden rounded-lg border border-slate-300 text-sm">
        <div className="bg-slate-200 p-3"><h3 className="text-center font-bold">{unidades.find((u) => String(u.equipo_id) === String(equipo))?.unidad || 'Unidad Hunter'}</h3><p>Inicio: {resultado.desde}</p><p>Fin: {resultado.hasta}</p><p className="mt-1 text-xs">Valores informados por Hunter, independientes de la estimación por geocerca.</p></div>
        {!resultado.resumen_agrupado_disponible && <p role="status" className="bg-amber-50 px-3 py-2 text-amber-900">El resumen agrupado de Hunter no está disponible. No se sustituye por el resumen sin agrupar porque puede tener cifras diferentes.</p>}
        <table className="w-full text-left"><tbody>{seccionesResumen.map(([titulo, campos]) => <React.Fragment key={titulo}><tr><th colSpan={2} className="bg-slate-300 px-3 py-2">{titulo}</th></tr>{campos.map(([clave, etiqueta]) => <tr key={clave} className="border-t border-slate-200"><th scope="row" className="w-1/2 px-3 py-2 font-normal">{etiqueta}</th><td className="px-3 py-2">{valor(resultado.resumen_hunter[clave])}</td></tr>)}</React.Fragment>)}</tbody></table>
      </section>
      <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
        <h3 className="font-semibold">Tabla de revisión · tiempos estimados por geocerca</h3>
        <p className="text-sm">No es el tiempo oficial de Hunter ni una liquidación. Los intervalos de hasta 5 minutos se asignan cuando ambos puntos tienen el mismo estado y coinciden en una única geocerca. Los huecos mayores permanecen sin asignar: la coincidencia de sus extremos no demuestra continuidad. Los cambios, solapamientos y datos faltantes quedan sin asignar. Los períodos antes del primer punto y después del último no están incluidos. Contrasta con Hunter antes de cualquier pago.</p>
        <button type="button" disabled={calculando || !empresaId || resultado.puntos.length < 2} onClick={calcularGeocercas} className="rounded bg-forest px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{calculando ? 'Calculando…' : 'Recalcular tiempo por geocerca'}</button>
        {resultado.puntos.length < 2 && <p>Se necesitan al menos dos puntos GPS válidos.</p>}
        {errorGeocerca && <p role="alert" className="text-red-700">{errorGeocerca}</p>}
        {estimacion && <><p role="status">Tiempo sin asignar entre puntos: {formatearDuracion(estimacion.incierto)}.</p>{!estimacion.filas.length && !estimacion.filasFuera?.length ? <p>No hay intervalos que cumplan las condiciones de esta estimación.</p> : <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Geocerca', 'Apagado', 'Encendido / detenido', 'Encendido / movimiento lento', 'Movimiento'].map((t) => <th className="p-2" key={t}>{t}</th>)}</tr></thead><tbody>{[...estimacion.filas, ...(estimacion.filasFuera || [])].map((f) => <tr className="border-t" key={f.id ?? 'fuera'}><td className="p-2">{f.geocerca}</td><td className="p-2">{formatearDuracion(f.apagado)}</td><td className="p-2">{formatearDuracion(f.detenido)}</td><td className="p-2">{formatearDuracion(f.ralenti)}</td><td className="p-2">{formatearDuracion(f.movimiento)}</td></tr>)}</tbody></table></div>}
          <section className="rounded border border-amber-300 bg-white p-3 text-sm"><h4 className="font-semibold">Hipótesis de apagado en huecos largos · no comprobada</h4><p>Supone continuidad con ignición apagada al inicio y apagada o evento de encendido al final, velocidad cero en ambos extremos, hasta 90 minutos, separación máxima de 100 m y una misma geocerca única. Podrían faltar eventos o movimientos. No es un valor oficial ni validado para pagos y ya está incluido en «sin asignar»; no sumarlo al balance.</p><p>Total hipotético: {formatearDuracion(estimacion.hipotesisApagado.reduce((s, h) => s + h.segundos, 0))} · {estimacion.hipotesisApagado.length} intervalos.</p>{estimacion.hipotesisApagado.length > 0 && <div className="overflow-x-auto"><table className="w-full text-left"><thead><tr><th>Inicio</th><th>Fin</th><th>Geocerca probable</th><th>Duración hipotética</th></tr></thead><tbody>{estimacion.hipotesisApagado.map((h, i) => <tr key={`${h.inicio}-${i}`} className="border-t"><td>{h.inicio}</td><td>{h.fin}</td><td>{h.geocerca}</td><td>{formatearDuracion(h.segundos)}</td></tr>)}</tbody></table></div>}</section></>}
      </div>
      <div className="flex flex-wrap gap-2">{[['hunter-resumen.csv', 'Resumen'], ['hunter-puntos.csv', 'Puntos'], ['hunter-viajes-paradas.csv', 'Viajes y paradas']].map(([archivo, titulo]) => <button type="button" key={archivo} onClick={() => descargar(archivo)} className="rounded border px-3 py-1 text-sm">Descargar {titulo} CSV</button>)}</div>
      <h3 className="font-semibold">Viajes y paradas de Hunter</h3>
      {!resultado.viajes_disponibles ? <p>La captura no contiene el detalle de viajes y paradas.</p> : resultado.viajes.length === 0 ? <p>No hay viajes ni paradas en la captura.</p> : <div className="overflow-x-auto"><table className="w-full text-sm text-left"><thead><tr><th>Tipo</th><th>Inicio</th><th>Fin</th><th>Duración</th><th>Distancia</th></tr></thead><tbody>{resultado.viajes.map((v, i) => <tr key={i}><td>{v.tipo}</td><td>{valor(v.inicio)}</td><td>{valor(v.fin)}</td><td>{valor(v.duracion)}</td><td>{valor(v.distancia)}</td></tr>)}</tbody></table></div>}
<<<<<<< HEAD
      <h3 className="font-semibold">Reporte diario detallado · coordenadas y geocercas</h3>
      <p className="text-xs text-slate-600">La geocerca se determina a partir de cada coordenada y el catálogo disponible de Agrilux; no acredita el recorrido entre puntos ni garantiza que Hunter haya enviado todos los registros.</p>
      {!resultado.puntos.length ? <p>No hay puntos GPS válidos en la captura.</p> : <><button type="button" onClick={() => descargar('hunter-detalle-geocercas.csv')} className="rounded border px-3 py-1 text-sm">Descargar detalle CSV para Excel</button><div className="overflow-x-auto"><table className="w-full text-sm text-left"><thead><tr>{['Fecha y hora Perú', 'Unidad', 'Latitud', 'Longitud', 'Geocerca', 'Dirección', 'Velocidad km/h', 'Ignición', 'Evento'].map((t) => <th key={t} className="p-2">{t}</th>)}</tr></thead><tbody>{puntosDetalle.slice(pagina * 50, (pagina + 1) * 50).map((p) => <tr key={p.punto_id} className="border-t">{[p.fecha, p.unidad, p.latitud, p.longitud, p.geocerca, p.direccion, p.velocidad_kmh, p.ignicion == null ? '—' : p.ignicion ? 'Encendida' : 'Apagada', p.evento].map((v, i) => <td key={i} className="p-2">{v ?? '—'}</td>)}</tr>)}</tbody></table></div><div className="flex gap-3 text-sm"><button type="button" disabled={!pagina} onClick={() => setPagina(pagina - 1)}>Anterior</button><span>Página {pagina + 1} de {Math.ceil(resultado.puntos.length / 50)}</span><button type="button" disabled={(pagina + 1) * 50 >= resultado.puntos.length} onClick={() => setPagina(pagina + 1)}>Siguiente</button></div></>}
=======
      <h3 className="font-semibold">Puntos GPS</h3>
      {!resultado.puntos.length ? <p>No hay puntos GPS válidos en la captura.</p> : <><div className="overflow-x-auto"><table className="w-full text-sm text-left"><thead><tr><th>Fecha Perú</th><th>Hora Perú</th><th>Unidad</th><th>Velocidad km/h</th><th>Ignición</th><th>Evento</th></tr></thead><tbody>{resultado.puntos.slice(pagina * 50, (pagina + 1) * 50).map((p) => { const [fecha, hora] = String(p.fecha).split('T'); return <tr key={p.punto_id}><td>{fecha}</td><td>{hora ? hora.replace(/[+-]\d{2}:\d{2}$/, '') : ''}</td><td>{p.unidad}</td><td>{p.velocidad_kmh}</td><td>{p.ignicion == null ? 'Desconocida' : p.ignicion ? 'Encendida' : 'Apagada'}</td><td>{p.evento || '—'}</td></tr>; })}</tbody></table></div><div className="flex gap-3 text-sm"><button type="button" disabled={!pagina} onClick={() => setPagina(pagina - 1)}>Anterior</button><span>Página {pagina + 1} de {Math.ceil(resultado.puntos.length / 50)}</span><button type="button" disabled={(pagina + 1) * 50 >= resultado.puntos.length} onClick={() => setPagina(pagina + 1)}>Siguiente</button></div></>}
>>>>>>> ae78d50 (fix(hunter): separar fecha y hora en puntos GPS)
    </>}
  </section>;
}
