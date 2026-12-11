import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Loader2 } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { hoyLima, useLimiteFilas, BotonVerMas, ControlesFiltroUnidadGrupo } from './reportesComunes';
import { estadosResumenHunter, resumenHunterSinDuracion, segundosDuracionHunter } from '../../../lib/hunterResumenDisponible';
import { formatearHMS } from '../../../lib/agrotrackEventosResumidos';
import {
  formatearCeldaReporte,
  numeroHunter,
  ordenarFilasReporte,
  totalesReporte,
} from '../../../features/agrotrack-fleet/lib/hunterReportesPuro';

const fecha = (v) => new Date(v).toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' });
const diaLima = (v) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(v));
const fechaAnterior = (dia, n) => new Date(Date.parse(`${dia}T12:00:00Z`) - n * 86400000).toISOString().slice(0, 10);
/** El día más reciente que Hunter puede tener cerrado. */
const ayerLima = () => fechaAnterior(hoyLima(), 1);

async function leerResumenes(empresaId, desde, hasta) {
  const filas = [];
  for (let offset = 0; ; offset += 200) {
    const { data, error } = await supabase.rpc('agrotrack_hunter_actividad', {
      p_empresa_id: empresaId, p_desde: `${desde}T00:00:00-05:00`,
      p_hasta: `${hasta}T23:59:59-05:00`, p_offset: offset, p_limite: 200,
    });
    if (error) throw error;
    filas.push(...(data || []));
    if (!data || data.length < 200) return filas;
    if (offset >= 9800) throw new Error('Se alcanzó el límite de filas; reduce el rango.');
  }
}

const CONFIG = {
  actividad: {
    titulo: 'Reporte de actividad',
    columnas: [
      { key: 'unidad', label: 'Placa', tipo: 'texto' },
      { key: 'area', label: 'Área', tipo: 'texto' },
      { key: 'periodo', label: 'Período', tipo: 'texto' },
      { key: 'km', label: 'Recorrido (km)', tipo: 'km', total: 'suma' },
      { key: 'prendido', label: 'Horas prendido', tipo: 'horas', total: 'suma' },
      { key: 'viaje', label: 'Hora de viaje', tipo: 'hms', total: 'suma' },
      { key: 'ralenti', label: 'Ralentí', tipo: 'hms', total: 'suma' },
      { key: 'velMax', label: 'Vel. máx.', tipo: 'num', total: 'max' },
      { key: 'alertas', label: 'Alertas', tipo: 'num', total: 'suma' },
    ],
  },
  eventos: {
    titulo: 'Eventos resumidos (Stop / Idle / Drive)',
    columnas: [
      { key: 'unidad', label: 'Unidad', tipo: 'texto' },
      { key: 'area', label: 'Área', tipo: 'texto' },
      { key: 'periodo', label: 'Período', tipo: 'texto' },
      { key: 'stop', label: 'Stop', tipo: 'hms', total: 'suma' },
      { key: 'idle', label: 'Idle', tipo: 'hms', total: 'suma' },
      { key: 'drive', label: 'Drive', tipo: 'hms', total: 'suma' },
      { key: 'total', label: 'Total', tipo: 'hms', total: 'suma' },
    ],
  },
  kilometros: { titulo: 'Kilómetros diarios por unidad', columnas: [] },
};

/**
 * Reportes equivalentes de Hunter 360. Los valores provienen de resúmenes
 * agrupados Hunter guardados; nunca de Zonar. Se calcula solo al solicitarlo.
 * Las columnas y los totales replican el reporte de Zonar equivalente.
 */
