/**
 * src/components/gestion/fleet/RemoteControlZonar.jsx
 * Sección «Control remoto» con el MISMO formato que Zonar
 * (Zonar → Mapas → Control Remoto).
 *
 * Zonar muestra una tarjeta muy simple:
 *   - combo «Seleccione la Unidad»
 *   - combo «Seleccione la Salida» (Inhabilitar Ignicion / Habilitar Ignicion)
 *   - botón «Enviar»
 *
 * Aquí se replica ese panel. Como Agrilux todavía no tiene un canal de
 * comandos real (ni una tabla auditada de órdenes), «Enviar» registra una
 * solicitud de DEMOSTRACIÓN y lo deja por escrito; nunca se manda un comando
 * físico al vehículo. La cinta y el aviso lo dicen en cada paso.
 */
import React, { useMemo, useState } from 'react';
import { Power, Send, ShieldAlert, CheckCircle2, Database, History, Radio } from 'lucide-react';
import {
  SALIDAS_CONTROL,
  listaUnidadesControl,
  etiquetaUnidadControl,
  crearOrdenControl,
} from '../../../lib/controlRemotoDemo';

const ESTADO_ORDEN = {
  'Simulada (demo)': 'bg-slate-100 text-slate-600 border-slate-200',
};

function CintaDemo() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide">
      <Database size={12} /> Demostración · sin comando real
    </span>
  );
}

