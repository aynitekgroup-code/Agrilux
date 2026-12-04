import React, { useEffect, useMemo, useState } from 'react';
import { Database, FileSpreadsheet, Timer, CircleStop, Radio } from 'lucide-react';
import { obtenerActividadFlota, rangoHoyLima } from '../../../lib/agrotrackFlota';
import {
  segundosDelRango,
  segundosDelDia,
  calcularEventosResumidos,
  combinarStopObservado,
  totalesEventosResumidos,
  formatearHMS,
} from '../../../lib/agrotrackEventosResumidos';
import { useRango, ControlesRango, CuerpoEstado, useLimiteFilas, BotonVerMas, BotonActualizarAhora, useFiltroUnidadGrupo, ControlesFiltroUnidadGrupo, filtrarFilasPorPlaca, RelojEnVivo, useSolicitudReporte, BotonCalcular, AvisoCalcularReporte } from './reportesComunes';
import { completarUnidadesReporte } from '../../../lib/agrotrackReporteFilas.js';
import { codigoArea } from '../../../lib/agrotrackVisitasDia';
import { leerStopObservado } from '../../../lib/stopObservado';

/**
 * Reporte 15 de Zonar "Eventos resumidos" (FASE 3.6, pedido por el Ing.
 * Carlos Perez): por unidad, cuánto tiempo estuvo en Stop (detenida con el
 * motor apagado), Idle (encendida sin moverse) y Drive (en viaje), con sus
 * porcentajes sobre el rango.
 *
 * Los segundos salen de la RPC agrotrack_actividad_flota (agrupar 'unidad'):
 * Drive = viaje_segundos, Idle = ralenti_segundos y Stop queda sin dato si la
 * fuente no entrega tiempo apagado observado. Solo se descargan filas ya
 * agregadas por SQL (una por unidad), nunca las +100 mil posiciones.
 */
const COLUMNAS = [
  { id: 'stop', label: 'Stop' },
  { id: 'idle', label: 'Idle' },
  { id: 'drive', label: 'Drive' },
  { id: 'total', label: 'Total' },
];

function CeldaTiempo({ segundos, pct, clase }) {
  if (segundos == null) return <td className="px-3 py-1 text-right text-slate-300">—</td>;
  return (
    <td className="px-3 py-1 text-right whitespace-nowrap tabular-nums">
      <span className={`font-semibold ${clase}`}>{formatearHMS(segundos)}</span>
      {pct != null ? <span className="ml-1.5 text-[10px] font-medium text-slate-500">{pct}%</span> : null}
    </td>
  );
}