export default function HunterReportesEquivalentes({ empresaId, tipo }) {
  const config = CONFIG[tipo];
  const [desde, setDesde] = useState(ayerLima);
  const [hasta, setHasta] = useState(ayerLima);
  const [resultado, setResultado] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [exportError, setExportError] = useState('');
  const [padron, setPadron] = useState([]);
  const [mostrar, setMostrar] = useState('unidades');
  const [opcionFiltro, setOpcionFiltro] = useState('');
  const [orden, setOrden] = useState({ key: 'unidad', dir: 'asc' });
  const [generadoEn, setGeneradoEn] = useState(null);

  // Padrón y grupos son tablas pequeñas: sirven para el filtro y para mostrar
  // qué unidades NO tienen resumen. No se calcula ningún estado aquí.
  useEffect(() => {
    if (!empresaId) { setPadron([]); return undefined; }
    let vivo = true;
    Promise.all([
      supabase.from('agrotrack_hunter_estado_vivo').select('equipo_id,unidad').eq('empresa_id', empresaId).order('unidad').limit(1000),
      supabase.from('agrotrack_hunter_areas').select('equipo_id,area').eq('empresa_id', empresaId).limit(1000),
      supabase.from('agrotrack_hunter_grupos').select('equipo_id,grupo').eq('empresa_id', empresaId).limit(2000),
    ]).then(([vivoQ, areasQ, gruposQ]) => {
      if (!vivo) return;
      if (vivoQ.error) { setPadron([]); return; }
      const areas = new Map((areasQ.data || []).map((a) => [String(a.equipo_id), a.area]));
      const grupos = new Map();
      for (const g of gruposQ.data || []) {
        const id = String(g.equipo_id);
        if (!grupos.has(id)) grupos.set(id, []);
        grupos.get(id).push(g.grupo);
      }
      setPadron((vivoQ.data || []).map((u) => ({
        id: String(u.equipo_id),
        nombre: u.unidad || String(u.equipo_id),
        area: areas.get(String(u.equipo_id)) || '',
        grupos: grupos.get(String(u.equipo_id)) || [],
      })));
    }).catch(() => { if (vivo) setPadron([]); });
    return () => { vivo = false; };
  }, [empresaId]);

  async function calcular() {
    if (!empresaId || !hasta || (tipo !== 'kilometros' && (!desde || desde > hasta))) return;
    const inicio = tipo === 'kilometros' ? fechaAnterior(hasta, 6) : desde;
    setCargando(true); setError(''); setResultado(null); setExportError(''); setGeneradoEn(null);
    try {
      const [resumenes, areas] = await Promise.all([
        leerResumenes(empresaId, inicio, hasta),
        supabase.from('agrotrack_hunter_areas').select('equipo_id,area').eq('empresa_id', empresaId).limit(1000),
      ]);
      if (areas.error) throw areas.error;
      const porArea = new Map((areas.data || []).map((a) => [String(a.equipo_id), a.area]));
      setResultado({ resumenes, porArea, desde: inicio, hasta });
      setGeneradoEn(new Date());
      setOrden({ key: 'unidad', dir: 'asc' });
    } catch (e) {
      setError(e.message || 'No se pudo consultar Hunter.');
    } finally {
      setCargando(false);
    }
  }

  const dias = useMemo(
    () => (resultado && tipo === 'kilometros'
      ? Array.from({ length: 7 }, (_, i) => fechaAnterior(resultado.hasta, 6 - i))
      : []),
    [resultado, tipo],
  );

  const columnas = useMemo(() => {
    if (tipo !== 'kilometros') return config.columnas;
    return [
      { key: 'unidad', label: 'Unidad', tipo: 'texto' },
      { key: 'area', label: 'Área', tipo: 'texto' },
      ...dias.map((d) => ({ key: d, label: d, tipo: 'km', total: 'suma' })),
    ];
  }, [tipo, config, dias]);

  // Una fila por resumen guardado (actividad/eventos) o por unidad-día (km).
  const filas = useMemo(() => {
    if (!resultado) return [];
    const { resumenes, porArea } = resultado;

    if (tipo === 'kilometros') {
      const unidades = new Map();
      for (const u of padron) unidades.set(u.id, { nombre: u.nombre, dias: {} });
      for (const r of resumenes) {
        const id = String(r.equipo_id);
        if (!unidades.has(id)) unidades.set(id, { nombre: r.unidad || id, dias: {} });
        const d = diaLima(r.desde);
        const inicioDia = Date.parse(`${d}T00:00:00-05:00`);
        const finDia = Date.parse(`${d}T23:59:59-05:00`);
        if (Date.parse(r.desde) !== inicioDia || Date.parse(r.hasta) !== finDia) continue;
        // No sumar ni elegir arbitrariamente resúmenes superpuestos.
        const u = unidades.get(id);
        u.dias[d] = d in u.dias
          ? 'Duplicado: revisar'
          : resumenHunterSinDuracion(r.resumen) ? 'Sin duración informada' : numeroHunter(r.resumen?.distancia);
      }
      return [...unidades.entries()]
        .sort((a, b) => a[1].nombre.localeCompare(b[1].nombre, 'es', { numeric: true }))
        .map(([id, u]) => {
          const fila = { clave: id, equipoId: id, unidad: u.nombre, area: porArea.get(id) || '—' };
          for (const d of dias) fila[d] = u.dias[d] ?? null;
          return fila;
        });
    }

    return resumenes.map((r) => {
      const id = String(r.equipo_id);
      const base = {
        clave: `${id}-${r.desde}`,
        equipoId: id,
        unidad: r.unidad || id,
        area: porArea.get(id) || '—',
        periodo: `${fecha(r.desde)} – ${fecha(r.hasta)}`,
      };
      if (resumenHunterSinDuracion(r.resumen)) {
        return { ...base, ...Object.fromEntries(columnas.slice(3).map((c) => [c.key, null])) };
      }
      if (tipo === 'eventos') {
        // Stop = detenido − ralentí, Idle = ralentí, Drive = movimiento.
        const e = estadosResumenHunter(r.resumen);
        return { ...base, stop: e?.stop ?? null, idle: e?.idle ?? null, drive: e?.drive ?? null, total: e?.total ?? null };
      }
      return {
        ...base,
        km: numeroHunter(r.resumen?.distancia),
        prendido: numeroHunter(r.resumen?.motor),
        viaje: segundosDuracionHunter(r.resumen?.movimiento),
        ralenti: segundosDuracionHunter(r.resumen?.ralenti),
        velMax: numeroHunter(r.resumen?.velocidad_maxima),
        alertas: numeroHunter(r.resumen?.alertas),
      };
    });
  }, [resultado, tipo, padron, dias, columnas]);

  const esUnDia = tipo !== 'kilometros' && Boolean(resultado) && resultado.desde === resultado.hasta;

  // En un día cerrado, una unidad del padrón sin resumen se muestra como
  // «sin resumen», no se omite (omitirla parecería que no existe).
  const sinResumen = useMemo(() => {
    if (!resultado || tipo === 'kilometros' || !esUnDia || !padron.length) return [];
    const con = new Set(resultado.resumenes.map((r) => String(r.equipo_id)));
    return padron
      .filter((u) => !con.has(u.id))
      .map((u) => {
        const fila = { clave: `sin-${u.id}`, equipoId: u.id, unidad: u.nombre, area: u.area || '—', periodo: '—', sinResumen: true };
        for (const c of columnas.slice(3)) fila[c.key] = null;
        return fila;
      });
  }, [resultado, tipo, esUnDia, padron, columnas]);

  const todas = useMemo(() => [...filas, ...sinResumen], [filas, sinResumen]);

  const gruposDeUnidad = useMemo(() => new Map(padron.map((u) => [u.id, u.grupos || []])), [padron]);
  const opcionesGrupos = useMemo(
    () => [...new Set(padron.flatMap((u) => u.grupos || []))].sort((a, b) => a.localeCompare(b, 'es')),
    [padron],
  );

  const filasFiltradas = useMemo(() => {
    let lista = todas;
    if (opcionFiltro) {
      lista = mostrar === 'unidades'
        ? lista.filter((f) => f.equipoId === opcionFiltro)
        : lista.filter((f) => (gruposDeUnidad.get(f.equipoId) || []).includes(opcionFiltro));
    }
    const q = busqueda.trim().toLocaleLowerCase('es');
    if (q) {
      lista = lista.filter((f) => `${f.unidad} ${f.area} ${f.periodo || ''}`.toLocaleLowerCase('es').includes(q));
    }
    return lista;
  }, [todas, opcionFiltro, mostrar, gruposDeUnidad, busqueda]);

  const columnaOrden = columnas.find((c) => c.key === orden.key) || columnas[0];
  const filasOrdenadas = useMemo(
    () => ordenarFilasReporte(filasFiltradas, columnaOrden, orden.dir),
    [filasFiltradas, columnaOrden, orden.dir],
  );
  const { filasVistas, expandido, alternar, total } = useLimiteFilas(filasOrdenadas);
  const totales = useMemo(() => totalesReporte(filasFiltradas, columnas), [filasFiltradas, columnas]);
  // Filas con al menos una métrica numérica: las que realmente suman al pie.
  const filasConDato = useMemo(
    () => filasOrdenadas.filter((f) => columnas.some((c) => c.total && typeof f[c.key] === 'number')).length,
    [filasOrdenadas, columnas],
  );

  const cobertura = useMemo(() => {
    if (!resultado) return null;
    const con = new Set(resultado.resumenes.map((r) => String(r.equipo_id)));
    const totalPadron = padron.length;
    const sin = padron.filter((u) => !con.has(u.id)).length;
    return { total: totalPadron, con: totalPadron - sin, sin };
  }, [resultado, padron]);

  const alternarOrden = (col) => {
    setOrden((prev) => (prev.key === col.key
      ? { key: col.key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
      : { key: col.key, dir: col.tipo === 'texto' ? 'asc' : 'desc' }));
  };

  async function exportar() {
    if (!filasOrdenadas.length) return;
    setExportError('');
    try {
      const { exportarTablaExcel } = await import('../../../lib/exportExcelReportes');
      const objetos = filasOrdenadas.map((f) => {
        const o = {};
        for (const c of columnas) o[c.label] = formatearCeldaReporte(c.tipo, f[c.key], { formatearHMS });
        return o;
      });
      await exportarTablaExcel(`Agrilux_Hunter_${tipo}`, objetos, {
        columnas: columnas.map((c) => [c.label, c.label]),
        modelo: `${config.titulo} · Hunter 360`,
        criterio: [
          { Concepto: 'Fuente', Detalle: 'Resúmenes agrupados Hunter guardados; cobertura potencialmente incompleta.' },
          { Concepto: 'Período', Detalle: `${resultado.desde} a ${resultado.hasta} · hora Perú` },
          {
            Concepto: 'Cobertura',
            Detalle: cobertura
              ? `${cobertura.con} de ${cobertura.total} unidades del padrón con al menos un resumen; ${cobertura.sin} sin resumen.`
              : 'Padrón de unidades no disponible.',
          },
          { Concepto: 'Advertencia', Detalle: 'Una fila ausente no significa cero ni que la máquina no trabajó. Para pagos se requieren partes de campo validados.' },
        ],
      });
    } catch (e) {
      setExportError(e.message || 'No se pudo generar el Excel.');
    }
  }

  const titulo = config.titulo;
  const celda = (fila, col) => formatearCeldaReporte(col.tipo, fila[col.key], { formatearHMS });

  return <section className="space-y-4 rounded-xl border bg-white p-4">
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="text-lg font-bold">{titulo}</h2>
      <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs text-emerald-800">Hunter 360</span>
      <button type="button" onClick={exportar} disabled={!filasOrdenadas.length} className="ml-auto rounded border px-3 py-2 text-sm disabled:opacity-40">Descargar Excel</button>
    </div>
    <p className="text-sm text-slate-600">Datos de resúmenes originales de Hunter guardados en Agrilux; no se consulta Zonar. Se muestran únicamente períodos completos guardados.</p>
    <p role="note" className="rounded bg-amber-50 p-2 text-xs text-amber-900">La cobertura de resúmenes puede ser incompleta: una fila ausente no significa cero ni que la máquina no trabajó. Para pagos se requieren partes de campo validados.</p>
    <p className="text-xs text-slate-600">Un resumen Hunter con duración total cero no acredita datos del período; se muestra sin métricas en vez de interpretarlo como inactividad.</p>
    {tipo === 'eventos' && <p className="text-xs text-amber-800">Equivalencia Hunter: Stop = detenido − ralentí; Idle = ralentí; Drive = movimiento. Son campos del resumen original de Hunter, no una estimación por posiciones; si la suma no cuadra con el total, se muestra «—».</p>}

    <div className="flex flex-wrap items-end gap-3 text-sm">
      {tipo !== 'kilometros' && <label>Desde (Perú)<input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className="block rounded border p-2" /></label>}
      <label>{tipo === 'kilometros' ? 'Último día de la semana' : 'Hasta (Perú)'}<input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className="block rounded border p-2" /></label>
      <ControlesFiltroUnidadGrupo
        mostrar={mostrar}
        setMostrar={(modo) => { if (modo === mostrar) return; setMostrar(modo); setOpcionFiltro(''); }}
        opcionFiltro={opcionFiltro}
        setOpcionFiltro={setOpcionFiltro}
        unidades={padron.map((u) => ({ placa: u.id, descripcion: u.nombre }))}
        opcionesGrupos={opcionesGrupos}
      />
      <label>Buscar unidad o área<input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} className="block rounded border p-2" /></label>
      <button type="button" onClick={calcular} disabled={cargando || !empresaId || !hasta || (tipo !== 'kilometros' && (!desde || desde > hasta))} className="rounded bg-forest px-3 py-2 font-semibold text-white disabled:opacity-40">
        {cargando && <Loader2 size={14} className="mr-1 inline animate-spin" />}
        {cargando ? 'Consultando…' : (resultado ? 'Recalcular' : 'Calcular reporte')}
      </button>
    </div>

    {!resultado && !cargando && !error && <p className="text-sm text-slate-500">Este reporte solo se consulta al solicitarlo.</p>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {exportError && <p role="alert" className="text-sm text-red-700">{exportError}</p>}

    {resultado && <>
      <p className="text-xs text-slate-600">
        {resultado.desde} a {resultado.hasta} · {filasOrdenadas.length} fila{filasOrdenadas.length === 1 ? '' : 's'} · «—» = sin dato disponible.
        {generadoEn ? ` · Generado: ${generadoEn.toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })}` : ''}
      </p>
      {cobertura && <p role="status" className={`rounded p-2 text-xs ${cobertura.sin ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-900'}`}>
        {cobertura.total
          ? `${cobertura.con} de ${cobertura.total} unidades del padrón tienen al menos un resumen en el rango; ${cobertura.sin} no tienen resumen.`
          : 'No se pudo leer el padrón de unidades Hunter; no se puede medir la cobertura.'}
      </p>}
      {!filasOrdenadas.length
        ? <p className="text-sm text-slate-600">No hay resúmenes guardados que coincidan con este período y filtro.</p>
        : <>
          <div className="max-h-[65vh] overflow-auto rounded-lg border">
            <table className="w-full text-xs text-slate-700">
              <thead className="sticky top-0 bg-white">
                <tr>{columnas.map((c) => {
                  const activa = orden.key === c.key;
                  return <th key={c.key} className={`whitespace-nowrap border-b px-3 py-2 ${c.tipo === 'texto' ? 'text-left' : 'text-right'}`} aria-sort={activa ? (orden.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" onClick={() => alternarOrden(c)} className={`inline-flex items-center gap-1 font-semibold ${activa ? 'text-emerald-800' : ''}`}>
                      {c.label}
                      {activa ? (orden.dir === 'asc' ? <ArrowUp size={11} /> : <ArrowDown size={11} />) : null}
                    </button>
                  </th>;
                })}</tr>
              </thead>
              <tbody>
                {filasVistas.map((fila) => <tr key={fila.clave} className={`border-b ${fila.sinResumen ? 'bg-amber-50/60' : ''}`}>
                  {columnas.map((c, i) => <td key={c.key} className={`whitespace-nowrap px-3 py-2 ${c.tipo === 'texto' ? 'text-left' : 'text-right tabular-nums'}`}>
                    {i === 0
                      ? <>{fila.unidad}{fila.sinResumen ? <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">Sin resumen</span> : null}</>
                      : celda(fila, c)}
                  </td>)}
                </tr>)}
              </tbody>
              {filasOrdenadas.length > 0 && <tfoot>
                <tr className="bg-slate-50 font-bold text-slate-700">
                  <td className="px-3 py-2.5" colSpan={Math.min(3, columnas.length)}>
                    Totales de {filasConDato} fila{filasConDato === 1 ? '' : 's'} con dato
                    {filasConDato !== filasOrdenadas.length ? ` · ${filasOrdenadas.length} en total` : ''}
                  </td>
                  {columnas.slice(Math.min(3, columnas.length)).map((c) => <td key={c.key} className="px-3 py-2.5 text-right tabular-nums">
                    {c.total ? formatearCeldaReporte(c.tipo, totales[c.key], { formatearHMS }) : '—'}
                  </td>)}
                </tr>
              </tfoot>}
            </table>
          </div>
          <BotonVerMas expandido={expandido} onAlternar={alternar} total={total} />
        </>}
    </>}
  </section>;
}
