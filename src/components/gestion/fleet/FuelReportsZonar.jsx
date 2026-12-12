/**
 * src/components/gestion/fleet/FuelReportsZonar.jsx
 * Reportes de combustible con el MISMO formato que Zonar
 * (Zonar → Reports → Sensors Reports). Son cinco reportes:
 *
 *   1. Fuel Availability        (reportid 127)
 *   2. Fuel Levels History      (Fuel Levels Detailed, reportid 146)
 *   3. Fuel Levels Changes      (reportid 152)
 *   4. Fuel Economy             (reportid 151)
 *   5. Fuel Levels Efficiency   (reportid 153)
 *
 * Hoy NO existe una fuente real de nivel de tanque en Supabase, así que las
 * filas son de demostración y cada tarjeta lleva la cinta
 * «Datos de demostración». El formato —columnas, orden, agrupaciones y
 * unidades— sí es el de Zonar, listo para conectarse a datos reales sin
 * rehacer la interfaz.
 *
 * Regla de la plataforma: ningún reporte se calcula solo. Cada tarjeta tiene
 * su botón «Calcular reporte» (useSolicitudReporte); hasta que el usuario lo
 * pide no se arma ninguna tabla. Una vez pedido, cambiar fecha o unidad lo
 * recalcula al instante porque el cálculo de demostración es local y no
 * consulta la base de datos.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Fuel, Droplets, Gauge, TrendingUp, Activity, Database } from 'lucide-react';
import {
  useSolicitudReporte,
  BotonCalcular,
  AvisoCalcularReporte,
  CuerpoEstado,
  useLimiteFilas,
  BotonVerMas,
  useRango,
  ControlesRango,
  hoyLima,
} from './reportesComunes';

import {
  MESES,
  listaVehiculos,
  numeroZonar,
  etiquetaUnidad,
  filasDisponibilidad,
  filasHistorial,
  totalesHistorial,
  filasCambios,
  filasEconomia,
  filasEficiencia,
} from '../../../lib/combustibleDemo';

/* ------------------------------------------------------------------ */
/* Piezas de interfaz                                                 */
/* ------------------------------------------------------------------ */

