import React, { useCallback, useEffect, useState } from 'react';
import { FileSpreadsheet, Loader2 } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { hoyLima } from './reportesComunes';
import { listarPartes, partesAprobadosParaExcel, presentarParte, revisarParte } from '../../../lib/partesMaquinaria';
import { formatearDuracion } from '../../../lib/duracionReporte';

const VACIO = {
  fuente: 'hunter', equipo: '', dia: '', desde: '', hasta: '',
  area: '', folio: '', actividad: '', horas: '',
};
const fechaPeru = (fecha) => fecha ? new Date(fecha).toLocaleString('es-PE', {
  timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short',
}) : '—';

export default function PartesMaquinaria({ empresaId, userId, esAdmin }) {
  const [dia, setDia] = useState(hoyLima);
  const [form, setForm] = useState(() => ({ ...VACIO, dia: hoyLima() }));
  const [partes, setPartes] = useState([]);
  const [estado, setEstado] = useState('cargando');
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [trabajando, setTrabajando] = useState(false);
  const [revision, setRevision] = useState({});
  const [auditoria, setAuditoria] = useState(null);

  const cargar = useCallback(async () => {
    if (!empresaId) return;
    setEstado('cargando'); setError(''); setPartes([]);
    try {
      const datos = await listarPartes(supabase, empresaId, dia);
      setPartes(datos);
      setEstado('listo');
    } catch (e) {
      setError(e?.code === '42P01' || e?.code === 'PGRST205'
        ? 'Los partes aún no están habilitados en Supabase. No se pueden registrar ni aprobar horas pagables.'
        : e?.message || 'No se pudieron consultar los partes.');
      setEstado('error');
    }
  }, [empresaId, dia]);

  useEffect(() => {
    let vigente = true;
    // Descartar respuestas de una empresa/día anterior.
    setEstado('cargando'); setError(''); setPartes([]); setAuditoria(null);
    if (!empresaId) {
      setEstado('error');
      setError('Selecciona una empresa antes de consultar partes.');
    } else listarPartes(supabase, empresaId, dia).then((datos) => {
      if (vigente) { setPartes(datos); setEstado('listo'); }
    }).catch((e) => {
      if (vigente) {
        setEstado('error');
        setError(['42P01', 'PGRST205'].includes(e?.code)
          ? 'Los partes aún no están habilitados en Supabase. No se pueden registrar ni aprobar horas pagables.'
          : e?.message || 'No se pudieron consultar los partes.');
      }
    });
    return () => { vigente = false; };
  }, [empresaId, dia]);

  const presentar = async (e) => {
    e.preventDefault();
    setTrabajando(true); setError(''); setMensaje('');
    try {
      await presentarParte(supabase, empresaId, form);
      setMensaje('Parte presentado. Pendiente de revisión por otro administrador.');
      setDia(form.dia);
      setForm({ ...VACIO, dia: form.dia });
      if (form.dia === dia) await cargar();
    } catch (fallo) { setError(fallo?.message || 'No se pudo presentar el parte.'); }
    finally { setTrabajando(false); }
  };

  const decidir = async (parte, aprobar) => {
    const datos = revision[parte.id] || {};
    if (!window.confirm(`${aprobar ? 'Aprobar' : 'Rechazar'} el parte ${parte.folio}? Esta decisión queda registrada y no se puede editar.`)) return;
    setTrabajando(true); setError(''); setMensaje('');
    try {
      await revisarParte(supabase, parte, { aprobar, horas: datos.horas, motivo: datos.motivo });
      setMensaje(`Parte ${aprobar ? 'aprobado' : 'rechazado'} con auditoría.`);
      setRevision((actual) => ({ ...actual, [parte.id]: {} }));
      await cargar();
    } catch (fallo) { setError(fallo?.message || 'No se pudo revisar el parte.'); }
    finally { setTrabajando(false); }
  };

  const verAuditoria = async (parte) => {
    setError('');
    const { data, error: fallo } = await supabase.from('partes_maquinaria_auditoria')
      .select('id,accion,actor_id,ocurrido_en,detalles').eq('parte_id', parte.id)
      .order('ocurrido_en', { ascending: true }).range(0, 500);
    if (fallo) setError(fallo.message);
    else if ((data || []).length > 500) setError('Auditoría demasiado extensa: no se mostrará una lista incompleta.');
    else setAuditoria({ parteId: parte.id, filas: data || [] });
  };

  const exportar = async () => {
    setError('');
    const filas = partesAprobadosParaExcel(partes);
    if (!filas.length) return;
    try {
      const { exportarTablaExcel } = await import('../../../lib/exportExcelReportes');
      exportarTablaExcel(`Agrilux_Partes_Aprobados_${dia}`, filas, {
        columnas: Object.keys(filas[0]).map((clave) => [clave, clave]),
        modelo: 'Relación de partes de campo aprobados · no es una orden de pago',
        fuente: 'Partes de campo aprobados por Pomalca (no horas inferidas de GPS)',
        criterio: [
          { Concepto: 'Empresa ID', Detalle: empresaId },
          { Concepto: 'Día Perú', Detalle: dia },
          { Concepto: 'Precisión', Detalle: 'Los segundos aprobados son exactos; las horas se muestran como fracción decimal sin redondear.' },
          { Concepto: 'Revisión', Detalle: 'Contrastar folio, aprobador y turno antes de ordenar cualquier pago.' },
        ],
      });
    } catch (e) { setError(e?.message || 'No se pudo descargar el Excel.'); }
  };

  const campo = (clave, etiqueta, extra = {}) => <label className="text-xs font-semibold text-slate-700">
    {etiqueta}<input required value={form[clave]} onChange={(e) => setForm((anterior) => ({ ...anterior, [clave]: e.target.value }))}
      className="mt-1 block w-full rounded-lg border border-slate-300 px-2 py-2 text-sm" {...extra} />
  </label>;

  return <section className="space-y-4 rounded-xl border border-emerald-200 bg-white p-4">
    <h2 className="text-lg font-bold">Partes de campo · maquinaria</h2>
    <p className="text-sm text-slate-700">Solo las horas de un parte presentado y aprobado por un administrador distinto sustentan pagos. GPS y resúmenes del proveedor sirven de contraste; este panel no ejecuta pagos.</p>
    <p className="text-xs text-amber-800">La referencia de evidencia es el folio del parte externo. No adjuntes documentación sensible hasta que se habilite almacenamiento con permisos.</p>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{error}</p>}
    {mensaje && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-800">{mensaje}</p>}
    {estado === 'cargando' && <p role="status" className="text-sm"><Loader2 className="inline animate-spin" size={16} /> Consultando partes…</p>}
    {estado === 'listo' && <>
      <form onSubmit={presentar} className="space-y-3 rounded-lg bg-slate-50 p-3">
        <h3 className="text-sm font-bold">Presentar parte (un miembro activo)</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs font-semibold">Proveedor<select value={form.fuente} onChange={(e) => setForm((f) => ({ ...f, fuente: e.target.value }))}
            className="mt-1 block w-full rounded-lg border border-slate-300 p-2 text-sm"><option value="hunter">Hunter 360</option><option value="zonar">Zonar</option></select></label>
          {campo('equipo', 'ID de equipo en el proveedor', { maxLength: 128 })}
          {campo('dia', 'Día del turno (Perú)', { type: 'date', max: hoyLima() })}
          {campo('folio', 'Folio de evidencia', { maxLength: 100 })}
          {campo('desde', 'Inicio en hora de Perú', { type: 'datetime-local' })}
          {campo('hasta', 'Fin en hora de Perú', { type: 'datetime-local' })}
          {campo('area', 'Área de trabajo', { maxLength: 200 })}
          {campo('horas', 'Horas declaradas en campo', { type: 'number', min: 0.001, max: 24, step: 'any' })}
        </div>
        {campo('actividad', 'Actividad / sustento', { maxLength: 500 })}
        <button type="submit" disabled={trabajando} className="rounded-lg bg-emerald-800 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Presentar para revisión</button>
      </form>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <label className="text-sm font-semibold">Día a consultar<input type="date" value={dia} max={hoyLima()}
          onChange={(e) => setDia(e.target.value)} className="mt-1 block rounded-lg border p-2 font-normal" /></label>
        <button type="button" onClick={exportar} disabled={!partes.some((p) => p.estado === 'aprobado')}
          className="inline-flex items-center gap-1 rounded-lg border border-emerald-700 p-2 text-sm font-semibold text-emerald-800 disabled:opacity-40">
          <FileSpreadsheet size={15} /> Exportar solo aprobados
        </button>
      </div>
      {!partes.length ? <p className="text-sm text-slate-600">Sin partes presentados ese día. No equivale a 0 horas trabajadas.</p> : <div className="space-y-3">
        {partes.map((p) => <article key={p.id} className="rounded-lg border border-slate-200 p-3 text-sm">
          <div className="flex flex-wrap justify-between gap-2"><b>{p.fuente.toUpperCase()} · {p.equipo_id} · {p.folio}</b><span className="font-semibold">{p.estado === 'pendiente' ? 'Pendiente de validación' : p.estado === 'aprobado' ? 'Aprobado' : 'Rechazado'}</span></div>
          <p>{p.area} · {p.actividad} · {fechaPeru(p.desde)} – {fechaPeru(p.hasta)}</p>
          <p>Declarado: {formatearDuracion(p.horas_declaradas_seg)} · Aprobado: {p.estado === 'aprobado' ? formatearDuracion(p.horas_aprobadas_seg) : 'Pendiente / no aplica'}</p>
          <p className="text-xs text-slate-600">Presentó {p.presentado_por} · {fechaPeru(p.presentado_en)}{p.revisado_por ? ` · Revisó ${p.revisado_por} · ${fechaPeru(p.revisado_en)}` : ''}</p>
          {p.motivo_revision && <p className="text-xs">Motivo de revisión: {p.motivo_revision}</p>}
          <button type="button" className="mt-1 text-xs font-semibold text-emerald-800 underline" onClick={() => verAuditoria(p)}>Ver auditoría</button>
          {auditoria?.parteId === p.id && <ul className="mt-1 text-xs">{auditoria.filas.map((a) =>
            <li key={a.id}>{fechaPeru(a.ocurrido_en)} · {a.accion} · {a.actor_id}</li>)}</ul>}
          {esAdmin && p.estado === 'pendiente' && p.presentado_por !== userId && <div className="mt-3 flex flex-wrap items-end gap-2 border-t pt-3">
            <label className="text-xs">Horas aprobadas<input type="number" min="0" max="24" step="any" value={revision[p.id]?.horas ?? ''}
              onChange={(e) => setRevision((r) => ({ ...r, [p.id]: { ...r[p.id], horas: e.target.value } }))}
              className="mt-1 block w-32 rounded border p-2" /></label>
            <label className="min-w-48 flex-1 text-xs">Motivo de la decisión<input type="text" maxLength="1000" value={revision[p.id]?.motivo ?? ''}
              onChange={(e) => setRevision((r) => ({ ...r, [p.id]: { ...r[p.id], motivo: e.target.value } }))}
              className="mt-1 block w-full rounded border p-2" /></label>
            <button type="button" disabled={trabajando} onClick={() => decidir(p, true)} className="rounded bg-emerald-800 px-3 py-2 text-xs font-bold text-white disabled:opacity-40">Aprobar</button>
            <button type="button" disabled={trabajando} onClick={() => decidir(p, false)} className="rounded border border-rose-700 px-3 py-2 text-xs font-bold text-rose-800 disabled:opacity-40">Rechazar</button>
          </div>}
          {p.estado === 'pendiente' && p.presentado_por === userId && <p className="mt-2 text-xs text-amber-800">No puedes aprobar tu propio parte.</p>}
        </article>)}
      </div>}
    </>}
  </section>;
}
