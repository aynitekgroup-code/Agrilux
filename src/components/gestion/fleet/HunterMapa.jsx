import React, { useEffect, useState } from 'react';
import FleetMap from './FleetMap';
import { leerVehiculosHunter } from '../../../lib/hunterMapaDatos';

/**
 * Mapa Hunter 360: reutiliza `FleetMap` (el mismo componente que Zonar) con
 * `proveedor="hunter"`, así el aspecto, los controles, el buscador de geocercas
 * con voz, «Ver todas las máquinas», la vista satélite/calle y las tablas son
 * idénticos. Solo cambia la fuente de datos (estado vivo e histórico Hunter).
 */
export default function HunterMapa({ empresaId, userId = null, onSelect = null, selectedId = '' }) {
  const [vehicles, setVehicles] = useState([]);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!empresaId) { setVehicles([]); setError(''); return undefined; }
    let activo = true;
    setCargando(true);
    leerVehiculosHunter(empresaId)
      .then((filas) => {
        if (!activo) return;
        setVehicles(filas);
        setError(filas.length ? '' : 'No hay unidades Hunter con posición disponible.');
      })
      .catch((e) => { if (activo) setError(e?.message || 'No se pudieron cargar las unidades Hunter.'); })
      .finally(() => { if (activo) setCargando(false); });
    const timer = setInterval(() => setRevision((n) => n + 1), 60000);
    return () => { activo = false; clearInterval(timer); };
  }, [empresaId, revision]);

  return <section className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-white p-3">
      <div>
        <h3 className="font-bold text-slate-900">Mapa de flota · Hunter 360</h3>
        <p className="text-xs text-slate-600">Posiciones y recorridos exclusivamente de Hunter · hora Perú.</p>
      </div>
      <button type="button" onClick={() => setRevision((n) => n + 1)} className="rounded border px-3 py-2 text-xs font-semibold">Actualizar posiciones</button>
    </div>
    {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}
    {cargando && !vehicles.length ? <p role="status" className="text-sm text-slate-600">Cargando posiciones Hunter…</p> : (
      <FleetMap
        empresaId={empresaId}
        userId={userId}
        vehicles={vehicles}
        selectedId={selectedId || undefined}
        onSelect={onSelect || undefined}
        fuentePosiciones="real"
        periodo={null}
        proveedor="hunter"
      />
    )}
  </section>;
}