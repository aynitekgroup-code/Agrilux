import React, { useEffect, useMemo, useState } from 'react';
import { Database, FileSpreadsheet, Timer, CircleStop, Radio } from 'lucide-react';
import { rangoHoyLima } from '../../../lib/agrotrackFlota';
import {
  segundosDelRango,
  aplicarEventosOficiales,
  coberturaEventosOficiales,
  totalesEventosResumidos,
  formatearHMS,
} from '../../../lib/agrotrackEventosResumidos';
import { useRango, ControlesRango, CuerpoEstado, useLimiteFilas, BotonVerMas, BotonActualizarAhora, useFiltroUnidadGrupo, ControlesFiltroUnidadGrupo, filtrarFilasPorPlaca, RelojEnVivo, useSolicitudReporte, BotonCalcular, AvisoCalcularReporte } from './reportesComunes';
import { completarUnidadesReporte } from '../../../lib/agrotrackReporteFilas.js';
import { codigoArea } from '../../../entities/vehiculo/lib/codigoArea';
import { leerEventosOficiales } from '../../../lib/zonarEventosOficiales';

/**
 * Reporte 15 de Zonar "Eventos resumidos" (FASE 3.6, pedido por el Ing.
 * Carlos Perez): por unidad, cuánto tiempo estuvo en Stop (detenida con el
 * motor apagado), Idle (encendida sin moverse) y Drive (en viaje), con sus
 * porcentajes sobre el rango.
 *
 * Los tres tiempos salen de la MISMA fila diaria del reporte 4 oficial de
 * Zonar, copiada a zonar_eventos_oficiales. No se sustituyen con la actividad
 * derivada de GPS si no existe una fila oficial para la unidad/día.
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
  // El reporte oficial existe independientemente del periodo de GPS local.
  const periodoSelector = useMemo(() => periodo?.hasta ? periodo : { hasta: new Date().toISOString() }, [periodo]);
  const {
    rango, setRango, dia, setDia, mes, setMes, desdeHora, setDesdeHora, hastaHora, setHastaHora,
    consulta: consultaRango, pendienteDeFecha: pendienteRango,
  } = useRango(periodoSelector, 'dia', true);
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
  const [oficiales, setOficiales] = useState([]);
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
    setOficiales([]);
    leerEventosOficiales(empresaId, consulta.desde, consulta.hasta, placa || null)
      .then((resumen) => {
        if (cancelado) return;
        setOficiales(resumen);
        setEstado(resumen.length ? 'ok' : 'vacio');
        setRangoTexto(consulta.texto);
        setGeneradoEn(new Date());
      })
      .catch((e) => {
        if (cancelado) return;
        setOficiales([]);
        setError(e?.message || 'No se pudo cargar el reporte.');
        setEstado('error');
      });
    return () => {
      cancelado = true;
    };
  }, [empresaId, consulta, placa, pendienteDeFecha, solicitado, intento]);

  // Duración real del rango (limitada al periodo cargado): es el denominador
  // de los porcentajes y el Total de cada fila.
  const totalSegundos = useMemo(
    () => segundosDelRango(consulta, modoReporte === 'tiempo-real' ? null : periodo),
    [consulta, periodo, modoReporte],
  );

  const filasCalculadas = useMemo(() => {
    const areaPorPlaca = new Map(unidades.map((u) => [String(u.placa).toUpperCase(), u.area || u.descripcion || u.modelo]));
    const oficial = aplicarEventosOficiales([], filtrarFilasPorPlaca(oficiales, placasFiltro), consulta)
      .map((f) => ({ ...f, unidad: areaPorPlaca.get(String(f.placa).toUpperCase()) || f.unidad }));
    return completarUnidadesReporte(oficial, filtrarFilasPorPlaca(unidades, placasFiltro));
  }, [unidades, placasFiltro, consulta, oficiales]);

  // Tabla limitada a 15 filas; totales, filtros y Excel usan todo.
  const { filasVistas, expandido, alternar, total } = useLimiteFilas(filasCalculadas);

  const totales = useMemo(() => totalesEventosResumidos(filasCalculadas), [filasCalculadas]);
  const diasConReporte = useMemo(() => new Set(filasCalculadas
    .filter((f) => f.origen === 'zonar-oficial').map((f) => f.periodo)).size, [filasCalculadas]);
  const diasDelRango = consulta?.desde && consulta?.hasta
    ? Math.floor((Date.parse(consulta.hasta.slice(0, 10)) - Date.parse(consulta.desde.slice(0, 10))) / 86400000) + 1 : null;
  const { oficiales: filasConOficial, sinOficial } = coberturaEventosOficiales(filasCalculadas);

  const puedeExportar = estado === 'ok' && filasCalculadas.some((f) => f.origen === 'zonar-oficial');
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
                ? 'El día en curso aún no tiene cierre oficial de Zonar; se mostrará Sin dato oficial.'
                : 'Resumen oficial de Zonar por día completo cuando está disponible; sin fila oficial se muestra «Sin dato».'}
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
        {solicitado && (estado === 'ok' || estado === 'vacio') ? (
          <p role="status" className="text-xs text-amber-700">
             Cobertura oficial: {diasConReporte} de {diasDelRango || '—'} día(s) del rango;
             {' '}{filasConOficial} fila(s) con cierre oficial.
             {diasDelRango === 1 && sinOficial > 0
               ? ` ${sinOficial} unidad(es) sin cierre oficial: se muestran sin dato, no como 0 ni como Stop.`
               : ''}
             {diasDelRango !== 1 ? ' Un día con datos no acredita cobertura de todas sus unidades.' : ''}
             {diasDelRango && diasConReporte < diasDelRango ? ' El resto aún no está importado o no tiene cierre oficial; no se muestra como cero.' : ''}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-50 p-0.5" role="group" aria-label="Modo del reporte">
            <button
              type="button"
              onClick={() => setModoReporte('tiempo-real')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-semibold transition-colors ${
                modoReporte === 'tiempo-real' ? 'bg-forest text-white' : 'text-slate-500 hover:text-forest'
              }`}
               title="El proveedor todavía no ha cerrado el resumen oficial del día de hoy"
            >
               <Radio size={13} /> Hoy (sin cierre oficial)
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
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-700">
              {generadoEn ? 'Sin cierre oficial del día; consulta histórica al día siguiente' : 'Sin cierre oficial del día'}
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
        mensajeVacio={`Zonar no devolvió un resumen oficial de día completo en ${rangoTexto || 'el rango elegido'}${placa ? ` para la unidad ${placa}` : ''}. Prueba con un día cerrado o con “Todas las unidades”.`}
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
                    <th className="px-3 py-2.5 font-bold text-left">Fuente</th>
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
                      <td className={`px-3 py-1 whitespace-nowrap text-[10px] font-semibold ${fila.origen === 'zonar-oficial' ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {fila.origen === 'zonar-oficial' ? 'Zonar oficial' : 'Sin dato oficial'}
                      </td>
                      <CeldaTiempo segundos={fila.stop} pct={fila.pct_stop} clase="text-slate-700" />
                      <CeldaTiempo segundos={fila.idle} pct={fila.pct_idle} clase="text-amber-600" />
                      <CeldaTiempo segundos={fila.drive} pct={fila.pct_drive} clase="text-emerald-700" />
                      <CeldaTiempo segundos={fila.total} pct={null} clase="text-slate-800" />
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 text-slate-700 font-bold">
                     <td className="px-3 py-2.5" colSpan={4}>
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
              Solo se suman filas oficiales completas del proveedor. Los días parciales y las unidades sin fila oficial no se estiman ni se atribuyen a Stop.
            </p>
          </>
        ) : null}
      </CuerpoEstado>

      <p className="px-4 py-2.5 text-[10px] text-slate-400 border-t border-slate-50 leading-relaxed">
        {fuente === 'real' ? (
          <span className="inline-flex items-center gap-1">
             <Database size={10} /> Copia de días cerrados del reporte 4 de Zonar, importada por el agente local con su fecha de sincronización.
          </span>
        ) : (
          'Aún no hay datos reales para esta empresa.'
        )}
        <span className="block mt-0.5">
          Stop, Idle y Drive provienen juntos del reporte 4 «Eventos resumidos» de Zonar. No se usan geocercas ni se completan huecos con estimaciones · hora de Perú.
        </span>
      </p>
    </div>
  );
}
