import React, { useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { estadoHunter } from '../../../lib/hunterEstado';

export default function HunterEstadoGeocerca({ empresaId }) {
  const [filas, setFilas] = useState(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  async function consultar() {
    setCargando(true); setError('');
    try {
      const todas = [];
      for (let offset = 0; ; offset += 200) {
        const { data, error: e } = await supabase.rpc('agrotrack_hunter_estado_geocercas', { p_empresa_id: empresaId, p_offset: offset, p_limite: 200 });
        if (e) throw e;
        todas.push(...(data || []));
        if (!data || data.length < 200) break;
        if (offset >= 9800) throw new Error('Demasiadas unidades; la consulta puede estar incompleta.');
      }
      setFilas(todas);
    } catch (e) { setFilas(null); setError(e.message || 'No se pudo consultar Hunter.'); }
    finally { setCargando(false); }
  }
  const grupos = new Map();
  for (const f of filas || []) {
    const nombre = f.geocerca || 'Sin geocerca asignada';
    if (!grupos.has(nombre)) grupos.set(nombre, []);
    grupos.get(nombre).push({ ...f, estado: estadoHunter(f, Date.now()) });
  }
  return <section className="space-y-4 rounded-xl border bg-white p-4">
    <h2 className="text-lg font-bold">Estado por geocerca <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs text-emerald-800">Hunter 360</span></h2>
    <p className="text-sm text-slate-600">Última posición Hunter por unidad. El estado es orientativo y no acredita trabajo; una posición antigua se indica como sin reporte reciente.</p>
    <button type="button" disabled={!empresaId || cargando} onClick={consultar} className="rounded bg-forest px-3 py-2 text-sm font-semibold text-white disabled:opacity-40">{cargando ? 'Consultando…' : 'Calcular reporte'}</button>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {!filas && !error && !cargando && <p className="text-sm text-slate-500">Este reporte solo se consulta al solicitarlo.</p>}
    {filas && !filas.length && <p className="text-sm">No hay posiciones Hunter disponibles.</p>}
    {[...grupos.entries()].sort(([a], [b]) => a.localeCompare(b, 'es')).map(([nombre, unidades]) => <details key={nombre} className="rounded border p-3">
      <summary className="cursor-pointer text-sm font-semibold">{nombre} · {unidades.length} unidades · Apagado: {unidades.filter((u) => u.estado === 'Apagado').length} · Encendido lento/detenido: {unidades.filter((u) => u.estado.startsWith('Encendido /')).length} · Conduciendo: {unidades.filter((u) => u.estado === 'En movimiento').length} · Sin dato reciente: {unidades.filter((u) => !['Apagado', 'Encendido / detenido', 'Encendido / movimiento lento', 'En movimiento'].includes(u.estado)).length}</summary>
      <div className="overflow-auto"><table className="mt-2 w-full text-left text-xs"><thead><tr>{['Unidad', 'Estado', 'Velocidad', 'Última posición', 'Dirección'].map((x) => <th key={x} className="p-2">{x}</th>)}</tr></thead><tbody>{unidades.map((u) => <tr key={u.equipo_id} className="border-t"><td className="p-2">{u.unidad || u.equipo_id}</td><td className="p-2">{u.estado}</td><td className="p-2">{u.velocidad_kmh == null ? '—' : `${u.velocidad_kmh} km/h`}</td><td className="p-2">{u.fecha ? new Date(u.fecha).toLocaleString('es-PE', { timeZone: 'America/Lima' }) : '—'}</td><td className="p-2">{u.direccion || '—'}</td></tr>)}</tbody></table></div>
    </details>)}
  </section>;
}
