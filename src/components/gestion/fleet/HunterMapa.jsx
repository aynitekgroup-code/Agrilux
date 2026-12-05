import React, { useEffect, useState } from 'react';
import FleetMap from './FleetMap';
import { leerVehiculosHunter } from '../../../lib/hunterMapaDatos';

/**
 * Mapa Hunter 360: reutiliza `FleetMap` (el mismo componente que Zonar) con
 * `proveedor="hunter"`. No añade cabecera propia: la del mapa es la misma de
 * Zonar (título, DATOS REALES, buscador de geocercas con voz, «Ver todas las
 * máquinas», satélite/calle y tablas). Solo cambia la fuente de datos.
 */
export default function HunterMapa({ empresaId, userId = null, onSelect = null, selectedId = '', canImport = false, canDelete = false }) {
  const [vehicles, setVehicles] = useState([]);
  const [equipoLocal, setEquipoLocal] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!empresaId) { setVehicles([]); setError(''); return undefined; }
    let activo = true;
    leerVehiculosHunter(empresaId)
      .then((filas) => {
        if (!activo) return;
        setVehicles(filas);
        setError(filas.length ? '' : 'No hay unidades Hunter con posición disponible.');
      })
      .catch((e) => { if (activo) setError(e?.message || 'No se pudieron cargar las unidades Hunter.'); });
    return () => { activo = false; };
  }, [empresaId]);

  if (error) return <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>;

  return (
    <FleetMap
      empresaId={empresaId}
      userId={userId}
      vehicles={vehicles}
      selectedId={onSelect ? selectedId : equipoLocal}
      onSelect={onSelect || setEquipoLocal}
      fuentePosiciones="real"
      periodo={null}
      proveedor="hunter"
      canImport={canImport}
      canDelete={canDelete}
    />
  );
}