export default function RemoteControlZonar({
  vehicles = [],
  responsable = 'Supervisor de flota',
  onEnviar,
}) {
  const unidades = useMemo(() => listaUnidadesControl(vehicles), [vehicles]);
  const [placa, setPlaca] = useState('');
  const [salidaId, setSalidaId] = useState('');
  const [confirmando, setConfirmando] = useState(false);
  const [ordenes, setOrdenes] = useState([]);
  const [aviso, setAviso] = useState(null);
  const [error, setError] = useState('');

  const vehiculo = unidades.find((v) => String(v.placa) === String(placa)) || null;
  const salida = SALIDAS_CONTROL.find((s) => s.id === salidaId) || null;

  const cambiarUnidad = (valor) => {
    setPlaca(valor);
    setSalidaId('');
    setConfirmando(false);
    setError('');
    setAviso(null);
  };

  const pedirConfirmacion = () => {
    if (!vehiculo) {
      setError('Selecciona una unidad para enviar la orden.');
      return;
    }
    if (!salida) {
      setError('Selecciona la salida que quieres enviar.');
      return;
    }
    setError('');
    setAviso(null);
    setConfirmando(true);
  };

  const confirmarEnvio = () => {
    if (!vehiculo || !salida) return;
    try {
      const orden = crearOrdenControl({ vehiculo, salida: salida.etiqueta, responsable });
      setOrdenes((prev) => [orden, ...prev]);
      setAviso({
        tipo: 'ok',
        texto: `Solicitud registrada (demo): ${salida.etiqueta} · ${orden.unidad}. No se envió ningún comando al vehículo.`,
      });
      setSalidaId('');
      setConfirmando(false);
      onEnviar?.({ vehiculo, salida: salida.etiqueta, orden });
    } catch (e) {
      setError(e?.message || 'No se pudo registrar la orden.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Cabecera de la tarjeta */}
      <section className="bg-white rounded-2xl border border-slate-100 shadow-sm min-w-0">
        <div className="p-4 sm:p-5 border-b border-slate-50 flex flex-wrap items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <Power size={17} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <h2 className="text-base font-bold text-slate-900">Control remoto</h2>
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Remote Control · Zonar
              </span>
            </div>
            <p className="text-xs text-slate-500 leading-snug">
              Mismo panel que Zonar: elige la unidad, elige la salida y envía.
            </p>
          </div>
          <div className="ml-auto"><CintaDemo /></div>
        </div>

        <div className="px-4 py-3 border-b border-slate-50 bg-amber-50/50 flex items-start gap-2.5">
          <ShieldAlert size={15} className="mt-0.5 shrink-0 text-amber-600" />
          <p className="text-[11px] text-amber-900 leading-relaxed">
            Zonar envía la orden al rastreador de la unidad. Agrilux todavía no tiene ese canal de
            comandos ni una tabla auditada de órdenes, así que aquí <strong>no se envía nada al vehículo</strong>:
            el envío queda registrado como solicitud de demostración.
          </p>
        </div>

        {/* Panel, con la misma estructura que Zonar */}
        {unidades.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-semibold text-slate-600">No hay unidades para esta empresa</p>
            <p className="text-xs text-slate-400 mt-1">
              Carga las unidades de la flota para poder seleccionar una y enviar una orden.
            </p>
          </div>
        ) : (
          <>
            <div className="mx-auto w-full max-w-md space-y-3 px-4 py-5">
              <label className="block">
                <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-400 mb-1">Seleccione la unidad</span>
                <select
                  value={placa}
                  onChange={(e) => cambiarUnidad(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-700 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                >
                  <option value="">Seleccione la unidad</option>
                  {unidades.map((v) => (
                    <option key={v.placa} value={v.placa}>{etiquetaUnidadControl(v)}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-400 mb-1">Seleccione la salida</span>
                <select
                  value={salidaId}
                  onChange={(e) => { setSalidaId(e.target.value); setConfirmando(false); setError(''); setAviso(null); }}
                  disabled={!vehiculo}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-700 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed"
                >
                  <option value="">{vehiculo ? 'Seleccione la salida' : 'Elija primero la unidad'}</option>
                  {SALIDAS_CONTROL.map((s) => (
                    <option key={s.id} value={s.id}>{s.etiqueta}</option>
                  ))}
                </select>
              </label>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={pedirConfirmacion}
                  disabled={!vehiculo || !salida}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-forest px-4 py-2 text-xs font-semibold text-white hover:bg-forest-dark disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <Send size={14} /> Enviar
                </button>
              </div>

              {error ? <p className="text-xs font-semibold text-red-600">{error}</p> : null}
            </div>

            {confirmando && vehiculo && salida ? (
              <div className="mx-4 mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2">
                <p className="text-sm text-amber-900">
                  Se enviará <strong>{salida.etiqueta}</strong> a <strong>{etiquetaUnidadControl(vehiculo)}</strong>.
                </p>
                <p className="text-[11px] text-amber-800 leading-snug">
                  Simulación: no se envía ningún comando real al vehículo. La solicitud quedará en la bitácora de esta sesión.
                </p>
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmando(false)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={confirmarEnvio}
                    className="rounded-lg bg-red-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-red-700"
                  >
                    Confirmar envío (demo)
                  </button>
                </div>
              </div>
            ) : null}

            {aviso ? (
              <div className="mx-4 mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 flex items-start gap-2">
                <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-600" />
                <p className="text-[11px] text-emerald-900 leading-snug">{aviso.texto}</p>
              </div>
            ) : null}
          </>
        )}
      </section>

      {/* Bitácora de la sesión: Zonar no la muestra, aquí sirve de trazabilidad. */}
      <section className="bg-white rounded-2xl border border-slate-100 shadow-sm min-w-0">
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-slate-50">
          <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center">
            <History size={16} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900">Órdenes de esta sesión</h3>
            <p className="text-[11px] text-slate-500">Solicitudes registradas desde este panel (demostración).</p>
          </div>
          <span className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[10px] font-bold text-slate-500">
            <Radio size={11} /> {ordenes.length} orden{ordenes.length === 1 ? '' : 'es'}
          </span>
        </div>

        {ordenes.length === 0 ? (
          <p className="px-4 py-6 text-center text-xs text-slate-400">
            Todavía no se ha enviado ninguna orden en esta sesión.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead>
                <tr className="bg-slate-50 text-left">
                  {['Hora', 'Unidad', 'Acción', 'Origen', 'Estado'].map((h) => (
                    <th key={h} className="whitespace-nowrap px-4 py-2.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ordenes.map((orden) => (
                  <tr key={orden.id} className="border-b border-slate-50 last:border-0">
                    <td className="whitespace-nowrap px-4 py-2.5 text-[11px] text-slate-500">{orden.hora}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-semibold text-slate-700">{orden.unidad}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs text-slate-600">{orden.accion}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-[11px] text-slate-500">{orden.origen}</td>
                    <td className="px-4 py-2.5">
                      <span className={`inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold ${ESTADO_ORDEN[orden.estado] || ESTADO_ORDEN['Simulada (demo)']}`}>
                        {orden.estado}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <p className="px-4 py-2.5 text-[10px] text-slate-400 border-t border-slate-50 leading-relaxed">
          Formato copiado de Zonar → Mapas → Control Remoto. Zonar expone para las unidades revisadas
          de Pomalca las mismas dos salidas: Inhabilitar ignición y Habilitar ignición. No hay comandos
          reales ni persistencia: el registro vive solo en esta sesión.
        </p>
      </section>
    </div>
  );
}