export default function FleetEventsSummary({ empresaId, periodo = null, fuente = 'real', vehicles = [] }) {
  const {
    rango, setRango, dia, setDia, mes, setMes, desdeHora, setDesdeHora, hastaHora, setHastaHora,
    consulta: consultaRango, pendienteDeFecha: pendienteRango,
  } = useRango(periodo);
  const {
    mostrar,
    setMostrar,
    opcionFiltro,
    setOpcionFiltro,
    gruposInfo,
    opcionesGrupos,
    unidades,
    placasFiltro,
  } = useFiltroUnidadGrupo({ vehicles, empresaId });
  const placa = mostrar === 'unidades' ? opcionFiltro : '';
  // 02/12/2026 (pedido del cliente): el reporte solo se ejecuta cuando se
  // solicita; al entrar a la pantalla no se consulta nada.
  const { solicitado, solicitar } = useSolicitudReporte('eventos-resumidos');
  const [estado, setEstado] = useState('inactivo');
  const [intento, setIntento] = useState(0);
  const [filas, setFilas] = useState([]);
  const [stopObservado, setStopObservado] = useState([]);
  const [avisoStop, setAvisoStop] = useState('');
  const [error, setError] = useState(null);
  const [rangoTexto, setRangoTexto] = useState('');
  const [descargaError, setDescargaError] = useState(null);
  const [generadoEn, setGeneradoEn] = useState(null);
  const [modoReporte, setModoReporte] = useState('historico');
  const [ahora, setAhora] = useState(() => new Date());

  // El rango de hoy se actualiza al cambiar de modo o solicitar el reporte.
  useEffect(() => {
    if (modoReporte === 'tiempo-real') setAhora(new Date());
  }, [modoReporte]);

  const consulta = useMemo(
    () => (modoReporte === 'tiempo-real' ? rangoHoyLima(ahora) : consultaRango),
    [modoReporte, ahora, consultaRango],
  );

  const pendienteDeFecha = modoReporte === 'tiempo-real' ? !consulta.desde : pendienteRango;

  // "23/11/2026" para el contador del día que se está leyendo.
  const fechaLecturaTexto = useMemo(() => {
    const [anio, mes, dia] = String(consulta?.fecha || '').split('-');
    return dia && mes && anio ? `${dia}/${mes}/${anio}` : 'Hoy';
  }, [consulta?.fecha]);

  const textoActualizacion = modoReporte === 'tiempo-real'
    ? 'se actualiza al solicitarlo'
    : 'se actualiza al cambiar el rango o con Actualizar';

  useEffect(() => {
    if (!empresaId || pendienteDeFecha || !solicitado) {
      // Nunca dejar "Calculando..." colgado: si el rango aún no está listo
      // (o cambió a uno pendiente), volvemos a inactivo para que la tarjeta
      // muestre el mensaje de espera en lugar de girar para siempre.
      // Sin solicitud no se manda NADA a la base.
      setEstado((prev) => (prev === 'cargando' ? 'inactivo' : prev));
      return undefined;
    }
    let cancelado = false;
    setEstado('cargando');
    setError(null);
    setStopObservado([]);
    setAvisoStop('');
    obtenerActividadFlota(empresaId, {
      desde: consulta.desde,
      hasta: consulta.hasta,
      placa: placa || null,
      agrupar: 'dia',
    })
      .then(async (resultado) => {
        if (cancelado) return;
        if (resultado.length >= 1000) throw new Error('El reporte alcanzó el límite de filas. Reduce el rango para evitar resultados incompletos.');
        try {
          const observaciones = await leerStopObservado(empresaId, consulta.desde, consulta.hasta, placa || null);
          if (cancelado) return;
          setStopObservado(observaciones);
        } catch {
          if (cancelado) return;
          setAvisoStop('Stop observado no disponible. Revisar la función SQL o reducir el rango; Idle y Drive siguen visibles.');
        }
        setFilas(resultado);
        setEstado(resultado.length ? 'ok' : 'vacio');
        setRangoTexto(consulta.texto);
        setGeneradoEn(new Date());
      })
      .catch((e) => {
        if (cancelado) return;
        setFilas([]);
        setError(e?.message || 'No se pudo cargar el reporte.');
        setEstado('error');
      });
    return () => {
      cancelado = true;
    };
  }, [empresaId, consulta, placa, pendienteDeFecha, solicitado, intento]);

  const filasFiltradas = useMemo(
    () => filtrarFilasPorPlaca(filas, placasFiltro, (fila) => fila?.placa),
    [filas, placasFiltro],
  );

  // Duración real del rango (limitada al periodo cargado): es el denominador
  // de los porcentajes y el Total de cada fila.
  const totalSegundos = useMemo(
    () => segundosDelRango(consulta, modoReporte === 'tiempo-real' ? null : periodo),
    [consulta, periodo, modoReporte],
  );

  const filasCalculadas = useMemo(() => combinarStopObservado(completarUnidadesReporte(
    filasFiltradas, filtrarFilasPorPlaca(unidades, placasFiltro),
  ).map((fila) => {
    const duracion = segundosDelDia(fila.periodo, consulta, modoReporte === 'tiempo-real' ? null : periodo);
    const sinDatos = fila.sin_datos_rango || Number(fila.posiciones) === 0;
    return calcularEventosResumidos([{ ...fila, sin_datos_rango: sinDatos }], duracion)[0];
  }), stopObservado), [filasFiltradas, unidades, placasFiltro, consulta, modoReporte, periodo, stopObservado]);

  // Tabla limitada a 15 filas; totales, filtros y Excel usan todo.
  const { filasVistas, expandido, alternar, total } = useLimiteFilas(filasCalculadas);

  const totales = useMemo(() => totalesEventosResumidos(filasCalculadas), [filasCalculadas]);

  const puedeExportar = (estado === 'ok' || estado === 'vacio') && filasCalculadas.length > 0 && totalSegundos > 0;
  const mensajePendiente =
    rango === 'todo' && !periodo?.desde
      ? 'Esta empresa todavía no tiene periodo cargado en agrotrack_posiciones, así que no hay cifras que mostrar.'
      : 'Esperando el periodo cargado para precargar el selector…';

  // El XLSX se importa bajo demanda: la librería pesa ~430 kB y solo se
  // necesita cuando el usuario pide el archivo.
  const descargarExcel = async () => {
    setDescargaError(null);
    try {
      const { exportarEventosResumidosExcel } = await import('../../../lib/exportExcel');
      exportarEventosResumidosExcel(filasCalculadas, { totalSegundos, rangoTexto, placa, calculadas: true });
    } catch (e) {
      setDescargaError(e?.message || 'No se pudo generar el archivo de Excel.');
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm min-w-0">
      <div className="p-4 sm:p-5 border-b border-slate-50 space-y-3">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <Timer size={17} />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900">Eventos resumidos (Stop / Idle / Drive)</h2>
            <p className="text-xs text-slate-500">
              {modoReporte === 'tiempo-real'
                ? 'Vista Agrilux comparable con el reporte 15 de Zonar; los criterios y la cobertura pueden diferir en el día en curso.'
                : 'Vista Agrilux comparable con el reporte 15 de Zonar; no es el resumen oficial del proveedor.'}
            </p>
            {generadoEn ? (
              <p className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide"
                  title="Reloj de Perú. No indica la antigüedad del dato: para eso mira «leído hace instantes»"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
                  Hora Perú <RelojEnVivo />
                </span>
                <span>
                  Generado: {generadoEn.toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })}
                  {modoReporte === 'tiempo-real' ? ` · Día en lectura: ${fechaLecturaTexto}` : ''}
                  {' · '}{textoActualizacion}
                </span>
              </p>
            ) : null}
          </div>
          <div className="ml-auto flex items-center gap-2">
            {fuente === 'real' && rangoTexto ? (
              <span className="hidden lg:inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                <Database size={12} /> Datos reales: {rangoTexto}
              </span>
            ) : null}
            <BotonCalcular
              onClick={() => { if (modoReporte === 'tiempo-real') setAhora(new Date()); solicitado ? setIntento((n) => n + 1) : solicitar(); }}
              cargando={estado === 'cargando'}
              disabled={pendienteDeFecha || !empresaId}
              etiqueta={solicitado ? 'Recalcular' : 'Calcular reporte'}
            />
            <BotonActualizarAhora onClick={() => { if (modoReporte === 'tiempo-real') setAhora(new Date()); solicitado ? setIntento((n) => n + 1) : solicitar(); }} disabled={estado === 'cargando' || pendienteDeFecha} cargando={estado === 'cargando'} />
            <button
              type="button"
              onClick={descargarExcel}
              disabled={!puedeExportar}
              className="inline-flex items-center gap-1.5 rounded-lg border border-forest bg-forest px-2.5 py-1.5 text-[11px] font-semibold text-white hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <FileSpreadsheet size={13} /> Descargar Excel
            </button>
          </div>
        </div>
        {descargaError ? <p className="text-[10px] text-red-600">{descargaError}</p> : null}
        {avisoStop ? <p role="status" className="text-xs text-amber-700">{avisoStop}</p> : null}

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-50 p-0.5" role="group" aria-label="Modo del reporte">
            <button
              type="button"
              onClick={() => setModoReporte('tiempo-real')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-semibold transition-colors ${
                modoReporte === 'tiempo-real' ? 'bg-forest text-white' : 'text-slate-500 hover:text-forest'
              }`}
               title="Estimación Agrilux con las posiciones Zonar sincronizadas; consultar bajo demanda"
            >
               <Radio size={13} className={modoReporte === 'tiempo-real' ? 'animate-pulse' : ''} /> Hoy (Zonar sincronizado)
            </button>
            <button
              type="button"
              onClick={() => setModoReporte('historico')}
              className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold transition-colors ${
                modoReporte === 'historico' ? 'bg-forest text-white' : 'text-slate-500 hover:text-forest'
              }`}
            >
              Histórico por rango
            </button>
          </div>
          {modoReporte === 'tiempo-real' ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-700">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
              {generadoEn ? 'Consulta actualizada · ver hora de generación' : 'Esperando primera lectura'}
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-end gap-3">
          {modoReporte !== 'tiempo-real' ? (
            <ControlesRango rango={rango} setRango={setRango} dia={dia} setDia={setDia} mes={mes} setMes={setMes} desdeHora={desdeHora} setDesdeHora={setDesdeHora} hastaHora={hastaHora} setHastaHora={setHastaHora} />
          ) : null}
          <ControlesFiltroUnidadGrupo
            mostrar={mostrar}
            setMostrar={setMostrar}
            opcionFiltro={opcionFiltro}
            setOpcionFiltro={setOpcionFiltro}
            unidades={unidades}
            opcionesGrupos={opcionesGrupos}
            gruposInfo={gruposInfo}
          />
        </div>
      </div>

      {!pendienteDeFecha && !solicitado ? (
        <AvisoCalcularReporte onCalcular={solicitar} />
      ) : null}

      <CuerpoEstado
        pendienteDeFecha={pendienteDeFecha}
        mensajePendiente={mensajePendiente}
        estado={estado}
        error={error}
        onReintentar={() => setIntento((n) => n + 1)}
        mensajeVacio={`No hay posiciones en ${rangoTexto || 'el rango elegido'}${placa ? ` para la unidad ${placa}` : ''}. Prueba con otro día/mes o con “Todas las unidades”.`}
        childrenCuandoVacio={filasCalculadas.length > 0}
      >
        {solicitado && (estado === 'ok' || estado === 'vacio') && filasCalculadas.length ? (
          <>
            <div className="max-h-[65vh] overflow-auto">
              <table className="w-full text-xs text-slate-700">
                <thead className="sticky top-0 z-10 bg-white shadow-sm">
                  <tr className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400">
                    <th className="px-3 py-2.5 font-bold text-left">Placa</th>
                    <th className="px-3 py-2.5 font-bold text-left">Área</th>
                    <th className="px-3 py-2.5 font-bold text-left">Fecha</th>
                    {COLUMNAS.map((col) => (
                      <th key={col.id} className="px-3 py-2.5 font-bold text-right">
                        {col.id === 'stop' ? (
                          <span className="inline-flex items-center gap-1">
                            <CircleStop size={10} className="opacity-60" /> {col.label}
                          </span>
                        ) : (
                          col.label
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filasVistas.map((fila) => (
                    <tr key={`${fila.placa}-${fila.periodo || 'sin-datos'}`} className="border-b border-slate-50 hover:bg-slate-50/60">
                      <td className="px-3 py-1 whitespace-nowrap">
                        <span className="font-bold text-slate-800">{fila.placa}</span>
                        {fila.sin_datos_rango ? <span className="ml-2 text-[10px] text-amber-700">Sin datos</span> : null}
                      </td>
                      <td className="px-3 py-1 text-slate-600">{codigoArea(fila.unidad, fila.placa) || '—'}</td>
                      <td className="px-3 py-1 text-slate-600">{fila.periodo || 'Sin dato'}</td>
                      <CeldaTiempo segundos={fila.stop} pct={fila.pct_stop} clase="text-slate-700" />
                      <CeldaTiempo segundos={fila.idle} pct={fila.pct_idle} clase="text-amber-600" />
                      <CeldaTiempo segundos={fila.drive} pct={fila.pct_drive} clase="text-emerald-700" />
                      <CeldaTiempo segundos={fila.total} pct={null} clase="text-slate-800" />
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 text-slate-700 font-bold">
                    <td className="px-3 py-2.5" colSpan={3}>
                      Totales de {filasCalculadas.length} fila{filasCalculadas.length === 1 ? '' : 's'}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {totales.stop != null ? formatearHMS(totales.stop) : '—'}
                      <span className="ml-1.5 text-[10px] font-normal text-slate-500">
                        {totales.pct_stop != null ? `${totales.pct_stop}%` : '—'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right text-amber-600">
                      {totales.total > 0 ? formatearHMS(totales.idle) : '—'}
                      <span className="ml-1.5 text-[10px] font-normal text-slate-500">
                        {totales.pct_idle != null ? `${totales.pct_idle}%` : '—'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right text-emerald-700">
                      {totales.total > 0 ? formatearHMS(totales.drive) : '—'}
                      <span className="ml-1.5 text-[10px] font-normal text-slate-500">
                        {totales.pct_drive != null ? `${totales.pct_drive}%` : '—'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">{totales.total > 0 ? formatearHMS(totales.total) : '—'}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <BotonVerMas expandido={expandido} onAlternar={alternar} total={total} />

            <p className="px-4 py-2 text-[10px] text-slate-400 border-t border-slate-50">
              Total del rango: {formatearHMS(totalSegundos)} · Stop observado solo entre marcas consecutivas de detención (máx. 10 min); los huecos sin GPS no son Stop. No equivale al Stop oficial de Zonar.
            </p>
          </>
        ) : null}
      </CuerpoEstado>

      <p className="px-4 py-2.5 text-[10px] text-slate-400 border-t border-slate-50 leading-relaxed">
        {fuente === 'real' ? (
          <span className="inline-flex items-center gap-1">
            <Database size={10} /> Cifras de SQL sobre public.agrotrack_posiciones (agrotrack_actividad_flota); Stop/Idle/Drive derivados de esas filas agregadas.
          </span>
        ) : (
          'Aún no hay datos reales para esta empresa.'
        )}
        <span className="block mt-0.5">
          Drive: encendido y &gt; 5 km/h · Idle: encendido y ≤ 5 km/h · Stop observado: solo intervalos con dos eventos de detención consecutivos y hasta 10 min; sin evidencia queda sin dato · hora de Perú.
        </span>
      </p>
    </div>
  );
}
