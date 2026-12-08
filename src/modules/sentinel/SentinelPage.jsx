import React, { useEffect, useMemo, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuth } from '../../lib/AuthContext';
import { supabase } from '../../lib/supabase';
import { llamarIaGestion } from '../../lib/agrotrackIa';
import { datosDemo, evaluarSentinel, minutosFoliar, REGLAS_INICIALES } from '../../lib/sentinel';
import SentinelDashboard from './SentinelDashboard';
import PanelAgronomico from './PanelAgronomico';

const TABS = ['Vista general', 'Monitoreo', 'Historial', 'Alertas IA', 'Dispositivos', 'Panel agrónomo'];
const card = 'rounded-2xl border border-slate-200 bg-white p-4 shadow-sm';
const input = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
const button = 'rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
const etiqueta = (s) => ({ normal: 'Normal', vigilancia: 'Vigilancia', inspeccion_recomendada: 'Inspección recomendada', datos_insuficientes: 'Datos insuficientes' }[s]);
const fmt = (v, unidad = '') => v == null ? 'Sin dato' : `${v} ${unidad}`.trim();

export default function SentinelPage() {
  const { empresa_activa_id: empresa } = useAuth();
  const [tab, setTab] = useState(TABS[0]);
  const [dispositivos, setDispositivos] = useState([]);
  const [seleccion, setSeleccion] = useState('');
  const [dias, setDias] = useState(1);
  const [lecturas, setLecturas] = useState([]);
  const [observaciones, setObservaciones] = useState([]);
  const [alertas, setAlertas] = useState([]);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  const [token, setToken] = useState(null);
  const [ia, setIa] = useState('');
  const [procesando, setProcesando] = useState(false);
  const [reglas, setReglas] = useState(REGLAS_INICIALES);
  const [form, setForm] = useState({ identificador: '', nombre: '', sector: '', variedad: '', plantas: '0', fecha_instalacion: new Date().toISOString().slice(0, 10), simulado: false });
  const [obs, setObs] = useState({ fecha: new Date().toISOString().slice(0, 10), sintomas: false, texto: '' });
  const [fotos, setFotos] = useState([]);
  const [version, setVersion] = useState(0);
  const dispositivo = dispositivos.find((d) => d.id === seleccion);

  useEffect(() => { setToken(null); }, [empresa]);

  useEffect(() => {
    let vivo = true;
    setDispositivos([]); setSeleccion(''); setLecturas([]); setObservaciones([]); setIa('');
    if (!empresa) return () => { vivo = false; };
    supabase.from('sentinel_dispositivos').select('id,empresa_id,identificador,nombre,sector,variedad,plantas,fecha_instalacion,simulado,reglas')
      .eq('empresa_id', empresa).order('created_at').then(({ data, error: e }) => {
        if (!vivo) return;
        if (e) setError(`No se pudieron cargar estaciones: ${e.message}`);
        else { setError(''); setDispositivos(data || []); setSeleccion((data || [])[0]?.id || ''); }
      });
    return () => { vivo = false; };
  }, [empresa, version]);

  useEffect(() => {
    let vivo = true;
    setLecturas([]); setObservaciones([]); setAlertas([]); setIa('');
    setReglas({ ...REGLAS_INICIALES, ...(dispositivo?.reglas || {}) });
    if (!dispositivo) return () => { vivo = false; };
    const cargar = async () => {
      setCargando(true); setError('');
      try {
        let filas = [];
        if (dispositivo.simulado) filas = datosDemo().filter((x) => Date.parse(x.fecha) >= Date.now() - dias * 86400000);
        else {
          for (let desde = 0; desde < 6000; desde += 500) {
            const { data, error: e } = await supabase.from('sentinel_mediciones')
              .select('fecha,temperatura_aire,humedad_relativa,humedad_suelo,suelo_tipo,temperatura_suelo,foliar_mojado,bateria_v')
              .eq('empresa_id', empresa).eq('dispositivo_id', dispositivo.id)
              .gte('fecha', new Date(Date.now() - dias * 86400000).toISOString())
              .order('fecha', { ascending: false }).order('id', { ascending: false }).range(desde, desde + 499);
            if (e) throw e;
            filas.push(...data);
            if (data.length < 500) break;
            if (desde === 5500) throw new Error('Demasiadas mediciones para mostrar el rango completo.');
          }
        }
        const { data: o, error: e } = await supabase.from('sentinel_observaciones').select('*')
          .eq('empresa_id', empresa).eq('dispositivo_id', dispositivo.id).order('fecha', { ascending: false }).limit(100);
        if (e) throw e;
        const { data: a, error: e4 } = await supabase.from('sentinel_alertas').select('*')
          .eq('empresa_id', empresa).eq('dispositivo_id', dispositivo.id).order('fecha', { ascending: false }).limit(100);
        if (e4) throw e4;
        if (vivo) { setLecturas(filas.sort((a, b) => Date.parse(a.fecha) - Date.parse(b.fecha))); setObservaciones(o || []); setAlertas(a || []); }
      } catch (e) { if (vivo) setError(e.message || 'No se pudieron consultar las mediciones.'); }
      finally { if (vivo) setCargando(false); }
    };
    cargar();
    return () => { vivo = false; };
  }, [empresa, seleccion, dias, dispositivo?.id, version]);

  const ultima = lecturas.at(-1);
  const analisis = useMemo(() => evaluarSentinel(lecturas, reglas), [lecturas, reglas]);
  const enLinea = ultima && Date.now() - Date.parse(ultima.fecha) <= 30 * 60000;
  const foliar = minutosFoliar(lecturas.filter((x) => Date.parse(x.fecha) >= Date.now() - 86400000));
  const guardar = async (e) => {
    e.preventDefault(); setError(''); setToken(null);
    const { data, error: err } = await supabase.rpc('sentinel_registrar', {
      p_empresa: empresa, p_identificador: form.identificador, p_nombre: form.nombre, p_sector: form.sector,
      p_variedad: form.variedad, p_plantas: Number(form.plantas), p_fecha: form.fecha_instalacion, p_simulado: form.simulado,
    });
    if (err) { setError(err.message); return; }
    if (data?.token) setToken({ id: data.id, valor: data.token });
    setForm({ ...form, identificador: '', nombre: '' }); setVersion((v) => v + 1);
  };
  const guardarReglas = async () => {
    const values = Object.values(reglas);
    if (values.some((v) => v === '' || !Number.isFinite(Number(v))) || reglas.temperatura_baja >= reglas.temperatura_alta
      || reglas.humedad_alta < 0 || reglas.humedad_alta > 100 || reglas.humedad_suelo_baja < 0 || reglas.humedad_suelo_baja > 100) {
      setError('Revise los umbrales: valores numéricos, porcentajes entre 0 y 100 y temperatura baja menor a la alta.'); return;
    }
    const { error: e } = await supabase.from('sentinel_dispositivos').update({ reglas }).eq('id', dispositivo.id).eq('empresa_id', empresa);
    if (e) setError(e.message); else setError('Reglas guardadas. Son umbrales provisionales, no diagnóstico.');
  };
  const interpretar = async () => {
    if (!lecturas.length) return;
    setProcesando(true); setError('');
    try {
      const resumen = Object.fromEntries(['temperatura_aire','humedad_relativa','humedad_suelo','temperatura_suelo'].map((k) => {
        const valores = lecturas.map((x) => x[k]).filter((v) => typeof v === 'number' && Number.isFinite(v));
        return [k, valores.length ? { minimo: Math.min(...valores), maximo: Math.max(...valores), promedio: +(valores.reduce((a,b) => a+b,0)/valores.length).toFixed(1), muestras: valores.length } : null];
      }));
      const contexto = `Sentinel AI palta. ${dispositivo.simulado ? 'DATOS SIMULADOS.' : 'Datos de sensores.'} Rango solicitado: ${dias} días. Estado por reglas: ${etiqueta(analisis.estado)}. Motivos: ${analisis.motivos.join(' ')}. Tipos de suelo: ${[...new Set(lecturas.map((x) => x.suelo_tipo).filter(Boolean))].join(', ')}. Resumen: ${JSON.stringify(resumen)}.`;
      const resultado = await llamarIaGestion({ modo: 'sentinel', contexto });
      if (!resultado.texto) throw new Error('La IA no devolvió una interpretación.');
      setIa(resultado.texto);
    } catch (e) { setError(e.message || 'IA no disponible; las reglas siguen visibles.'); }
    finally { setProcesando(false); }
  };
  const registrarAlerta = async () => {
    if (!['vigilancia', 'inspeccion_recomendada'].includes(analisis.estado)) return;
    const { error: e } = await supabase.from('sentinel_alertas').insert({
      empresa_id: empresa, dispositivo_id: dispositivo.id, estado: analisis.estado,
      mensaje: `${dispositivo.simulado ? '[SIMULACIÓN] ' : ''}${analisis.motivos.join(' ')}`,
    });
    if (e) setError(e.message); else setVersion((v) => v + 1);
  };
  const guardarInspeccion = async (e) => {
    e.preventDefault(); setError('');
    if (fotos.length > 3 || fotos.some((f) => f.size > 5242880 || !['image/jpeg', 'image/png', 'image/webp'].includes(f.type))) {
      setError('Máximo tres fotografías JPEG, PNG o WebP de 5 MB cada una.'); return;
    }
    try {
      const rutas = [];
      for (const f of fotos) {
        const ruta = `${empresa}/${dispositivo.id}/${crypto.randomUUID()}.${f.type.split('/')[1]}`;
        const { error: e2 } = await supabase.storage.from('sentinel-fotos').upload(ruta, f, { contentType: f.type });
        if (e2) throw e2;
        rutas.push(ruta);
      }
      const { error: e3 } = await supabase.from('sentinel_observaciones').insert({
        empresa_id: empresa, dispositivo_id: dispositivo.id, fecha: obs.fecha, sintomas: obs.sintomas, observaciones: obs.texto, fotos: rutas,
      });
      if (e3) throw e3;
      setFotos([]); setObs({ ...obs, texto: '' }); setVersion((v) => v + 1);
    } catch (e2) { setError(`No se guardó la inspección: ${e2.message}. Las fotos ya subidas podrían requerir limpieza.`); }
  };

  return <main className="mx-auto max-w-6xl space-y-4 p-4 pb-8">
    <header className="rounded-2xl bg-forest p-5 text-white"><h1 className="text-2xl font-bold">Sentinel AI</h1><p className="text-sm">Monitoreo ambiental preventivo para palta · No diagnostica Lasiodiplodia.</p></header>
    <nav aria-label="Secciones Sentinel AI" className="flex flex-wrap gap-2">{TABS.map((t) => <button key={t} type="button" onClick={() => setTab(t)} aria-current={tab === t ? 'page' : undefined} className={tab === t ? button : 'rounded-lg border bg-white px-4 py-2 text-sm'}>{t}</button>)}</nav>
    {error && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{error}</p>}
    {token && <section className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm"><strong>Guarde esta credencial ahora: no se volverá a mostrar.</strong><p>ID: <code className="break-all">{token.id}</code></p><p>Token: <code className="break-all">{token.valor}</code></p><button onClick={() => setToken(null)} className="underline">Cerrar</button></section>}
    {dispositivos.length > 0 && <label className="block text-sm font-semibold">Estación<select className={`${input} mt-1`} value={seleccion} onChange={(e) => setSeleccion(e.target.value)}>{dispositivos.map((d) => <option key={d.id} value={d.id}>{d.nombre} · {d.identificador}{d.simulado ? ' · DEMOSTRACIÓN' : ''}</option>)}</select></label>}
    {dispositivo?.simulado && <p role="status" className="rounded-lg bg-amber-100 p-3 text-sm font-bold text-amber-900">DEMOSTRACIÓN: lecturas ficticias generadas localmente. No representan una estación real.</p>}
    {cargando && <p role="status">Cargando…</p>}
    {tab === 'Vista general' && <SentinelDashboard empresa={empresa} />}
    {tab === 'Panel agrónomo' && <PanelAgronomico empresa={empresa} />}
    {tab === 'Dispositivos' && <section className={`${card} space-y-4`}><h2 className="font-bold">Registrar estación</h2><form onSubmit={guardar} className="grid gap-3 sm:grid-cols-2">
      {[['identificador','Identificador'],['nombre','Nombre'],['sector','Fundo o sector'],['variedad','Variedad de palta'],['plantas','Número estimado de plantas'],['fecha_instalacion','Fecha de instalación']].map(([k,l]) => <label key={k} className="text-sm">{l}<input required className={`${input} mt-1`} type={k === 'plantas' ? 'number' : k === 'fecha_instalacion' ? 'date' : 'text'} min={k === 'plantas' ? '0' : undefined} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></label>)}
      <label className="text-sm"><input type="checkbox" checked={form.simulado} onChange={(e) => setForm({ ...form, simulado: e.target.checked })} /> Crear estación de demostración</label><button className={button}>Registrar</button>
    </form><p className="text-xs text-slate-500">Las estaciones reales reciben una credencial individual. El estado de conexión se determina por la última medición.</p></section>}
    {!dispositivo && ['Monitoreo', 'Historial', 'Alertas IA'].includes(tab) && <p className={card}>Registre una estación en «Dispositivos» para comenzar.</p>}
    {dispositivo && tab === 'Monitoreo' && <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {[['Temperatura ambiental', fmt(ultima?.temperatura_aire, '°C')], ['Humedad relativa', fmt(ultima?.humedad_relativa, '%')], [ultima?.suelo_tipo === 'volumetrica_calibrada' ? 'Suelo volumétrica calibrada' : 'Suelo relativa (no volumétrica)', fmt(ultima?.humedad_suelo, '%')], ['Temperatura del suelo', fmt(ultima?.temperatura_suelo, '°C')], ['Mojado foliar observado (24 h)', foliar == null ? 'Sin dato' : `${foliar} min`], ['Batería', fmt(ultima?.bateria_v, 'V')], ['Conexión', dispositivo.simulado ? 'Simulada' : ultima ? (enLinea ? 'Conectado' : 'Sin reporte reciente') : 'Sin dato'], ['Última actualización', ultima ? new Date(ultima.fecha).toLocaleString('es-PE', { timeZone: 'America/Lima' }) : 'Sin dato']].map(([k,v]) => <article key={k} className={card}><h2 className="text-sm text-slate-500">{k}</h2><p className="mt-2 text-xl font-bold">{v}</p></article>)}
      <p className="sm:col-span-2 lg:col-span-4 text-xs text-slate-500">Mojado foliar: suma intervalos de hasta 15 min con dos lecturas mojadas; no incluye períodos sin datos.</p>
    </section>}
    {dispositivo && tab === 'Historial' && <section className={`${card} space-y-4`}><div className="flex gap-2">{[[1,'Últimas 24 horas'],[7,'Últimos 7 días'],[30,'Últimos 30 días']].map(([n,l]) => <button key={n} onClick={() => setDias(n)} className={dias === n ? button : 'rounded-lg border px-3 py-2 text-sm'}>{l}</button>)}</div>
      {!lecturas.length ? <p>Sin mediciones para el rango.</p> : <div className="h-80"><ResponsiveContainer width="100%" height="100%"><LineChart data={lecturas.map((x) => ({ ...x, hora: new Date(x.fecha).toLocaleString('es-PE', { timeZone: 'America/Lima', day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' }) }))}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="hora" minTickGap={50} /><YAxis /><Tooltip /><Legend /><Line dot={false} connectNulls={false} dataKey="temperatura_aire" name="Aire °C" stroke="#e11d48" /><Line dot={false} connectNulls={false} dataKey="humedad_relativa" name="Aire % HR" stroke="#2563eb" /><Line dot={false} connectNulls={false} dataKey="humedad_suelo" name="Suelo % (ver calibración)" stroke="#059669" /><Line dot={false} connectNulls={false} dataKey="temperatura_suelo" name="Suelo °C" stroke="#d97706" /></LineChart></ResponsiveContainer></div>}
      <p className="text-xs text-slate-500">Las muestras sin datos no se interpolan. Los porcentajes de suelo relativos no equivalen a contenido volumétrico.</p></section>}
    {dispositivo && tab === 'Alertas IA' && <div className="space-y-4">
      <section className={`${card} space-y-3`}><h2 className="font-bold">Estado ambiental: {etiqueta(analisis.estado)}</h2><p className="text-sm">{analisis.motivos.join(' ') || 'Sin reglas activadas en la lectura reciente.'}</p><p className="text-xs text-slate-500">Umbrales orientativos configurables, no validados para predicción de Lasiodiplodia. Inspeccione las plantas antes de tomar decisiones.</p>
        <div className="grid gap-2 sm:grid-cols-2">{Object.entries(reglas).map(([k,v]) => <label key={k} className="text-sm">{k.replaceAll('_',' ')}<input className={input} type="number" step="0.1" value={v} onChange={(e) => setReglas({ ...reglas, [k]: e.target.value === '' ? '' : Number(e.target.value) })} /></label>)}</div><button type="button" className={button} onClick={guardarReglas}>Guardar umbrales</button>{' '}<button type="button" className={button} disabled={procesando || !lecturas.length} onClick={interpretar}>{procesando ? 'Analizando…' : 'Interpretar con IA'}</button>{' '}<button type="button" className={button} disabled={!['vigilancia','inspeccion_recomendada'].includes(analisis.estado)} onClick={registrarAlerta}>Registrar alerta</button>{ia && <p className="whitespace-pre-wrap text-sm">{ia}</p>}
        {alertas.map((a) => <p key={a.id} className="border-t pt-2 text-sm">{new Date(a.fecha).toLocaleString('es-PE', { timeZone: 'America/Lima' })} · {etiqueta(a.estado)} · {a.mensaje}</p>)}
      </section>
      <section className={`${card} space-y-3`}><h2 className="font-bold">Registrar inspección fitopatológica</h2><form onSubmit={guardarInspeccion} className="space-y-3"><label className="block text-sm">Fecha<input className={input} type="date" required value={obs.fecha} onChange={(e) => setObs({ ...obs, fecha: e.target.value })} /></label><label className="block text-sm"><input type="checkbox" checked={obs.sintomas} onChange={(e) => setObs({ ...obs, sintomas: e.target.checked })} /> Se observaron síntomas</label><label className="block text-sm">Observaciones<textarea className={input} value={obs.texto} onChange={(e) => setObs({ ...obs, texto: e.target.value })} /></label><label className="block text-sm">Fotografías (máximo 3)<input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => setFotos([...e.target.files])} /></label><button className={button}>Guardar inspección</button></form>
        {observaciones.map((o) => <article key={o.id} className="border-t pt-2 text-sm"><strong>{o.fecha} · {o.sintomas ? 'Síntomas observados' : 'Sin síntomas reportados'}</strong><p>{o.observaciones}</p>{(o.fotos || []).map((ruta) => <button className="mr-2 underline" type="button" key={ruta} onClick={async () => { const { data, error: e2 } = await supabase.storage.from('sentinel-fotos').createSignedUrl(ruta, 60); if (e2) setError(e2.message); else window.open(data.signedUrl, '_blank', 'noopener,noreferrer'); }}>Ver fotografía</button>)}</article>)}
      </section></div>}
  </main>;
}