function CintaDemo({ compacta = false }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 font-bold uppercase tracking-wide ${
        compacta ? 'px-2.5 py-1 text-[10px]' : 'px-3 py-1.5 text-[11px]'
      }`}
    >
      <Database size={12} /> Datos de demostración
    </span>
  );
}

/**
 * Hook de una tarjeta: no genera nada hasta que el usuario pide el reporte
 * y, una vez pedido, recalcula cuando cambian los filtros (claveDatos).
 */
function useReporteDemo(clave, claveDatos, generar) {
  const solicitud = useSolicitudReporte(clave);
  const [intento, setIntento] = useState(0);
  const [estado, setEstado] = useState('inactivo');
  const [filas, setFilas] = useState([]);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!solicitud.solicitado) {
      setEstado('inactivo');
      setFilas([]);
      setError(null);
      return undefined;
    }
    setEstado('cargando');
    setError(null);
    const id = setTimeout(() => {
      try {
        setFilas(generar());
        setEstado('ok');
      } catch (e) {
        setError(e?.message || 'No se pudo armar el reporte de demostración.');
        setEstado('error');
      }
    }, 240);
    return () => clearTimeout(id);
    // `generar` se ejecuta a propósito con los filtros del momento del cambio.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [solicitud.solicitado, claveDatos, intento]);

  return {
    solicitado: solicitud.solicitado,
    solicitar: solicitud.solicitar,
    estado,
    filas,
    error,
    recalcular: () => setIntento((n) => n + 1),
  };
}

function SelectorUnidad({ vehiculos, value, onChange }) {
  return (
    <label className="min-w-0">
      <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-400 mb-1">Unidad</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-w-[170px] max-w-[240px] rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
      >
        <option value="">Todas las unidades</option>
        {vehiculos.map((v, i) => (
          <option key={`${v.placa}-${i}`} value={v.placa}>
            {etiquetaUnidad(v, i)}
          </option>
        ))}
      </select>
    </label>
  );
}

function TarjetaReporte({
  Icono,
  titulo,
  nombreZonar,
  descripcion,
  nota,
  aviso,
  solicitado,
  estado,
  error,
  onCalcular,
  onRecalcular,
  pendienteDeFecha,
  controles,
  children,
}) {
  const cargando = estado === 'cargando';
  return (
    <section className="bg-white rounded-2xl border border-slate-100 shadow-sm min-w-0">
      <div className="p-4 sm:p-5 border-b border-slate-50 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <Icono size={17} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <h2 className="text-base font-bold text-slate-900">{titulo}</h2>
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                {nombreZonar}
              </span>
            </div>
            <p className="text-xs text-slate-500 leading-snug">{descripcion}</p>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <CintaDemo compacta />
            <BotonCalcular
              onClick={() => (solicitado ? onRecalcular() : onCalcular())}
              cargando={cargando}
              disabled={pendienteDeFecha}
              etiqueta={solicitado ? 'Recalcular' : 'Calcular reporte'}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3">{controles}</div>

        {aviso ? (
          <p className="text-[10px] text-amber-800 bg-amber-50/60 border border-amber-100 rounded-lg px-2.5 py-1.5 leading-snug">
            {aviso}
          </p>
        ) : null}
      </div>

      {!solicitado ? (
        <AvisoCalcularReporte onCalcular={onCalcular} />
      ) : (
        <CuerpoEstado
          pendienteDeFecha={false}
          estado={estado}
          error={error}
          onReintentar={onRecalcular}
          mensajeVacio="No hay datos para el rango elegido."
        >
          {estado === 'ok' ? children : null}
        </CuerpoEstado>
      )}

      {nota ? (
        <p className="px-4 py-2.5 text-[10px] text-slate-400 border-t border-slate-50 leading-relaxed">
          {nota}
        </p>
      ) : null}
    </section>
  );
}

function PieTabla({ filas, totalFilas, expandido, alternar }) {
  return (
    <>
      <BotonVerMas expandido={expandido} onAlternar={alternar} total={totalFilas} />
      {totalFilas > 0 ? (
        <p className="px-4 pb-2 text-[10px] text-slate-400">
          {filas.length} fila{filas.length === 1 ? '' : 's'} visibles de {totalFilas}.
        </p>
      ) : null}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Tarjetas                                                           */
/* ------------------------------------------------------------------ */

function ReporteDisponibilidad({ vehiculos, periodo }) {
  const {
    rango, setRango, dia, setDia, mes, setMes, desdeHora, setDesdeHora, hastaHora, setHastaHora,
    consulta, pendienteDeFecha,
  } = useRango(periodo);
  const [unidad, setUnidad] = useState('');
  const claveDatos = `${consulta.desde}|${consulta.hasta}`;
  const { solicitado, solicitar, estado, filas, error, recalcular } = useReporteDemo(
    'combustible-disponibilidad',
    claveDatos,
    () => filasDisponibilidad(vehiculos, consulta),
  );

  const filtradas = useMemo(
    () => (unidad ? filas.filter((f) => f.placa === unidad) : filas),
    [filas, unidad],
  );
  const { filasVistas, expandido, alternar, total } = useLimiteFilas(filtradas);

  return (
    <TarjetaReporte
      Icono={Fuel}
      titulo="Disponibilidad de combustible"
      nombreZonar="Fuel Availability"
      descripcion="Último estado de nivel por unidad: placa/área, evento, capacidad y nivel disponible (%; galones)."
      solicitado={solicitado}
      estado={estado}
      error={error}
      onCalcular={solicitar}
      onRecalcular={recalcular}
      pendienteDeFecha={pendienteDeFecha}
      controles={
        <>
          <ControlesRango
            rango={rango} setRango={setRango} dia={dia} setDia={setDia} mes={mes} setMes={setMes}
            desdeHora={desdeHora} setDesdeHora={setDesdeHora} hastaHora={hastaHora} setHastaHora={setHastaHora}
          />
          <SelectorUnidad vehiculos={listaVehiculos(vehiculos)} value={unidad} onChange={setUnidad} />
        </>
      }
      aviso="Formato copiado de Zonar. En la cuenta de Pomalca la segunda subcolumna de «Nivel disponible» sale vacía porque no hay sensor de nivel; aquí se llena con datos de demostración."
      nota="Origen del formato: Zonar → Reports → Sensors Reports → Fuel Availability (reportid 127). Filas de demostración: no son lecturas reales de tanque."
    >
      <div className="max-h-[65vh] overflow-auto">
        <table className="w-full text-xs text-slate-700">
          <thead className="sticky top-0 z-10 bg-white shadow-sm">
            <tr className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400">
              <th className="px-3 py-2.5 font-bold text-left">Placa / Área</th>
              <th className="px-3 py-2.5 font-bold text-left">Fecha</th>
              <th className="px-3 py-2.5 font-bold text-left">Evento</th>
              <th className="px-3 py-2.5 font-bold text-right">Capacidad</th>
              <th className="px-3 py-2.5 font-bold text-right">Galones</th>
              <th className="px-3 py-2.5 font-bold text-right" colSpan={2}>Nivel disponible</th>
            </tr>
          </thead>
          <tbody>
            {filasVistas.map((f) => (
              <tr key={f.placa} className="border-b border-slate-50 hover:bg-slate-50/60">
                <td className="px-3 py-2 font-semibold text-slate-800 whitespace-nowrap">{f.unidad}</td>
                <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{f.fecha}</td>
                <td className="px-3 py-2 text-slate-600">{f.evento}</td>
                <td className="px-3 py-2 text-right whitespace-nowrap">{f.capacidad}</td>
                <td className="px-3 py-2 text-right">{f.galones}</td>
                <td className="px-3 py-2 text-right font-semibold text-emerald-700">{f.nivelPct}</td>
                <td className="px-3 py-2 text-right">{f.nivelGal}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PieTabla filas={filasVistas} totalFilas={total} expandido={expandido} alternar={alternar} />
    </TarjetaReporte>
  );
}

function ReporteHistorial({ vehiculos, periodo }) {
  const {
    rango, setRango, dia, setDia, mes, setMes, desdeHora, setDesdeHora, hastaHora, setHastaHora,
    consulta, pendienteDeFecha,
  } = useRango(periodo);
  const [unidad, setUnidad] = useState('');
  const claveDatos = `${consulta.desde}|${consulta.hasta}`;
  const { solicitado, solicitar, estado, filas, error, recalcular } = useReporteDemo(
    'combustible-historial',
    claveDatos,
    () => filasHistorial(vehiculos, consulta),
  );

  const filtradas = useMemo(
    () => (unidad ? filas.filter((f) => f.placa === unidad) : filas),
    [filas, unidad],
  );
  const totales = useMemo(() => totalesHistorial(filtradas), [filtradas]);
  const { filasVistas, expandido, alternar, total } = useLimiteFilas(filtradas);

  return (
    <TarjetaReporte
      Icono={Gauge}
      titulo="Historial de niveles de combustible"
      nombreZonar="Fuel Levels History (Detailed)"
      descripcion="Por unidad: km conducidos, horas de motor (On), capacidad, nivel inicial y final, veces y galones subidos/bajados, consumido y economía."
      solicitado={solicitado}
      estado={estado}
      error={error}
      onCalcular={solicitar}
      onRecalcular={recalcular}
      pendienteDeFecha={pendienteDeFecha}
      controles={
        <>
          <ControlesRango
            rango={rango} setRango={setRango} dia={dia} setDia={setDia} mes={mes} setMes={setMes}
            desdeHora={desdeHora} setDesdeHora={setDesdeHora} hastaHora={hastaHora} setHastaHora={setHastaHora}
          />
          <SelectorUnidad vehiculos={listaVehiculos(vehiculos)} value={unidad} onChange={setUnidad} />
        </>
      }
      aviso="Zonar deja sin texto varias subcabeceras de este reporte; aquí se etiquetan (Nivel, Veces, Galones, kpg, L/100 km) para que la tabla se entienda."
      nota="Origen del formato: Zonar → Reports → Sensors Reports → Fuel Levels History / Detailed. Filas de demostración."
    >
      <div className="max-h-[65vh] overflow-auto">
        <table className="w-full text-xs text-slate-700">
          <thead className="sticky top-0 z-10 bg-white shadow-sm">
            <tr className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400">
              <th rowSpan={2} className="px-3 py-2 font-bold text-left">Unidad</th>
              <th rowSpan={2} className="px-3 py-2 font-bold text-right">Conducido (km)</th>
              <th className="px-3 py-1.5 font-bold text-right">On</th>
              <th rowSpan={2} className="px-3 py-2 font-bold text-right">Cap.</th>
              <th className="px-3 py-1.5 font-bold text-right">Initial</th>
              <th colSpan={2} className="px-3 py-1.5 font-bold text-right border-l border-slate-100">Fuel Raising</th>
              <th colSpan={2} className="px-3 py-1.5 font-bold text-right border-l border-slate-100">Fuel Dropping</th>
              <th className="px-3 py-1.5 font-bold text-right border-l border-slate-100">Final</th>
              <th rowSpan={2} className="px-3 py-2 font-bold text-right">Consumido</th>
              <th colSpan={2} className="px-3 py-1.5 font-bold text-right border-l border-slate-100">Fuel Economy</th>
            </tr>
            <tr className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400">
              <th className="px-3 py-1.5 font-bold text-right">Horas</th>
              <th className="px-3 py-1.5 font-bold text-right">Nivel (gal)</th>
              <th className="px-3 py-1.5 font-bold text-right border-l border-slate-100">Veces</th>
              <th className="px-3 py-1.5 font-bold text-right">Galones</th>
              <th className="px-3 py-1.5 font-bold text-right border-l border-slate-100">Veces</th>
              <th className="px-3 py-1.5 font-bold text-right">Galones</th>
              <th className="px-3 py-1.5 font-bold text-right border-l border-slate-100">Nivel (gal)</th>
              <th className="px-3 py-1.5 font-bold text-right border-l border-slate-100">kpg</th>
              <th className="px-3 py-1.5 font-bold text-right">L/100 km</th>
            </tr>
          </thead>
          <tbody>
            {filasVistas.map((f) => (
              <tr key={f.placa} className="border-b border-slate-50 hover:bg-slate-50/60">
                <td className="px-3 py-2 font-semibold text-slate-800 whitespace-nowrap">{f.unidad}</td>
                <td className="px-3 py-2 text-right">{numeroZonar(f.km)}</td>
                <td className="px-3 py-2 text-right">{numeroZonar(f.horas)}</td>
                <td className="px-3 py-2 text-right">{f.cap}</td>
                <td className="px-3 py-2 text-right">{numeroZonar(f.inicial)}</td>
                <td className="px-3 py-2 text-right border-l border-slate-50">{f.vecesSubida}</td>
                <td className="px-3 py-2 text-right text-emerald-700">{numeroZonar(f.galSubidos)}</td>
                <td className="px-3 py-2 text-right border-l border-slate-50">{f.vecesBajada}</td>
                <td className="px-3 py-2 text-right text-amber-700">{numeroZonar(f.galBajados)}</td>
                <td className="px-3 py-2 text-right border-l border-slate-50">{numeroZonar(f.final)}</td>
                <td className="px-3 py-2 text-right font-semibold">{numeroZonar(f.consumido)}</td>
                <td className="px-3 py-2 text-right border-l border-slate-50">{numeroZonar(f.kpg)}</td>
                <td className="px-3 py-2 text-right">{numeroZonar(f.l100)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-slate-50 text-slate-700 font-bold">
              <td className="px-3 py-2.5">Totales ({filtradas.length})</td>
              <td className="px-3 py-2.5 text-right">{numeroZonar(totales.km)}</td>
              <td className="px-3 py-2.5 text-right">{numeroZonar(totales.horas)}</td>
              <td className="px-3 py-2.5 text-right">—</td>
              <td className="px-3 py-2.5 text-right">—</td>
              <td className="px-3 py-2.5 text-right">{totales.vecesSubida}</td>
              <td className="px-3 py-2.5 text-right">{numeroZonar(totales.galSubidos)}</td>
              <td className="px-3 py-2.5 text-right">{totales.vecesBajada}</td>
              <td className="px-3 py-2.5 text-right">{numeroZonar(totales.galBajados)}</td>
              <td className="px-3 py-2.5 text-right">—</td>
              <td className="px-3 py-2.5 text-right">{numeroZonar(totales.consumido)}</td>
              <td className="px-3 py-2.5 text-right">{numeroZonar(totales.kpg)}</td>
              <td className="px-3 py-2.5 text-right">{numeroZonar(totales.l100)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <PieTabla filas={filasVistas} totalFilas={total} expandido={expandido} alternar={alternar} />
    </TarjetaReporte>
  );
}

function ReporteCambios({ vehiculos, periodo }) {
  const {
    rango, setRango, dia, setDia, mes, setMes, desdeHora, setDesdeHora, hastaHora, setHastaHora,
    consulta, pendienteDeFecha,
  } = useRango(periodo);
  const [unidad, setUnidad] = useState('');
  const claveDatos = `${consulta.desde}|${consulta.hasta}`;
  const { solicitado, solicitar, estado, filas, error, recalcular } = useReporteDemo(
    'combustible-cambios',
    claveDatos,
    () => filasCambios(vehiculos, consulta),
  );

  const filtradas = useMemo(
    () => (unidad ? filas.filter((f) => f.placa === unidad) : filas),
    [filas, unidad],
  );
  const { filasVistas, expandido, alternar, total } = useLimiteFilas(filtradas);

  return (
    <TarjetaReporte
      Icono={Droplets}
      titulo="Cambios de nivel de combustible"
      nombreZonar="Fuel Levels Changes"
      descripcion="Cada subida o bajada de nivel detectada: placa/área, fecha, tipo de cambio, galones antes/después y diferencia."
      solicitado={solicitado}
      estado={estado}
      error={error}
      onCalcular={solicitar}
      onRecalcular={recalcular}
      pendienteDeFecha={pendienteDeFecha}
      controles={
        <>
          <ControlesRango
            rango={rango} setRango={setRango} dia={dia} setDia={setDia} mes={mes} setMes={setMes}
            desdeHora={desdeHora} setDesdeHora={setDesdeHora} hastaHora={hastaHora} setHastaHora={setHastaHora}
          />
          <SelectorUnidad vehiculos={listaVehiculos(vehiculos)} value={unidad} onChange={setUnidad} />
        </>
      }
      aviso="Zonar devuelve este reporte sin filas ni cabeceras en la cuenta de Pomalca (no hay eventos de nivel porque no hay sensor). Las columnas se estimaron por analogía con Fuel Levels History."
      nota="Origen del formato: Zonar → Reports → Sensors Reports → Fuel Levels Changes (reportid 152). Filas de demostración."
    >
      <div className="max-h-[65vh] overflow-auto">
        <table className="w-full text-xs text-slate-700">
          <thead className="sticky top-0 z-10 bg-white shadow-sm">
            <tr className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400">
              <th className="px-3 py-2.5 font-bold text-left">Unidad</th>
              <th className="px-3 py-2.5 font-bold text-left">Fecha</th>
              <th className="px-3 py-2.5 font-bold text-left">Cambio</th>
              <th className="px-3 py-2.5 font-bold text-right">Antes (gal)</th>
              <th className="px-3 py-2.5 font-bold text-right">Después (gal)</th>
              <th className="px-3 py-2.5 font-bold text-right">Diferencia</th>
            </tr>
          </thead>
          <tbody>
            {filasVistas.map((f) => (
              <tr key={f.id} className="border-b border-slate-50 hover:bg-slate-50/60">
                <td className="px-3 py-2 font-semibold text-slate-800 whitespace-nowrap">{f.unidad}</td>
                <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{f.fecha}</td>
                <td className="px-3 py-2">
                  <span
                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      f.subida ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {f.cambio}
                  </span>
                </td>
                <td className="px-3 py-2 text-right">{f.antes}</td>
                <td className="px-3 py-2 text-right">{f.despues}</td>
                <td className={`px-3 py-2 text-right font-semibold ${f.subida ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {f.diferencia}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PieTabla filas={filasVistas} totalFilas={total} expandido={expandido} alternar={alternar} />
    </TarjetaReporte>
  );
}

