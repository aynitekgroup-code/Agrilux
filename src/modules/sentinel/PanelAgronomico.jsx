import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/AuthContext';
import {
  RIESGOS, REGLAS_POR_DEFECTO, ETIQUETA_NIVEL, NIVELES,
} from '../../../supabase/functions/sentinel-whatsapp/riesgos.js';
import {
  metricasAlertas, historialReglas, puedeConfigurar, validarRegla, fmtFecha, SIN_DATO,
} from '../../lib/sentinelV2';

const card = 'rounded-2xl border border-slate-200 bg-white p-4 shadow-sm';
const input = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
const boton = 'rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
const botonn = 'rounded-lg border bg-white px-3 py-2 text-sm disabled:opacity-50';
const CHIP_COLOR = {
  bajo: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  moderado: 'bg-amber-100 text-amber-800 border-amber-300',
  alto: 'bg-orange-100 text-orange-800 border-orange-300',
  critico: 'bg-red-100 text-red-800 border-red-300',
};
const CHIP = ({ nivel, children }) => (
  <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-semibold ${CHIP_COLOR[nivel] || 'bg-slate-100 text-slate-600 border-slate-300'}`}>
    {children || ETIQUETA_NIVEL[nivel] || 'Sin datos suficientes'}
  </span>
);

const ESTADO_REGLA = { borrador: 'Borrador', aprobada: 'Aprobada', rechazada: 'Rechazada' };
const ESTADO_ALERTA = { pendiente: 'Pendiente', confirmada: 'Confirmada', descartada: 'Descartada' };

/**
 * Panel agronómico para el ing. Benjamín Rey: reglas versionadas y
 * aprobables, validación/descarte de alertas, métricas de precisión y
 * auditoría. No modifica código para actualizar conocimiento agronómico.
 */
export default function PanelAgronomico({ empresa }) {
  const { user, empresas_disponibles } = useAuth();
  const rol = empresas_disponibles?.find((e) => e.id === empresa)?.rol;
  const puede = puedeConfigurar(rol);
  const autor = user?.email || user?.id || '—';

  const [reglas, setReglas] = useState([]);
  const [alertas, setAlertas] = useState([]);
  const [destinatarios, setDestinatarios] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [claveEditando, setClaveEditando] = useState('antracnosis');
  const [parametros, setParametros] = useState({});
  const [dest, setDest] = useState({ nombre: '', telefono: '', fundo: '', sector: '', consentimiento: false });

  const cargar = async () => {
    if (!empresa) return;
    setCargando(true); setError('');
    try {
      const [r, a, d] = await Promise.all([
        supabase.from('sentinel_reglas').select('*').eq('empresa_id', empresa).order('created_at', { ascending: false }),
        supabase.from('sentinel_alertas').select('*').eq('empresa_id', empresa).order('created_at', { ascending: false }).limit(200),
        supabase.from('sentinel_destinatarios').select('*').eq('empresa_id', empresa).order('created_at', { ascending: false }),
      ]);
      if (r.error) throw r.error;
      if (a.error) throw a.error;
      if (d.error) throw d.error;
      setReglas(r.data || []); setAlertas(a.data || []); setDestinatarios(d.data || []);
    } catch (e) {
      setError(e.message || 'No se pudo cargar el panel.');
    } finally { setCargando(false); }
  };
  useEffect(() => { cargar(); /* eslint-disable-next-line */ }, [empresa]);

  // Parámetros del formulario: defecto → última versión guardada de la clave.
  useEffect(() => {
    const ultima = historialReglas(reglas, claveEditando)[0];
    setParametros({ ...(REGLAS_POR_DEFECTO[claveEditando] || {}), ...(ultima?.parametros || {}) });
  }, [claveEditando, reglas]);

  const metricas = useMemo(() => metricasAlertas(alertas), [alertas]);
  const pendientes = useMemo(() => alertas.filter((a) => (a.validacion || 'pendiente') === 'pendiente'), [alertas]);
  const versiones = useMemo(() => historialReglas(reglas), [reglas]);

  const metaRiesgo = (clave) => RIESGOS.find((r) => r.clave === clave);

  const guardarRegla = async (estado) => {
    setError(''); setAviso('');
    const v = validarRegla(parametros);
    if (!v.valido) { setError(v.errores.join(' ')); return; }
    const ultima = historialReglas(reglas, claveEditando)[0];
    const { error: e } = await supabase.from('sentinel_reglas').insert({
      empresa_id: empresa, clave: claveEditando,
      nombre: metaRiesgo(claveEditando)?.nombre || claveEditando,
      parametros, recomendacion: metaRiesgo(claveEditando)?.accion || '',
      version: (ultima?.version || 0) + 1, estado,
      creada_por: autor,
      ...(estado === 'aprobada' ? { aprobada_por: autor, aprobada_en: new Date().toISOString() } : {}),
    });
    if (e) setError(e.message);
    else { setAviso(`Regla «${metaRiesgo(claveEditando)?.nombre || claveEditando}» guardada como ${ESTADO_REGLA[estado].toLowerCase()} (v${(ultima?.version || 0) + 1}).`); cargar(); }
  };

  const cambiarEstadoRegla = async (id, estado) => {
    setError(''); setAviso('');
    const { error: e } = await supabase.from('sentinel_reglas').update({
      estado, aprobada_por: autor, aprobada_en: new Date().toISOString(),
    }).eq('id', id).eq('empresa_id', empresa);
    if (e) setError(e.message);
    else { setAviso(`Regla marcada como ${ESTADO_REGLA[estado].toLowerCase()}.`); cargar(); }
  };

  const validarAlerta = async (alerta, validacion) => {
    setError(''); setAviso('');
    const { error: e } = await supabase.from('sentinel_alertas').update({
      validacion, validada_por: autor, validada_en: new Date().toISOString(),
      falsa_alarma: validacion === 'descartada',
    }).eq('id', alerta.id).eq('empresa_id', empresa);
    if (e) setError(e.message);
    else { setAviso(`Alerta ${ESTADO_ALERTA[validacion].toLowerCase()}. Queda en el historial con su autor y fecha.`); cargar(); }
  };

  const guardarDestinatario = async (e) => {
    e.preventDefault(); setError(''); setAviso('');
    if (!dest.consentimiento) { setError('Debe confirmar que la persona acepta recibir mensajes de Agrilux (consentimiento).'); return; }
    if (!/^\+?[0-9]{8,15}$/.test(dest.telefono)) { setError('Teléfono inválido: use dígitos con código de país, p. ej. +51999888777.'); return; }
    const { error: err } = await supabase.from('sentinel_destinatarios').insert({
      empresa_id: empresa, nombre: dest.nombre, telefono: dest.telefono,
      fundo: dest.fundo || null, sector: dest.sector || null,
      canal: 'whatsapp', consentimiento: true, consentimiento_en: new Date().toISOString(), activo: true,
    });
    if (err) setError(err.message);
    else { setAviso('Destinatario registrado con consentimiento.'); setDest({ nombre: '', telefono: '', fundo: '', sector: '', consentimiento: false }); cargar(); }
  };

  const activarDestinatario = async (d, activo) => {
    const { error: e } = await supabase.from('sentinel_destinatarios').update({ activo }).eq('id', d.id).eq('empresa_id', empresa);
    if (e) setError(e.message); else cargar();
  };

  if (cargando) return <p role="status">Cargando el panel agronómico…</p>;

  return (
    <main className="space-y-4">
      {error && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{error}</p>}
      {aviso && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{aviso}</p>}
      {!puede && (
        <p className="rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm text-slate-700">
          Su rol (<strong>{rol || 'sin rol'}</strong>) tiene acceso de solo lectura. Para crear o aprobar reglas debe ser
          administrador o ingeniero de la empresa.
        </p>
      )}

      {/* ── Métricas ──────────────────────────────────────────────────── */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Métricas de alertas">
        <article className={card}><h2 className="text-sm text-slate-500">Alertas totales</h2><p className="mt-2 text-xl font-bold">{metricas.total}</p><p className="text-xs text-slate-500">{metricas.pendientes} pendientes</p></article>
        <article className={card}><h2 className="text-sm text-slate-500">Confirmadas</h2><p className="mt-2 text-xl font-bold">{metricas.confirmadas}</p><p className="text-xs text-slate-500">{metricas.descartadas} descartadas</p></article>
        <article className={card}><h2 className="text-sm text-slate-500">Falsas alarmas</h2><p className="mt-2 text-xl font-bold">{metricas.falsasAlarma}</p><p className="text-xs text-slate-500">marcadas al descartar</p></article>
        <article className={card}><h2 className="text-sm text-slate-500">Precisión histórica</h2><p className="mt-2 text-xl font-bold">{metricas.precision == null ? SIN_DATO : `${metricas.precision} %`}</p><p className="text-xs text-slate-500">{metricas.precisionVisible}</p></article>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* ── Reglas ──────────────────────────────────────────────────── */}
        <section className={card} aria-label="Reglas agronómicas">
          <h2 className="font-bold">Reglas agronómicas ({versiones.length} versión/es)</h2>
          <p className="text-xs text-slate-500">Umbrales provisionales aprobados por el agrónomo. Un cambio crea una nueva versión: nada se edita en silencio.</p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase text-slate-500">
                  <th className="py-1 pr-2">Riesgo</th><th className="py-1 pr-2">Versión</th>
                  <th className="py-1 pr-2">Estado</th><th className="py-1 pr-2">Parámetros</th><th className="py-1 pr-2">Auditoría</th>
                </tr>
              </thead>
              <tbody>
                {RIESGOS.map((r) => {
                  const ultima = historialReglas(reglas, r.clave)[0];
                  return (
                    <tr key={r.clave} className="border-b border-slate-100 align-top">
                      <td className="py-2 pr-2 font-semibold">{r.nombre}</td>
                      <td className="py-2 pr-2">{ultima ? `v${ultima.version}` : SIN_DATO}</td>
                      <td className="py-2 pr-2">
                        {ultima ? (
                          <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${ultima.estado === 'aprobada' ? 'bg-emerald-100 text-emerald-800' : ultima.estado === 'borrador' ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800'}`}>
                            {ESTADO_REGLA[ultima.estado] || ultima.estado}
                          </span>
                        ) : <span className="text-xs text-slate-500">Defecto (sin aprobar)</span>}
                      </td>
                      <td className="py-2 pr-2 text-xs">{Object.entries(ultima?.parametros || REGLAS_POR_DEFECTO[r.clave] || {}).map(([k, v]) => `${k}=${v}`).join(' · ')}</td>
                      <td className="py-2 pr-2 text-xs text-slate-500">{ultima ? `${ultima.creada_por || '—'}${ultima.aprobada_por ? ` · aprobada por ${ultima.aprobada_por}` : ''}${ultima.aprobada_en ? ` · ${fmtFecha(ultima.aprobada_en)}` : ''}` : SIN_DATO}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-4 rounded-xl border border-slate-200 p-3">
            <h3 className="text-sm font-bold">Crear nueva versión de una regla</h3>
            <label className="mt-2 block text-sm">Riesgo
              <select className={`${input} mt-1`} value={claveEditando} onChange={(e) => setClaveEditando(e.target.value)}>
                {RIESGOS.map((r) => <option key={r.clave} value={r.clave}>{r.nombre}</option>)}
              </select>
            </label>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {Object.entries(parametros).map(([k, v]) => (
                <label key={k} className="text-sm">{k.replaceAll('_', ' ')}
                  <input className={`${input} mt-1`} type="number" step="0.1" value={v}
                    onChange={(e) => setParametros({ ...parametros, [k]: e.target.value === '' ? '' : Number(e.target.value) })} />
                </label>
              ))}
            </div>
            <p className="mt-2 text-xs text-slate-500">Acción preventiva asociada: {metaRiesgo(claveEditando)?.accion || SIN_DATO}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={boton} disabled={!puede} onClick={() => guardarRegla('aprobada')}>Guardar y aprobar</button>
              <button type="button" className={botonn} disabled={!puede} onClick={() => guardarRegla('borrador')}>Guardar como borrador</button>
            </div>
          </div>
        </section>

        {/* ── Validación de alertas ───────────────────────────────────── */}
        <section className={card} aria-label="Validación de alertas">
          <h2 className="font-bold">Alertas por validar ({pendientes.length})</h2>
          <p className="text-xs text-slate-500">Confirmar o descartar queda registrado con su usuario y la fecha. Descartar marca falsa alarma.</p>
          <ul className="mt-3 space-y-3">
            {pendientes.slice(0, 12).map((a) => {
              const exp = a.explicacion && typeof a.explicacion === 'object' ? a.explicacion : {};
              return (
                <li key={a.id} className="border-t pt-2 text-sm">
                  <p className="flex flex-wrap items-center gap-2">
                    <CHIP nivel={a.nivel}>{a.nivel ? ETIQUETA_NIVEL[a.nivel] : SIN_DATO}</CHIP>
                    <strong>{a.riesgo || a.estado}</strong>
                    <span className="text-xs text-slate-500">{fmtFecha(a.fecha || a.created_at)}</span>
                    {a.mensaje?.includes('SIMULACIÓN') && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-800">simulación</span>}
                  </p>
                  <p className="text-slate-600">{a.mensaje}</p>
                  {Array.isArray(exp.factores) && exp.factores.length > 0 && (
                    <ul className="mt-1 list-inside list-disc text-xs text-slate-500">
                      {exp.factores.map((f, i) => <li key={i}>{f.variable}: {f.valor ?? SIN_DATO} ({f.operador || ''} {f.umbral ?? ''})</li>)}
                    </ul>
                  )}
                  {a.accion && <p className="mt-1 text-xs font-medium text-emerald-800">Acción: {a.accion}</p>}
                  <div className="mt-2 flex gap-2">
                    <button type="button" className={boton} disabled={!puede} onClick={() => validarAlerta(a, 'confirmada')}>Confirmar</button>
                    <button type="button" className={botonn} disabled={!puede} onClick={() => validarAlerta(a, 'descartada')}>Descartar (falsa alarma)</button>
                  </div>
                </li>
              );
            })}
            {!pendientes.length && <li className="text-sm text-slate-500">No hay alertas pendientes de validación.</li>}
          </ul>
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* ── Destinatarios ───────────────────────────────────────────── */}
        <section className={card} aria-label="Destinatarios de WhatsApp">
          <h2 className="font-bold">Destinatarios WhatsApp ({destinatarios.length})</h2>
          <p className="text-xs text-slate-500">Solo se envía a quien dio consentimiento. Puede filtrar por fundo y sector.</p>
          <ul className="mt-3 space-y-2 text-sm">
            {destinatarios.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-2 border-t pt-2">
                <span>
                  <strong>{d.nombre}</strong> · {d.telefono}
                  <span className="block text-xs text-slate-500">{d.fundo || 'Todos los fundos'}{d.sector ? ` / ${d.sector}` : ''} · consentimiento {d.consentimiento ? 'sí' : 'no'}{d.consentimiento_en ? ` (${fmtFecha(d.consentimiento_en)})` : ''}</span>
                </span>
                <button type="button" className="text-xs underline" disabled={!puede} onClick={() => activarDestinatario(d, !d.activo)}>
                  {d.activo ? 'Desactivar' : 'Activar'}
                </button>
              </li>
            ))}
            {!destinatarios.length && <li className="text-slate-500">Sin destinatarios registrados.</li>}
          </ul>
          <form onSubmit={guardarDestinatario} className="mt-4 grid gap-2 sm:grid-cols-2">
            <label className="text-sm">Nombre<input required className={`${input} mt-1`} value={dest.nombre} onChange={(e) => setDest({ ...dest, nombre: e.target.value })} /></label>
            <label className="text-sm">Teléfono<input required className={`${input} mt-1`} placeholder="+51999888777" value={dest.telefono} onChange={(e) => setDest({ ...dest, telefono: e.target.value })} /></label>
            <label className="text-sm">Fundo (opcional)<input className={`${input} mt-1`} value={dest.fundo} onChange={(e) => setDest({ ...dest, fundo: e.target.value })} /></label>
            <label className="text-sm">Sector (opcional)<input className={`${input} mt-1`} value={dest.sector} onChange={(e) => setDest({ ...dest, sector: e.target.value })} /></label>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" checked={dest.consentimiento} onChange={(e) => setDest({ ...dest, consentimiento: e.target.checked })} />
              Esta persona acepta recibir alertas y reportes de Agrilux por WhatsApp.
            </label>
            <div className="sm:col-span-2"><button className={boton} disabled={!puede}>Registrar destinatario</button></div>
          </form>
        </section>

        {/* ── Auditoría ───────────────────────────────────────────────── */}
        <section className={card} aria-label="Auditoría">
          <h2 className="font-bold">Auditoría</h2>
          <h3 className="mt-3 text-sm font-semibold">Versiones de reglas</h3>
          <ul className="mt-1 space-y-1 text-xs">
            {versiones.slice(0, 12).map((r) => (
              <li key={r.id} className="border-t pt-1">
                <strong>{r.nombre || r.clave}</strong> · v{r.version} · {ESTADO_REGLA[r.estado] || r.estado}
                <span className="block text-slate-500">creó {r.creada_por || '—'}{r.aprobada_por ? ` · aprobó ${r.aprobada_por}` : ''}{r.aprobada_en ? ` · ${fmtFecha(r.aprobada_en)}` : ''}</span>
              </li>
            ))}
            {!versiones.length && <li className="text-slate-500">Sin versiones registradas (se usan los umbrales de defecto).</li>}
          </ul>
          <h3 className="mt-4 text-sm font-semibold">Alertas resueltas</h3>
          <ul className="mt-1 space-y-1 text-xs">
            {alertas.filter((a) => a.validacion && a.validacion !== 'pendiente').slice(0, 12).map((a) => (
              <li key={a.id} className="border-t pt-1">
                <strong>{a.riesgo || a.estado}</strong> · {ESTADO_ALERTA[a.validacion] || a.validacion}
                <span className="block text-slate-500">{a.validada_por || '—'}{a.validada_en ? ` · ${fmtFecha(a.validada_en)}` : ''}{a.falsa_alarma ? ' · falsa alarma' : ''}</span>
              </li>
            ))}
            {!alertas.some((a) => a.validacion && a.validacion !== 'pendiente') && <li className="text-slate-500">Sin alertas resueltas todavía.</li>}
          </ul>
          <p className="mt-3 text-xs text-slate-500">Niveles usados: {NIVELES.map((n) => ETIQUETA_NIVEL[n]).join(' · ')}. La precisión solo se publica con 10 o más alertas validadas.</p>
        </section>
      </div>
    </main>
  );
}
