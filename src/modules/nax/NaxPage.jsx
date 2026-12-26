import React, { useMemo, useState } from 'react';
import { X, Search, Satellite, Droplets, Sprout, FlaskConical, Tractor, Image as ImageIcon, AlertTriangle, Gauge, Map as MapIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { HERRAMIENTAS, GRUPOS } from './herramientas';

const card = 'rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md hover:border-emerald-300 text-left w-full';
const chip = 'inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600';
const input = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pl-9 text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 outline-none';

const ICONO_GRUPO = {
  agua: Droplets,
  vegetacion: Sprout,
  nutricion: FlaskConical,
  produccion: Tractor,
  visual: ImageIcon,
};

const ICONO_ETIQUETA = {
  Hídrico: Droplets,
  Radar: Satellite,
  Óptimo: Gauge,
  Desarrollo: Sprout,
  Producción: Tractor,
  Cosecha: Tractor,
  Alertas: AlertTriangle,
  'Alta frecuencia': Satellite,
};

function Etiqueta({ texto }) {
  const Icon = ICONO_ETIQUETA[texto] || Satellite;
  return (
    <span className={chip}>
      <Icon size={12} /> {texto}
    </span>
  );
}

function FilaSpec({ k, v }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-slate-100 py-2 last:border-0">
      <span className="text-sm text-slate-500">{k}</span>
      <span className="text-sm font-medium text-slate-800 text-right">{v}</span>
    </div>
  );
}

function Detalle({ herramienta, onClose }) {
  const h = herramienta;
  const grupo = GRUPOS.find((g) => g.id === h.grupo);
  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 sm:p-8"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={h.titulo}
    >
      <div
        className="relative w-full max-w-2xl rounded-2xl bg-white shadow-xl my-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 flex items-start justify-between gap-4 rounded-t-2xl border-b border-slate-100 bg-white px-6 py-4">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">{h.titulo}</h2>
            {grupo && <p className="text-xs font-medium uppercase tracking-wide text-emerald-700">{grupo.nombre}</p>}
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Cerrar"
          >
            <X size={22} />
          </button>
        </div>

        <div className="px-6 py-5 space-y-6">
          {h.etiquetas?.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {h.etiquetas.map((e) => (
                <Etiqueta key={e} texto={e} />
              ))}
            </div>
          )}

          <section>
            <h3 className="mb-2 text-lg font-semibold text-slate-900">Descripción</h3>
            <div className="space-y-3">
              {h.descripcion.map((p, i) => (
                <p key={i} className="text-sm leading-relaxed text-slate-600">{p}</p>
              ))}
            </div>
          </section>

          <section>
            <h3 className="mb-2 text-lg font-semibold text-slate-900">Casos de uso</h3>
            <ul className="list-disc space-y-1 pl-5">
              {h.casos.map((c, i) => (
                <li key={i} className="text-sm text-slate-600">{c}</li>
              ))}
            </ul>
          </section>

          <section>
            <h3 className="mb-2 text-lg font-semibold text-slate-900">Especificaciones técnicas</h3>
            <div className="rounded-xl border border-slate-200 px-4 py-1">
              <FilaSpec k="Frecuencia de revisita" v={h.specs.revisita} />
              <FilaSpec k="Resolución espacial" v={h.specs.resolucion} />
              <FilaSpec k="Usa información SAR" v={h.specs.sar} />
              <FilaSpec k="Requiere variedad" v={h.specs.variedad} />
              <FilaSpec k="Requiere fecha de inicio" v={h.specs.fechaInicio} />
              {h.specs.extra?.map(([k, v]) => <FilaSpec key={k} k={k} v={v} />)}
            </div>
          </section>

          {h.variantes?.length > 0 && (
            <section>
              <h3 className="mb-2 text-lg font-semibold text-slate-900">Variantes</h3>
              <ul className="space-y-3">
                {h.variantes.map((v) => (
                  <li key={v.nombre} className="text-sm text-slate-600">
                    <span className="font-semibold text-slate-800">{v.nombre}:</span> {v.texto}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function Tarjeta({ herramienta, onOpen }) {
  const h = herramienta;
  const Icon = ICONO_GRUPO[h.grupo] || Satellite;
  return (
    <button className={card} onClick={() => onOpen(h)}>
      <div className="mb-3 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
          <Icon size={20} />
        </div>
        <h3 className="text-base font-semibold text-slate-900">{h.titulo}</h3>
      </div>
      <p className="mb-3 line-clamp-3 text-sm text-slate-600">{h.descripcion[0]}</p>
      <div className="flex flex-wrap gap-1.5">
        {h.etiquetas.map((e) => (
          <Etiqueta key={e} texto={e} />
        ))}
      </div>
    </button>
  );
}

export default function NaxPage() {
  const [busqueda, setBusqueda] = useState('');
  const [grupoActivo, setGrupoActivo] = useState('todos');
  const [seleccion, setSeleccion] = useState(null);

  const filtradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return HERRAMIENTAS.filter((h) => {
      if (grupoActivo !== 'todos' && h.grupo !== grupoActivo) return false;
      if (!q) return true;
      const texto = [h.titulo, ...h.etiquetas, ...h.descripcion, ...h.casos].join(' ').toLowerCase();
      return texto.includes(q);
    });
  }, [busqueda, grupoActivo]);

  const grupos = [{ id: 'todos', nombre: 'Todas' }, ...GRUPOS];

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <header className="mb-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-700 text-white">
              <Satellite size={22} />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Herramientas satelitales</h1>
              <p className="text-sm text-slate-500">
                Catálogo de analítica agrícola por satélite para caña de azúcar
              </p>
            </div>
          </div>
          <Link
            to="/nax/mapa"
            className="flex shrink-0 items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            <MapIcon size={16} /> Abrir mapa
          </Link>
        </div>
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          <strong>Catálogo de referencia.</strong> Estas fichas describen el alcance funcional previsto.
          La analítica se conecta progresivamente al motor Sentinel-2 de Agrilux; los modelos de
          rendimiento, nutrición y biomasa aún no están validados y no deben tomarse como resultados reales.
        </div>
      </header>

      <div className="mb-5 space-y-3">
        <div className="relative">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            className={input}
            placeholder="Buscar herramienta, uso o etiqueta…"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {grupos.map((g) => (
            <button
              key={g.id}
              onClick={() => setGrupoActivo(g.id)}
              className={`rounded-full px-3 py-1.5 text-sm font-medium transition ${
                grupoActivo === g.id
                  ? 'bg-emerald-700 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {g.nombre}
            </button>
          ))}
        </div>
      </div>

      <p className="mb-3 text-xs text-slate-400">
        {filtradas.length} de {HERRAMIENTAS.length} herramientas
      </p>

      {filtradas.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">
          No se encontraron herramientas para “{busqueda}”.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtradas.map((h) => (
            <Tarjeta key={h.id} herramienta={h} onOpen={setSeleccion} />
          ))}
        </div>
      )}

      {seleccion && <Detalle herramienta={seleccion} onClose={() => setSeleccion(null)} />}
    </div>
  );
}
