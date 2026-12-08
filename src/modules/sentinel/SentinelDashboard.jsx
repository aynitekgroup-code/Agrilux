import React, { useEffect, useMemo, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { supabase } from '../../lib/supabase';
import {
  evaluarDispositivo, resumenVista, aplicarFiltros, recomendaciones, puntosMapa,
  resumenMensajes, csvDe, descargarArchivo, nombreArchivo, fmt, fmtFecha,
  ETIQUETA_NIVEL, SIN_DATO,
} from '../../lib/sentinelV2';

const card = 'rounded-2xl border border-slate-200 bg-white p-4 shadow-sm';
const input = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
const boton = 'rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
const botonn = 'rounded-lg border bg-white px-3 py-2 text-sm disabled:opacity-50';

/** Color del semáforo por nivel (consistente en toda la vista). */
export const COLOR_NIVEL = {
  bajo: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  moderado: 'bg-amber-100 text-amber-800 border-amber-300',
  alto: 'bg-orange-100 text-orange-800 border-orange-300',
  critico: 'bg-red-100 text-red-800 border-red-300',
  sin_datos: 'bg-slate-100 text-slate-600 border-slate-300',
};
const PUNTO_NIVEL = { bajo: '#16a34a', moderado: '#d97706', alto: '#ea580c', critico: '#b91c1c', sin_datos: '#64748b' };

const CHIP = ({ nivel, children }) => (
  <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-semibold ${COLOR_NIVEL[nivel] || COLOR_NIVEL.sin_datos}`}>
    {children || ETIQUETA_NIVEL[nivel] || 'Sin datos suficientes'}
  </span>
);

/** Aviso cuando el esquema Sentinel no está aplicado en la base. */
function AvisoEsquema({ error }) {
  if (!error) return null;
  const esEsquema = /42P01|42703|does not exist|column .* of relation/i.test(error);
  if (!esEsquema) return <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{error}</p>;
  return (
    <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      El esquema de Sentinel AI aún no está aplicado en esta base de datos.
      Ejecute en el SQL Editor de Supabase, en este orden:{' '}
      <code className="rounded bg-amber-100 px-1">202612050001_sentinel.sql</code> y{' '}
      <code className="rounded bg-amber-100 px-1">202612080002_sentinel_v2.sql</code>.
    </p>
  );
}

/**
 * Vista general (dashboard agrícola): fundos, mapa, semáforo de riesgos,
 * conectividad, batería, alertas, recomendaciones, historial WhatsApp y
 * exportación. Evalúa los riesgos bajo demanda, nunca en segundo plano.
 */
export default function SentinelDashboard({ empresa }) {
  const [dispositivos, setDispositivos] = useState([]);
  const [series, setSeries] = useState({});
  const [alertas, setAlertas] = useState([]);
  const [mensajes, setMensajes] = useState([]);
  const [filtros, setFiltros] = useState({ fundo: '', sector: '', dispositivo: '', nivel: '', busqueda: '' });
  const [horas, setHoras] = useState(24);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [trabajando, setTrabajando] = useState(false);
  const [aviso, setAviso] = useState('');

  useEffect(() => {
    let vivo = true;
    if (!empresa) { setCargando(false); return () => { vivo = false; }; }
    const cargar = async () => {
      setCargando(true); setError(''); setAviso('');
      try {
        const { data: disps, error: e } = await supabase.from('sentinel_dispositivos')
          .select('id,empresa_id,identificador,nombre,sector,variedad,fundo,cultivo,gps_lat,gps_lon,intervalo_min,activo,simulado,reglas')
          .eq('empresa_id', empresa).order('nombre');
        if (e) throw e;
        const lista = disps || [];
        const s = {};
        for (const d of lista) {
          const { data: filas, error: e2 } = await supabase.from('sentinel_mediciones')
            .select('fecha,temperatura_aire,humedad_relativa,humedad_suelo,suelo_tipo,temperatura_suelo,temperatura_foliar,humedad_foliar,foliar_mojado,bateria_v,origen,gps_lat,gps_lon')
            .eq('empresa_id', empresa).eq('dispositivo_id', d.id)
            .gte('fecha', new Date(Date.now() - horas * 3600000).toISOString())
            .order('fecha', { ascending: true }).limit(500);
          if (e2) throw e2;
          s[d.id] = filas || [];
        }
        const { data: als, error: e3 } = await supabase.from('sentinel_alertas')
          .select('*').eq('empresa_id', empresa)
          .order('created_at', { ascending: false }).limit(100);
        if (e3) throw e3;
        const { data: msgs, error: e4 } = await supabase.from('sentinel_mensajes')
          .select('id,destinatario,tipo,asunto,estado,created_at,enviado_en,ultimo_error')
          .eq('empresa_id', empresa).order('created_at', { ascending: false }).limit(30);
        if (e4) throw e4;
        if (!vivo) return;
        setDispositivos(lista); setSeries(s); setAlertas(als || []); setMensajes(msgs || []);
      } catch (e2) {
        if (vivo) setError(e2.message || 'No se pudo cargar la vista general.');
      } finally { if (vivo) setCargando(false); }
    };
    cargar();
    return () => { vivo = false; };
  }, [empresa, horas]);

  const evaluaciones = useMemo(
    () => dispositivos.map((d) => evaluarDispositivo({
      dispositivo: d,
      lecturas: series[d.id] || [],
      alertas: alertas.filter((a) => a.dispositivo_id === d.id),
    })),
    [dispositivos, series, alertas],
  );
  const resumen = useMemo(() => resumenVista(evaluaciones), [evaluaciones]);
  const filtrados = useMemo(() => aplicarFiltros(evaluaciones, filtros), [evaluaciones, filtros]);
  const mapa = useMemo(() => puntosMapa(filtrados), [filtrados]);
  const sugerencias = useMemo(() => recomendaciones(filtrados), [filtrados]);
  const histWhats = useMemo(() => resumenMensajes(mensajes), [mensajes]);
  const alertasFiltradas = useMemo(() => alertas.filter((a) => !filtros.dispositivo || a.dispositivo_id === filtros.dispositivo), [alertas, filtros.dispositivo]);

  const grafico = filtrados.find((e) => e.id === filtros.dispositivo) || filtrados[0];
  const serieGrafico = grafico ? (series[grafico.id] || []) : [];

  /** Evalúa el motor y crea las alertas pendientes (bajo solicitud). */
  const evaluarYRegistrar = async () => {
    setTrabajando(true); setAviso(''); setError('');
    try {
      let creadas = 0; let omitidas = 0;
      for (const e of filtrados) {
        for (const r of e.riesgosActivos) {
          const yaExiste = alertas.some((a) => a.dispositivo_id === e.id
            && a.riesgo === r.clave && (a.validacion || 'pendiente') === 'pendiente');
          if (yaExiste) { omitidas += 1; continue; }
          const { error: err } = await supabase.from('sentinel_alertas').insert({
            empresa_id: empresa, dispositivo_id: e.id,
            estado: r.nivel === 'critico' ? 'inspeccion_recomendada' : 'vigilancia',
            riesgo: r.clave, nivel: r.nivel,
            mensaje: e.simulado ? `[SIMULACIÓN] ${r.nombre}: ${r.descripcion}` : `${r.nombre}: ${r.descripcion}`,
            explicacion: { factores: r.factores, duracion_min: r.duracion_min, tendencia: r.tendencia },
            accion: r.accion, validacion: 'pendiente',
          });
          if (err) throw err;
          creadas += 1;
        }
      }
      setAviso(`Evaluación completada: ${creadas} alerta(s) creadas, ${omitidas} ya estaban pendientes.`);
      const { data: als } = await supabase.from('sentinel_alertas').select('*')
        .eq('empresa_id', empresa).order('created_at', { ascending: false }).limit(100);
      setAlertas(als || []);
    } catch (e) {
      setError(e.message || 'No se pudieron registrar las alertas.');
    } finally { setTrabajando(false); }
  };

  const exportarVista = () => {
    const columnas = [
      { clave: 'nombre', etiqueta: 'Dispositivo' }, { clave: 'fundo', etiqueta: 'Fundo' },
      { clave: 'sector', etiqueta: 'Sector' }, { clave: 'nivel', etiqueta: 'Nivel de riesgo' },
      { clave: 'conexion', etiqueta: 'Conexión' }, { clave: 'bateria', etiqueta: 'Batería' },
      { clave: 'bateria_v', etiqueta: 'Voltaje (V)' }, { clave: 'ultimaFecha', etiqueta: 'Última lectura' },
      { clave: 'alertasPendientes', etiqueta: 'Alertas pendientes' },
    ];
    descargarArchivo(nombreArchivo('sentinel-vista'), csvDe(filtrados, columnas));
  };

  const exportarAlertas = () => {
    const columnas = [
      { clave: 'riesgo', etiqueta: 'Riesgo' }, { clave: 'nivel', etiqueta: 'Nivel' },
      { clave: 'mensaje', etiqueta: 'Explicación' }, { clave: 'accion', etiqueta: 'Acción recomendada' },
      { clave: 'validacion', etiqueta: 'Validación' }, { clave: 'fecha', etiqueta: 'Fecha' },
    ];
    descargarArchivo(nombreArchivo('sentinel-alertas'), csvDe(alertasFiltradas, columnas));
  };

  const nivel = resumen.nivelMayor;

  return (
    <main className="space-y-4">
      <AvisoEsquema error={error} />
      {resumen.simulado && (
        <p role="status" className="rounded-lg border border-amber-300 bg-amber-100 p-3 text-sm font-bold text-amber-900">
          Datos de simulación (demostración): algunas estaciones o lecturas no provienen de hardware real.
        </p>
      )}
      {aviso && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{aviso}</p>}

      {/* ── Indicadores generales ─────────────────────────────────────── */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Indicadores generales">
        <article className={card}>
          <h2 className="text-sm text-slate-500">Semáforo de riesgos</h2>
          <p className="mt-2 flex items-center gap-2 text-xl font-bold"><CHIP nivel={nivel} /></p>
          <p className="mt-1 text-xs text-slate-500">{resumen.riesgosActivos} condición(es) activa(s) · {resumen.alertasPendientes} alerta(s) pendiente(s)</p>
        </article>
        <article className={card}>
          <h2 className="text-sm text-slate-500">Dispositivos</h2>
          <p className="mt-2 text-xl font-bold">{resumen.dispositivos}</p>
          <p className="mt-1 text-xs text-slate-500">{resumen.conectados} conectados · {resumen.sinReporte} sin reporte · {resumen.sinDatos} sin datos</p>
        </article>
        <article className={card}>
          <h2 className="text-sm text-slate-500">Batería</h2>
          <p className="mt-2 text-xl font-bold">{resumen.bateriaAlerta}</p>
          <p className="mt-1 text-xs text-slate-500">con batería baja o crítica</p>
        </article>
        <article className={card}>
          <h2 className="text-sm text-slate-500">Fundos en la vista</h2>
          <p className="mt-2 text-xl font-bold">{resumen.fundos.length}</p>
          <p className="mt-1 text-xs text-slate-500">{resumen.fundos.join(' · ') || SIN_DATO}</p>
        </article>
      </section>

      {/* ── Filtros ───────────────────────────────────────────────────── */}
      <section className={`${card} space-y-3`} aria-label="Filtros">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-sm">Fundo
            <select className={`${input} mt-1`} value={filtros.fundo} onChange={(e) => setFiltros({ ...filtros, fundo: e.target.value, sector: '' })}>
              <option value="">Todos</option>
              {resumen.fundos.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          </label>
          <label className="text-sm">Sector
            <select className={`${input} mt-1`} value={filtros.sector} onChange={(e) => setFiltros({ ...filtros, sector: e.target.value })}>
              <option value="">Todos</option>
              {resumen.sectores.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label className="text-sm">Dispositivo
            <select className={`${input} mt-1`} value={filtros.dispositivo} onChange={(e) => setFiltros({ ...filtros, dispositivo: e.target.value })}>
              <option value="">Todos</option>
              {evaluaciones.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
            </select>
          </label>
          <label className="text-sm">Nivel de riesgo
            <select className={`${input} mt-1`} value={filtros.nivel} onChange={(e) => setFiltros({ ...filtros, nivel: e.target.value })}>
              <option value="">Todos</option>
              <option value="con_riesgo">Con riesgo (moderado o superior)</option>
              {['bajo', 'moderado', 'alto', 'critico', 'sin_datos'].map((n) => <option key={n} value={n}>{ETIQUETA_NIVEL[n] || 'Sin datos suficientes'}</option>)}
            </select>
          </label>
          <label className="text-sm">Buscar
            <input className={`${input} mt-1`} placeholder="Nombre, fundo o sector" value={filtros.busqueda} onChange={(e) => setFiltros({ ...filtros, busqueda: e.target.value })} />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-slate-500">Período:</span>
          {[[24, '24 horas'], [168, '7 días'], [720, '30 días']].map(([h, l]) => (
            <button key={h} type="button" onClick={() => setHoras(h)} className={horas === h ? boton : botonn}>{l}</button>
          ))}
          <span className="mx-2 h-5 w-px bg-slate-200" />
          <button type="button" className={boton} onClick={evaluarYRegistrar} disabled={trabajando || !filtrados.length}>
            {trabajando ? 'Evaluando…' : 'Evaluar riesgos y crear alertas'}
          </button>
          <button type="button" className={botonn} onClick={exportarVista} disabled={!filtrados.length}>Exportar vista (CSV)</button>
          <button type="button" className={botonn} onClick={exportarAlertas} disabled={!alertasFiltradas.length}>Exportar alertas (CSV)</button>
        </div>
        <p className="text-xs text-slate-500">La evaluación se ejecuta solo al solicitarla. Los niveles son condiciones ambientales, no diagnósticos confirmados.</p>
      </section>

      {cargando && <p role="status">Cargando la vista general…</p>}
      {!cargando && !dispositivos.length && !error && (
        <p className={card}>No hay estaciones registradas. Cree una en la pestaña «Dispositivos».</p>
      )}

      {!cargando && dispositivos.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-3">
          {/* ── Mapa ───────────────────────────────────────────────────── */}
          <section className={`${card} lg:col-span-1`} aria-label="Mapa de estaciones">
            <h2 className="font-bold">Mapa de estaciones</h2>
            {mapa.puntos.length ? (
              <>
                <svg viewBox="0 0 100 62" className="mt-2 h-56 w-full rounded-lg border border-slate-200 bg-slate-50" role="img" aria-label="Distribución geográfica de las estaciones">
                  <rect x="0" y="0" width="100" height="62" fill="#f8fafc" />
                  {[20, 40, 60, 80].map((x) => <line key={`v${x}`} x1={x} y1="0" x2={x} y2="62" stroke="#e2e8f0" strokeWidth="0.3" />)}
                  {[15, 30, 45].map((y) => <line key={`h${y}`} x1="0" y1={y} x2="100" y2={y} stroke="#e2e8f0" strokeWidth="0.3" />)}
                  {mapa.puntos.map((p) => (
                    <g key={p.id}>
                      <circle cx={2 + p.x * 96} cy={2 + p.y * 58} r="3.2" fill={PUNTO_NIVEL[p.nivel] || PUNTO_NIVEL.sin_datos} stroke="#fff" strokeWidth="0.8">
                        <title>{`${p.nombre} · ${p.fundo} · ${ETIQUETA_NIVEL[p.nivel] || 'Sin datos'}`}</title>
                      </circle>
                      <text x={2 + p.x * 96} y={2 + p.y * 58 - 4.5} fontSize="3.2" textAnchor="middle" fill="#334155">{p.nombre}</text>
                    </g>
                  ))}
                </svg>
                <p className="mt-2 text-xs text-slate-500">
                  Latitud {fmt(mapa.rango?.latMin, '°')} a {fmt(mapa.rango?.latMax, '°')} ·
                  Longitud {fmt(mapa.rango?.lonMin, '°')} a {fmt(mapa.rango?.lonMax, '°')}
                </p>
              </>
            ) : <p className="mt-2 text-sm text-slate-500">Ninguna estación de la vista tiene coordenadas GPS. {mapa.sinGps.length ? `${mapa.sinGps.length} sin coordenadas.` : ''}</p>}
            {mapa.sinGps.length > 0 && (
              <p className="mt-2 text-xs text-slate-500">Sin GPS: {mapa.sinGps.map((d) => d.nombre).join(', ')}</p>
            )}
            <ul className="mt-3 flex flex-wrap gap-2 text-xs">
              {['bajo', 'moderado', 'alto', 'critico', 'sin_datos'].map((n) => (
                <li key={n} className="flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: PUNTO_NIVEL[n] }} />
                  {ETIQUETA_NIVEL[n] || 'Sin datos suficientes'}
                </li>
              ))}
            </ul>
          </section>

          {/* ── Tabla de estado ────────────────────────────────────────── */}
          <section className={`${card} lg:col-span-2 overflow-x-auto`} aria-label="Estado de sectores">
            <h2 className="font-bold">Estado de sectores ({filtrados.length})</h2>
            <table className="mt-2 w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase text-slate-500">
                  <th className="py-1 pr-2">Dispositivo</th><th className="py-1 pr-2">Fundo / sector</th>
                  <th className="py-1 pr-2">Riesgo</th><th className="py-1 pr-2">Conexión</th>
                  <th className="py-1 pr-2">Batería</th><th className="py-1 pr-2">Última lectura</th>
                </tr>
              </thead>
              <tbody>
                {filtrados.map((e) => (
                  <tr key={e.id} className="border-b border-slate-100 align-top">
                    <td className="py-2 pr-2 font-semibold">{e.nombre}</td>
                    <td className="py-2 pr-2">{e.fundo}<span className="block text-xs text-slate-500">{e.sector}</span></td>
                    <td className="py-2 pr-2"><CHIP nivel={e.nivel} /><span className="block text-xs text-slate-500">{e.alertasPendientes} alerta(s)</span></td>
                    <td className="py-2 pr-2">{e.conexion === 'conectado' ? 'Conectado' : e.conexion === 'sin_reporte' ? 'Sin reporte' : e.conexion === 'desconectado' ? 'Desconectado' : 'Sin datos'}<span className="block text-xs text-slate-500">{e.antiguedad_min != null ? `hace ${e.antiguedad_min} min` : SIN_DATO}</span></td>
                    <td className="py-2 pr-2">{e.bateria === 'ok' ? 'OK' : e.bateria === 'baja' ? 'Baja' : e.bateria === 'critica' ? 'Crítica' : SIN_DATO}<span className="block text-xs text-slate-500">{fmt(e.bateria_v, 'V')}</span></td>
                    <td className="py-2 pr-2 text-xs">{fmtFecha(e.ultimaFecha)}</td>
                  </tr>
                ))}
                {!filtrados.length && <tr><td colSpan="6" className="py-3 text-slate-500">Ningún dispositivo coincide con los filtros.</td></tr>}
              </tbody>
            </table>
          </section>
        </div>
      )}

      {!cargando && filtrados.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          {/* ── Gráfico ────────────────────────────────────────────────── */}
          <section className={card} aria-label="Gráfico de lecturas">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold">Lecturas · {grafico?.nombre}</h2>
              <span className="text-xs text-slate-500">{serieGrafico.length} muestra(s) · {horas === 24 ? '24 h' : `${horas / 24} d`}</span>
            </div>
            {serieGrafico.length ? (
              <div className="mt-2 h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={serieGrafico.map((x) => ({ ...x, hora: new Date(x.fecha).toLocaleString('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) }))}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="hora" minTickGap={50} tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Line dot={false} connectNulls={false} dataKey="temperatura_aire" name="Aire °C" stroke="#e11d48" />
                    <Line dot={false} connectNulls={false} dataKey="humedad_relativa" name="Aire % HR" stroke="#2563eb" />
                    <Line dot={false} connectNulls={false} dataKey="humedad_suelo" name="Suelo % (relativa)" stroke="#059669" />
                    <Line dot={false} connectNulls={false} dataKey="temperatura_foliar" name="Folio °C" stroke="#7c3aed" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : <p className="mt-2 text-sm text-slate-500">Sin lecturas en el período seleccionado.</p>}
          </section>

          {/* ── Recomendaciones ────────────────────────────────────────── */}
          <section className={card} aria-label="Recomendaciones">
            <h2 className="font-bold">Recomendaciones preventivas ({sugerencias.length})</h2>
            {!sugerencias.length && <p className="mt-2 text-sm text-slate-500">Sin condiciones de riesgo activas en la vista filtrada.</p>}
            <ul className="mt-2 space-y-3">
              {sugerencias.slice(0, 6).map((s, i) => (
                <li key={`${s.dispositivo}-${s.riesgo}-${i}`} className="border-l-4 border-emerald-600 pl-3">
                  <p className="text-sm"><strong>{s.riesgo}</strong> · <CHIP nivel={s.nivel} /> <span className="text-xs text-slate-500">{s.dispositivo} · {s.fundo} / {s.sector}</span></p>
                  <p className="text-sm text-slate-600">{s.explicacion}</p>
                  <p className="text-sm font-medium text-emerald-800">{s.accion}</p>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-slate-500">Recomendaciones preventivas basadas en reglas configurables. No incluyen productos ni dosis: eso lo define su agrónomo.</p>
          </section>
        </div>
      )}

      {!cargando && (
        <div className="grid gap-4 lg:grid-cols-2">
          {/* ── Alertas ────────────────────────────────────────────────── */}
          <section className={card} aria-label="Alertas">
            <div className="flex items-center justify-between">
              <h2 className="font-bold">Alertas recientes ({alertasFiltradas.length})</h2>
              <button type="button" className="text-xs underline" onClick={exportarAlertas} disabled={!alertasFiltradas.length}>Exportar</button>
            </div>
            {!alertasFiltradas.length && <p className="mt-2 text-sm text-slate-500">Sin alertas registradas. Use «Evaluar riesgos y crear alertas».</p>}
            <ul className="mt-2 space-y-3">
              {alertasFiltradas.slice(0, 8).map((a) => {
                const exp = a.explicacion && typeof a.explicacion === 'object' ? a.explicacion : {};
                return (
                  <li key={a.id} className="border-t pt-2 text-sm">
                    <p className="flex flex-wrap items-center gap-2">
                      <CHIP nivel={a.nivel || 'sin_datos'} />
                      <strong>{a.riesgo || a.estado}</strong>
                      <span className="text-xs text-slate-500">{fmtFecha(a.fecha || a.created_at)}</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{a.validacion || 'pendiente'}</span>
                      {a.origen === 'simulador' || a.mensaje?.includes('SIMULACIÓN') ? <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-800">simulación</span> : null}
                    </p>
                    <p className="text-slate-600">{a.mensaje}</p>
                    {Array.isArray(exp.factores) && exp.factores.length > 0 && (
                      <ul className="mt-1 list-inside list-disc text-xs text-slate-500">
                        {exp.factores.map((f, i) => <li key={i}>{f.variable}: {f.valor ?? SIN_DATO} ({f.operador || ''} {f.umbral ?? ''})</li>)}
                      </ul>
                    )}
                    {a.accion && <p className="mt-1 text-xs font-medium text-emerald-800">Acción: {a.accion}</p>}
                  </li>
                );
              })}
            </ul>
          </section>

          {/* ── WhatsApp ───────────────────────────────────────────────── */}
          <section className={card} aria-label="Historial de WhatsApp">
            <h2 className="font-bold">WhatsApp · historial ({histWhats.total})</h2>
            <div className="mt-2 grid grid-cols-4 gap-2 text-center text-sm">
              <div className="rounded-lg bg-slate-50 p-2"><p className="text-lg font-bold">{histWhats.enviados}</p><p className="text-xs text-slate-500">enviados</p></div>
              <div className="rounded-lg bg-slate-50 p-2"><p className="text-lg font-bold">{histWhats.simulados}</p><p className="text-xs text-slate-500">simulados</p></div>
              <div className="rounded-lg bg-slate-50 p-2"><p className="text-lg font-bold">{histWhats.errores}</p><p className="text-xs text-slate-500">errores</p></div>
              <div className="rounded-lg bg-slate-50 p-2"><p className="text-lg font-bold">{histWhats.pendientes}</p><p className="text-xs text-slate-500">pendientes</p></div>
            </div>
            <ul className="mt-3 space-y-2 text-sm">
              {histWhats.ultimos.map((m) => (
                <li key={m.id} className="border-t pt-2">
                  <span className="font-semibold">{m.tipo}</span> → {m.destinatario}
                  <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs">{m.estado}</span>
                  <span className="block text-xs text-slate-500">{fmtFecha(m.created_at)}{m.ultimo_error ? ` · ${m.ultimo_error}` : ''}</span>
                </li>
              ))}
              {!histWhats.ultimos.length && <li className="text-slate-500">Sin mensajes registrados.</li>}
            </ul>
            <p className="mt-3 text-xs text-slate-500">
              Sin credenciales de Meta los envíos quedan en modo simulación: se registran con estado «simulado» y no se entrega nada.
            </p>
          </section>
        </div>
      )}
    </main>
  );
}