function ReporteEconomia({ vehiculos, periodo }) {
  const {
    rango, setRango, dia, setDia, mes, setMes, desdeHora, setDesdeHora, hastaHora, setHastaHora,
    consulta, pendienteDeFecha,
  } = useRango(periodo);
  const [unidad, setUnidad] = useState('');
  const claveDatos = `${consulta.desde}|${consulta.hasta}`;
  const { solicitado, solicitar, estado, filas, error, recalcular } = useReporteDemo(
    'combustible-economia',
    claveDatos,
    () => filasEconomia(vehiculos, consulta),
  );

  const filtradas = useMemo(
    () => (unidad ? filas.filter((f) => f.placa === unidad) : filas),
    [filas, unidad],
  );
  const totales = useMemo(
    () => filtradas.reduce(
      (acc, f) => ({ km: acc.km + f.km, usado: acc.usado + f.usado }),
      { km: 0, usado: 0 },
    ),
    [filtradas],
  );
  const kpgTotal = totales.usado > 0 ? totales.km / totales.usado : 0;
  const { filasVistas, expandido, alternar, total } = useLimiteFilas(filtradas);

  return (
    <TarjetaReporte
      Icono={TrendingUp}
      titulo="Rendimiento de combustible"
      nombreZonar="Fuel Economy"
      descripcion="Por unidad: capacidad, km conducidos, galones iniciales, cargados, finales y usados, y rendimiento en kpg."
      solicitado={solicitado}
      estado={estado}
      error={error}
      onCalcular={solicitar}
      onRecalcular={recalcular}
      pendienteDeFecha={pendienteDeFecha}
      controles={
        <>
          <ControlesRango
            rango={rango} setRango={setRango} dia={dia} setDia={setDia} mes={mes} setMes={setMes}
            desdeHora={desdeHora} setDesdeHora={setDesdeHora} hastaHora={hastaHora} setHastaHora={setHastaHora}
          />
          <SelectorUnidad vehiculos={listaVehiculos(vehiculos)} value={unidad} onChange={setUnidad} />
        </>
      }
      aviso="En la cuenta de Pomalca Zonar reporta 0 galones en todas las unidades (sin sensores). Aquí los valores son de demostración para dejar el formato listo."
      nota="Origen del formato: Zonar → Reports → Sensors Reports → Fuel Economy. kpg = kilómetros por galón. Filas de demostración."
    >
      <div className="max-h-[65vh] overflow-auto">
        <table className="w-full text-xs text-slate-700">
          <thead className="sticky top-0 z-10 bg-white shadow-sm">
            <tr className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400">
              <th className="px-3 py-2.5 font-bold text-left">Unidad</th>
              <th className="px-3 py-2.5 font-bold text-right">Capacidad (gal)</th>
              <th className="px-3 py-2.5 font-bold text-right">Km conducidos</th>
              <th className="px-3 py-2.5 font-bold text-right">Galones iniciales</th>
              <th className="px-3 py-2.5 font-bold text-right">Galones cargados</th>
              <th className="px-3 py-2.5 font-bold text-right">Galones finales</th>
              <th className="px-3 py-2.5 font-bold text-right">Galones usados</th>
              <th className="px-3 py-2.5 font-bold text-right">Rendimiento (kpg)</th>
            </tr>
          </thead>
          <tbody>
            {filasVistas.map((f) => (
              <tr key={f.placa} className="border-b border-slate-50 hover:bg-slate-50/60">
                <td className="px-3 py-2 font-semibold text-slate-800 whitespace-nowrap">{f.unidad}</td>
                <td className="px-3 py-2 text-right">{f.cap}</td>
                <td className="px-3 py-2 text-right">{numeroZonar(f.km)}</td>
                <td className="px-3 py-2 text-right">{numeroZonar(f.inicial)}</td>
                <td className="px-3 py-2 text-right">{numeroZonar(f.cargado)}</td>
                <td className="px-3 py-2 text-right">{numeroZonar(f.final)}</td>
                <td className="px-3 py-2 text-right">{numeroZonar(f.usado)}</td>
                <td className="px-3 py-2 text-right font-semibold text-emerald-700">{numeroZonar(f.kpg)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-slate-50 text-slate-700 font-bold">
              <td className="px-3 py-2.5">Totales ({filtradas.length})</td>
              <td className="px-3 py-2.5 text-right">—</td>
              <td className="px-3 py-2.5 text-right">{numeroZonar(totales.km)}</td>
              <td className="px-3 py-2.5 text-right">—</td>
              <td className="px-3 py-2.5 text-right">—</td>
              <td className="px-3 py-2.5 text-right">—</td>
              <td className="px-3 py-2.5 text-right">{numeroZonar(totales.usado)}</td>
              <td className="px-3 py-2.5 text-right">{numeroZonar(kpgTotal)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <PieTabla filas={filasVistas} totalFilas={total} expandido={expandido} alternar={alternar} />
    </TarjetaReporte>
  );
}

function ReporteEficiencia({ vehiculos }) {
  const anioActual = new Date().getFullYear();
  const [anio, setAnio] = useState(String(anioActual));
  const [mes, setMes] = useState('0');
  const [agrupar, setAgrupar] = useState(false);
  const [grafico, setGrafico] = useState(false);
  const claveDatos = `${anio}|${mes}|${agrupar ? 'grupos' : 'unidades'}`;
  const { solicitado, solicitar, estado, filas, error, recalcular } = useReporteDemo(
    'combustible-eficiencia',
    claveDatos,
    () => filasEficiencia(vehiculos, { anio, mes: Number(mes), agrupar }),
  );

  const { filasVistas, expandido, alternar, total } = useLimiteFilas(filas);
  const maxKpg = useMemo(
    () => Math.max(0, ...filas.map((f) => f.kpg || 0)),
    [filas],
  );
  const periodoTexto = Number(mes) === 0 ? `Acumulado ${anio}` : `${MESES[Number(mes)]} ${anio}`;

  const anios = [];
  for (let a = anioActual; a >= anioActual - 3; a -= 1) anios.push(String(a));

  return (
    <TarjetaReporte
      Icono={Activity}
      titulo="Eficiencia de niveles de combustible"
      nombreZonar="Fuel Levels Efficiency"
      descripcion="Rendimiento por año y mes, por unidad o agrupado por área, con opción de gráfico de barras."
      solicitado={solicitado}
      estado={estado}
      error={error}
      onCalcular={solicitar}
      onRecalcular={recalcular}
      pendienteDeFecha={false}
      controles={
        <>
          <label>
            <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-400 mb-1">Año</span>
            <select
              value={anio}
              onChange={(e) => setAnio(e.target.value)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            >
              {anios.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
          <label>
            <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-400 mb-1">Mes</span>
            <select
              value={mes}
              onChange={(e) => setMes(e.target.value)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            >
              {MESES.map((m, i) => <option key={m} value={String(i)}>{m}</option>)}
            </select>
          </label>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400 mb-1">Ver</p>
            <div className="flex gap-1.5">
              {[['unidades', 'Unidades'], ['grupos', 'Grupos']].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setAgrupar(id === 'grupos')}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                    agrupar === (id === 'grupos') ? 'bg-forest text-white' : 'bg-slate-50 text-slate-500 hover:text-forest'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <label className="inline-flex items-center gap-2 pb-1.5">
            <input
              type="checkbox"
              checked={grafico}
              onChange={(e) => setGrafico(e.target.checked)}
              className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span className="text-[11px] font-semibold text-slate-600">Gráfico</span>
          </label>
        </>
      }
      aviso="Zonar responde 504 Gateway Time-out a este reporte en la cuenta de Pomalca y no expone sus columnas. Las columnas de aquí se estimaron por analogía con Fuel Economy."
      nota="Origen del formato: Zonar → Reports → Sensors Reports → Fuel Levels Efficiency (reportid 153; parámetros Year/Month, Groups/Units y Graphic). Filas y gráfico de demostración."
    >
      {grafico ? (
        <div className="px-4 py-4 space-y-1.5 border-b border-slate-50">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400 mb-2">
            Rendimiento (kpg) · {periodoTexto}
          </p>
          {filas.map((f) => (
            <div key={f.placa} className="flex items-center gap-2 text-[11px]">
              <span className="w-40 truncate text-slate-500" title={f.unidad}>{f.unidad}</span>
              <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500"
                  style={{ width: `${maxKpg > 0 ? Math.max(4, (f.kpg / maxKpg) * 100) : 4}%` }}
                />
              </div>
              <span className="w-16 text-right font-semibold text-slate-700">{numeroZonar(f.kpg)} kpg</span>
            </div>
          ))}
        </div>
      ) : null}

      <div className="max-h-[65vh] overflow-auto">
        <table className="w-full text-xs text-slate-700">
          <thead className="sticky top-0 z-10 bg-white shadow-sm">
            <tr className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400">
              <th className="px-3 py-2.5 font-bold text-left">{agrupar ? 'Área' : 'Unidad'}</th>
              <th className="px-3 py-2.5 font-bold text-left">Período</th>
              <th className="px-3 py-2.5 font-bold text-right">Km conducidos</th>
              <th className="px-3 py-2.5 font-bold text-right">Galones usados</th>
              <th className="px-3 py-2.5 font-bold text-right">Rendimiento (kpg)</th>
            </tr>
          </thead>
          <tbody>
            {filasVistas.map((f) => (
              <tr key={`${f.placa}-${f.unidad}`} className="border-b border-slate-50 hover:bg-slate-50/60">
                <td className="px-3 py-2 font-semibold text-slate-800 whitespace-nowrap">{f.unidad}</td>
                <td className="px-3 py-2 text-slate-600">{periodoTexto}</td>
                <td className="px-3 py-2 text-right">{numeroZonar(f.km)}</td>
                <td className="px-3 py-2 text-right">{numeroZonar(f.usado)}</td>
                <td className="px-3 py-2 text-right font-semibold text-emerald-700">{numeroZonar(f.kpg)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PieTabla filas={filasVistas} totalFilas={total} expandido={expandido} alternar={alternar} />
    </TarjetaReporte>
  );
}

/* ------------------------------------------------------------------ */
/* Sección                                                            */
/* ------------------------------------------------------------------ */

export default function FuelReportsZonar({ vehicles = [], periodo = null, vista = 'disponibilidad' }) {
  // Sin periodo real cargado se usa hoy para que los selectores de fecha
  // arranquen listos y el usuario pueda pedir el reporte de una vez.
  const periodoEfectivo = useMemo(
    () => periodo || { desde: `${hoyLima()}T00:00:00`, hasta: `${hoyLima()}T23:59:59` },
    [periodo],
  );

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <CintaDemo />
          <p className="text-[11px] text-amber-900 leading-snug">
            Este reporte replica el formato de Zonar (Reports → Sensors Reports) y solo se calcula cuando se
            pide. Las cifras son de demostración: todavía no hay una fuente real de nivel de tanque conectada
            en Supabase, así que no deben presentarse como lecturas reales.
          </p>
        </div>
      </div>

      {vista === 'disponibilidad' ? <ReporteDisponibilidad vehiculos={vehicles} periodo={periodoEfectivo} /> : null}
      {vista === 'historial' ? <ReporteHistorial vehiculos={vehicles} periodo={periodoEfectivo} /> : null}
      {vista === 'cambios' ? <ReporteCambios vehiculos={vehicles} periodo={periodoEfectivo} /> : null}
      {vista === 'economia' ? <ReporteEconomia vehiculos={vehicles} periodo={periodoEfectivo} /> : null}
      {vista === 'eficiencia' ? <ReporteEficiencia vehiculos={vehicles} /> : null}
    </div>
  );
}
