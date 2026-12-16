import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CircleMarker, GeoJSON, MapContainer, Marker, Polyline, Popup, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import { diaMapaPeru } from '../../../lib/fechasMapa';
import L from 'leaflet';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  Info,
  LoaderCircle,
  MapPin,
  MapPinned,
  Menu,
  Mic,
  MicOff,
  Search,
  Volume2,
  X,
} from 'lucide-react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import 'leaflet/dist/leaflet.css';
import {
  crearGeocerca,
  guardarGeocerca,
  importarGeocercasZip,
  listarGeocercas,
  quitarGeocerca,
} from '../../../lib/agrotrackGeocercas';
import {
  contarVertices,
  insertarVerticeEnBorde,
  moverVertice,
  poligonoDePuntos,
  quitarVertice,
  rellenarHueco,
} from '../../../lib/geocercasGeometria';
import { GeocercaVertexLayer } from './GeocercaEditor';
import AsistenteMapa from './AsistenteMapa';
import { MenuSecciones, SECCIONES as SECCIONES_FLOTA, ZonasPanel, Proximamente } from './ConsolaPrincipal';
import ConfiguracionPrincipal from './ConfiguracionPrincipal';
import { cargarVehiculosMaestro } from '../../../lib/agrotrackVehiculos';
import { ControlCapaPaso, ControlVistaSatelite, FichaGeocerca, LeyendaGrupos, PanelGruposUnidades, TablaCoordenadas, TablaRecorrido } from './MapaControles';
import { COLORES_GRUPO, ETIQUETAS_GRUPO, resumenGeocercasParaIA, resumenUnidadesParaIA } from '../../../lib/asistenteMapa';
import {
  formatearFechaHora,
  formatearFechaLarga,
  formatearRango,
  rangoLibreLima,
  ultimoDiaLima,
} from '../../../lib/agrotrackFlota';
import { obtenerEstadoUnidadesFlota } from '../../../lib/agrotrackReportesGeocerca';
import { obtenerEstadoVivo } from '../../../lib/agrotrackTiempoReal';
import { describirPosicion } from '../../../lib/agrotrackReporteFilas.js';
import { cargarGruposUnidades, guardarGrupoUnidad, listaGruposConocidos } from '../../../lib/agrotrackGrupos';
import { leerVisitasPasoDia } from '../../../lib/agrotrackVisitasDia';
import { clasificadorVisitas, segmentosPaso } from '../../../features/agrotrack-geofences/lib/clasificacionPaso';
import { cargarGruposHunter, cargarRecorridoHunter, leerEstadoHunterVivo } from '../../../lib/hunterMapaDatos';
import { cargarPaginaRecorrido, planearPaginas, textoVentana } from '../../../lib/agrotrackMapaHistorico';
import { STATUS_META } from './fleetTokens';
import { supabase } from '../../../lib/supabase';
import { textoUbicacionVoz } from '../../../lib/vozUbicacion';
import { placasFoneticas, clavePlacaFonetica, aliasVozUnidad, unidadesAliasVoz } from '../../../lib/placaFonetica';
import { sugerenciasVozUnidades } from '../../../lib/busquedaVozMapa';

const VozAgrilux = registerPlugin('VozAgrilux');

/* ---------- Z-order de geocercas ---------- */

// Orden de dibujo de abajo hacia arriba: el campo ("autorizada") queda
// siempre por encima de oficinas, geocercas manuales y distritos. Cada grupo
// se pinta en su propio <GeoJSON> para que el orden no dependa del orden en
// que llegaron las filas.
const ORDEN_DIBUJO = ['distrito', 'poligono', 'oficina', 'autorizada'];

// Opacidad por grupo: los rellenos son translúcidos, así que un borde de
// distrito debajo del campo se sigue viendo. El campo usa más relleno y el
// distrito apenas se insinúa para que la prioridad se note en pantalla.
const ESTILO_POR_GRUPO = {
  autorizada: { fillOpacity: 0.35, weight: 2, opacity: 1 },
  oficina: { fillOpacity: 0.18, weight: 2, opacity: 0.95 },
  poligono: { fillOpacity: 0.22, weight: 2, opacity: 0.95 },
  distrito: { fillOpacity: 0.05, weight: 1.5, opacity: 0.8 },
};

function tipoDeGeocerca(feature) {
  const tipo = feature?.properties?.tipo;
  return tipo && COLORES_GRUPO[tipo] ? tipo : 'poligono';
}

const SpeechRecognitionCtor =
  typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

let nativeSpeechRecognition = null;
const loadNativeSpeechRecognition = async () => {
  if (!Capacitor.isNativePlatform()) return null;
  if (nativeSpeechRecognition) return { plugin: nativeSpeechRecognition };
  try {
    const mod = await import('@capacitor-community/speech-recognition');
    nativeSpeechRecognition = mod.SpeechRecognition;
    return { plugin: nativeSpeechRecognition };
  } catch {
    return null;
  }
};

/* ---------- Utilidades ---------- */

function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function normalizarVozPlaca(value) {
  return normalizeText(value).replace(/[^a-z0-9]/g, '');
}

function iconoPuntoRuta(numero, tipo) {
  return L.divIcon({
    className: 'fleet-ruta-numero-icon',
    html: `<span class="fleet-ruta-punto fleet-ruta-punto--${tipo}"></span><span class="fleet-ruta-numero fleet-ruta-numero--${tipo}">${numero}</span>`,
    iconSize: [48, 18],
    iconAnchor: [7, 9],
    tooltipAnchor: [0, -12],
  });
}

// Acepta la geometría como objeto GeoJSON, como texto JSON o como Feature.
// Soporta tanto la columna `geometria` como `poligono` (o `geom`).
function parseGeometry(value) {
  if (!value) return null;
  let geometry = value;
  if (typeof value === 'string') {
    try {
      geometry = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (geometry?.type === 'Feature') geometry = geometry.geometry;
  return geometry?.type && geometry.coordinates ? geometry : null;
}

function normalizeGeofence(row) {
  return { ...row, geometria: parseGeometry(row.geometria ?? row.poligono ?? row.geom) };
}

/* ---------- VIII: ¿está el punto dentro del polígono? ----------
 * Se usa como respaldo cuando la RPC de estado de unidades no está
 * disponible: con las coordenadas ya cargadas (39 unidades) el cruce es
 * instantáneo y no hace ninguna consulta extra. */

function puntoEnAnillo(lon, lat, anillo) {
  if (!Array.isArray(anillo) || anillo.length < 3) return false;
  let dentro = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const xi = Number(anillo[i]?.[0]);
    const yi = Number(anillo[i]?.[1]);
    const xj = Number(anillo[j]?.[0]);
    const yj = Number(anillo[j]?.[1]);
    if (!Number.isFinite(xi) || !Number.isFinite(yi) || !Number.isFinite(xj) || !Number.isFinite(yj)) continue;
    const cruza = (yi > lat) !== (yj > lat)
      && lon < ((xj - xi) * (lat - yi)) / (yj - yi || 1e-12) + xi;
    if (cruza) dentro = !dentro;
  }
  return dentro;
}

function puntoEnParte(lon, lat, parte) {
  if (!Array.isArray(parte) || !parte.length) return false;
  // El primer anillo es el exterior; los demás son huecos.
  if (!puntoEnAnillo(lon, lat, parte[0])) return false;
  return !parte.slice(1).some((anillo) => puntoEnAnillo(lon, lat, anillo));
}

function puntoEnPoligono(lon, lat, geometria) {
  if (!geometria || !Number.isFinite(lon) || !Number.isFinite(lat)) return false;
  if (geometria.type === 'Polygon') return puntoEnParte(lon, lat, geometria.coordinates);
  if (geometria.type === 'MultiPolygon') {
    return (geometria.coordinates || []).some((parte) => puntoEnParte(lon, lat, parte));
  }
  return false;
}

// Área planimetría (shoelace) de un polígono (o de todos los anillos de un
// MultiPolygon): se usa para preferir la geocerca más pequeña que contiene
// el punto (un lote antes que el distrito que lo engloba).
function areaPoligono(geometria) {
  if (!geometria) return Infinity;
  const anillos = geometria.type === 'Polygon'
    ? geometria.coordinates
    : geometria.type === 'MultiPolygon'
      ? geometria.coordinates.flat()
      : [];
  let area = 0;
  anillos.forEach((anillo) => {
    let a = 0;
    for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
      a += (anillo[i][0] * anillo[j][1]) - (anillo[j][0] * anillo[i][1]);
    }
    area += Math.abs(a) / 2;
  });
  return area;
}

// Nombre de la geocerca más pequeña cuyo polígono contiene el punto, o
// null si cae fuera de todas. Se calcula en el cliente sobre los polígonos
// ya cargados: no añade consultas.
function geocercaDePunto(lat, lon, geofences) {
  let mejor = null;
  let mejorArea = Infinity;
  (geofences || []).forEach((g) => {
    const geo = g.geometria;
    if (!geo) return;
    if (!puntoEnPoligono(lon, lat, geo)) return;
    const area = areaPoligono(geo);
    if (area < mejorArea) {
      mejorArea = area;
      mejor = g;
    }
  });
  return mejor ? mejor.nombre : null;
}

// Busca por todas las palabras (en cualquier orden) y ordena: nombre exacto,
// nombre que empieza con la consulta, nombre que la contiene, otros campos.
function searchGeofences(list, rawQuery) {
  const query = normalizeText(rawQuery);
  if (!query) return list;
  const tokens = query.split(/\s+/).filter(Boolean);
  const scored = [];
  list.forEach((geofence) => {
    const name = normalizeText(geofence.nombre);
    const haystack = normalizeText(
      [geofence.nombre, geofence.division, geofence.anexo, geofence.distrito, geofence.provincia]
        .filter(Boolean)
        .join(' '),
    );
    if (!tokens.every((token) => haystack.includes(token))) return;
    let score = 3;
    if (name === query) score = 0;
    else if (name.startsWith(query)) score = 1;
    else if (name.includes(query)) score = 2;
    scored.push({ geofence, score });
  });
  return scored
    .sort(
      (a, b) =>
        a.score - b.score ||
        String(a.geofence.nombre).localeCompare(String(b.geofence.nombre), 'es'),
    )
    .map((item) => item.geofence);
}

// Quita frases de comando al inicio: "busca la geocerca Gregorio" -> "gregorio".
function stripVoiceCommand(transcript) {
  const text = normalizeText(transcript).replace(/[.,;:!?¿¡]/g, ' ').replace(/\s+/g, ' ').trim();
  const cleaned = text
    .replace(
      /^(?:(?:busca|buscar|buscame|llevame|muestrame|muestra|mostrar|ubica|ubicame|quiero ver|ir|ve|vamos)\s+)?(?:(?:a|al|a la|hacia|en)\s+)?(?:(?:la|el|las|los)\s+)?(?:(?:geocerca|zona|lote|division|area|maquina|maquinas|placa|unidad|unidades|vehiculo|camion|tractor)\s+)?/,
      '',
    )
    .trim();
  return cleaned || text;
}

/* ---------- Mapa ---------- */

function useEscritorio() {
  const [escritorio, setEscritorio] = useState(() => (
    typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches
  ));

  useEffect(() => {
    const mediaQuery = window.matchMedia('(min-width: 1024px)');
    const actualizar = () => setEscritorio(mediaQuery.matches);
    actualizar();
    mediaQuery.addEventListener('change', actualizar);
    return () => mediaQuery.removeEventListener('change', actualizar);
  }, []);

  return escritorio;
}

/** Mensaje de éxito de la importación por grupos (FASE 3.7). */
function textoResumenImportacion(resumen) {
  const partes = (resumen?.grupos || []).map((grupo) => {
    const poligonos = `${grupo.procesadas} polígono${grupo.procesadas === 1 ? '' : 's'}`;
    if (grupo.omitidas && grupo.guardadas) {
      return `${grupo.etiqueta}: ${poligonos} · ${grupo.guardadas} nuevas y ${grupo.omitidas} ya existentes (sin modificar)`;
    }
    if (grupo.omitidas) {
      return `${grupo.etiqueta}: ${poligonos} · todos ya existían, no se modificó ninguno`;
    }
    return `${grupo.etiqueta}: ${poligonos} guardados`;
  });
  if (resumen?.excluidas?.length) partes.push(`capa ${resumen.excluidas.join(', ')} ignorada (divisiones)`);
  if (resumen?.ignoradas?.length) partes.push(`capas sin reconocer: ${resumen.ignoradas.join(', ')}`);
  if (resumen?.diagnostico?.texto) partes.push(`Revisión de capas: ${resumen.diagnostico.texto}`);
  return `Importación correcta: ${partes.join(' · ')}.`;
}

function FitMapToGeofences({ geoJson, vehicles = [], focusRequest, fitToken = 0, panelAbierto = false }) {
  const map = useMap();

  // Firma estable de las unidades: SOLO los ids, nunca las coordenadas.
  // 02/12/2026 (pedido del cliente): antes la firma incluía `lat,lng`, así que
  // CADA actualización en vivo —el reloj de Zonas y los eventos de Realtime—
  // cambiaba la firma y el efecto de abajo volvía a encuadrar todo el mapa:
  // los gerentes veían la pantalla "reiniciarse" sola cada pocos segundos y
  // perdían el encuadre y las rutas que estaban mirando.
  // Con solo los ids el encuadre cambia únicamente cuando se carga el mapa,
  // al cambiar de empresa/modelo/menú, al aparecer una unidad nueva o cuando
  // se pide explícitamente ("Ajustar todo" / JARVIS → fitToken).
  const unidadesFirma = useMemo(() => (
    vehicles
      .filter((v) => (
        v?.lat != null && v?.lng != null
        && Number.isFinite(Number(v.lat)) && Number.isFinite(Number(v.lng))
        && Number(v.lat) !== 0 && Number(v.lng) !== 0
      ))
      .map((v) => v.id)
      .sort()
      .join('|')
  ), [vehicles]);

  // Encuadra geocercas + unidades al cargar y cuando el usuario lo pide
  // (asistente JARVIS o botón "Ajustar todo": fitToken cambia y re-encuadra).
  // Las posiciones en vivo NO re-encuadran (ver unidadesFirma arriba).
  useEffect(() => {
    const bounds = L.latLngBounds([]);
    try {
      // Los límites distritales pueden abarcar regiones enteras y ocultar los
      // campos operativos. Se conservan en el mapa, pero no dominan el encuadre.
      const operativas = (geoJson?.features || []).filter((f) => tipoDeGeocerca(f) !== 'distrito');
      const geoBounds = L.geoJSON(operativas.length ? { type: 'FeatureCollection', features: operativas } : geoJson).getBounds();
      if (geoBounds.isValid()) bounds.extend(geoBounds);
    } catch {
      // Una geometría inválida no debe tumbar el encuadre del mapa.
    }
    const zonaOperativa = bounds.isValid() ? bounds.pad(0.5) : null;
    vehicles.forEach((v) => {
      const lat = Number(v?.lat);
      const lng = Number(v?.lng);
      if (Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0 && (!zonaOperativa || zonaOperativa.contains([lat, lng]))) {
        bounds.extend([lat, lng]);
      }
    });
    if (bounds.isValid()) {
      map.fitBounds(bounds.pad(0.08), { maxZoom: 16, animate: false });
    } else {
      map.setView([-6.78, -79.83], 13, { animate: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geoJson, unidadesFirma, fitToken, map]);

  // Desplaza el mapa hacia arriba cuando se abre/cierra el panel inferior, para
  // que las unidades no queden tapadas. Va aparte del encuadre de arriba: así
  // abrir el panel NO vuelve a encuadrar todo el mapa (antes sí lo hacía y se
  // sentía como un "reinicio" de la pantalla).
  useEffect(() => {
    if (!panelAbierto) return;
    try {
      map.panBy([0, map.getSize().y * 0.25], { animate: false });
    } catch {
      // Mapa sin tamaño todavía: no romper la consola.
    }
  }, [map, panelAbierto]);

  // Hace zoom a la geocerca elegida cada vez que el usuario la selecciona
  // (aunque sea la misma que ya estaba seleccionada).
  useEffect(() => {
    if (!focusRequest?.geometry) return;
    try {
      const bounds = L.geoJSON(focusRequest.geometry).getBounds();
      if (bounds.isValid()) {
        map.fitBounds(bounds.pad(0.2), { maxZoom: 16, animate: true });
      }
    } catch {
      // Geometría inválida: no hacer zoom, pero no tumbar el render del mapa.
    }
  }, [map, focusRequest]);

  return null;
}

// Tooltip del polígono (FASE 3.8): HTML con el nombre destacado y el grupo
// coloreado. Se abre solo con doble clic (2 clics en 1 segundo).
function featureTooltip(feature, layer) {
  const properties = feature.properties || {};
  const tipo = tipoDeGeocerca(feature);
  const grupo = ETIQUETAS_GRUPO[tipo];
  const color = COLORES_GRUPO[tipo].borde;
  const extras = [properties.division, properties.anexo, properties.distrito]
    .filter(Boolean)
    .join(' · ');
  const html = `
    <div style="font-family:inherit;line-height:1.35;min-width:120px">
      <p style="font-weight:700;font-size:12.5px;color:#0F172A;margin:0">${properties.nombre || '(sin nombre)'}</p>
      <p style="margin:2px 0 0;font-size:10.5px">
        <span style="display:inline-block;padding:1px 7px;border-radius:999px;background:${color};color:#fff;font-weight:700">${grupo}</span>
        ${extras ? `<span style="color:#475569;margin-left:4px">${extras}</span>` : ''}
      </p>
    </div>`;
  if (properties.nombre) {
    layer.bindTooltip(html, { sticky: true, direction: 'top', opacity: 1, className: 'fleet-geocerca-tooltip' });
    // La ficha se abre SOLO con doble clic: se desactivan las aperturas
    // automáticas de Leaflet (hover, arrastre del cursor y clic simple) para
    // que el mapa no se llene de globos al pasar el mouse.
    layer.off('mouseover', layer._openTooltip);
    layer.off('mouseout', layer.closeTooltip);
    layer.off('mousemove', layer._moveTooltip);
    layer.off('click', layer._openTooltip);
  }
}

// Cierra el globo de geocerca abierto al hacer clic en cualquier otro punto
// del mapa (un solo clic fuera del polígono lo oculta).
function CerrarTooltipGeocerca({ tooltipRef }) {
  useMapEvents({
    click() {
      tooltipRef.current?.closeTooltip?.();
      tooltipRef.current = null;
    },
  });
  return null;
}

/** Encuadra el mapa sobre el recorrido cargado (FASE 2).
 *  `puntos` es una lista de pares [lat, lng]. */
// Centra el mapa en una unidad elegida desde una lista y abre su ficha sin
// permitir que Leaflet desplace el centro para acomodar el popup.
function FocusUnidad({ unidadFocus, marcadores, panelAbierto = false }) {
  const map = useMap();
  useEffect(() => {
    if (!unidadFocus) return undefined;
    const { lat, lon, placa } = unidadFocus;
    try {
      map.flyTo([lat, lon], Math.max(map.getZoom(), 18), { duration: 0.7 });
    } catch {
      // Coordenadas inválidas no deben tumbar la consola entera.
    }
    let ajustado = false;
    const abrirFicha = () => {
      if (panelAbierto && !ajustado) {
        map.panBy([0, map.getSize().y * 0.25], { animate: false });
        ajustado = true;
      }
      if (placa) marcadores?.get(placa)?.openPopup?.();
    };
    map.once('moveend', abrirFicha);
    const temporizador = window.setTimeout(abrirFicha, 900);
    return () => {
      map.off('moveend', abrirFicha);
      window.clearTimeout(temporizador);
    };
  }, [map, unidadFocus?.token, unidadFocus?.placa, marcadores, panelAbierto]);
  return null;
}

function FitMapToRoute({ puntos, token }) {
  const map = useMap();
  useEffect(() => {
    if (!puntos?.length) return;
    try {
      const bounds = L.latLngBounds(puntos);
      if (bounds.isValid()) {
        map.fitBounds(bounds.pad(0.12), { maxZoom: 19, animate: false });
      }
    } catch {
      // Un punto malformado no debe tumbar la consola entera.
    }
  // El encuadre solo cambia al cargar otra página, no cuando el usuario hace zoom.
  }, [map, token]);
  return null;
}

// Informa el zoom actual del mapa para que el radio de los puntos GPS del
// recorrido crezca al hacer zoom (el círculo se mide en píxeles).
function ZoomRutaTracker({ onZoom }) {
  const map = useMap();
  useEffect(() => {
    onZoom?.(map.getZoom());
    const handleZoom = () => onZoom?.(map.getZoom());
    map.on('zoomend', handleZoom);
    return () => {
      map.off('zoomend', handleZoom);
    };
  }, [map, onZoom]);
  return null;
}

// El panel de herramientas reduce la altura del mapa para que ambos encajen
// en la pantalla. Leaflet necesita recalcular su viewport tras ese cambio CSS.
function AjustarTamanoMapa({ panelAbierto }) {
  const map = useMap();
  useEffect(() => {
    map.invalidateSize({ pan: false });
  }, [map, panelAbierto]);
  return null;
}

/* Reparte los rótulos permanentes de las unidades para que no se tapen entre
   sí. Para cada rótulo prueba derecha, arriba, abajo e izquierda; si no cabe
   en ninguna dirección libre, lo deja solo para hover (null). Así un grupo de
   unidades juntas ya no forma un bloque ilegible. */
function RepartirEtiquetasUnidades({ unidades, selectedId, radio, onChange }) {
  const map = useMap();

  const repartir = useCallback(() => {
    const { x: anchoMapa, y: altoMapa } = map.getSize();
    const ALTO_ETIQUETA = 20;
    const MARGEN = 4;
    const SEPARACION = 6;

    const candidatas = unidades.map((unidad) => {
      const texto = `${unidad.placa}${unidad.descripcion ? ` · ${unidad.descripcion}` : ''}`;
      const punto = map.latLngToContainerPoint([Number(unidad.lat), Number(unidad.lng)]);
      return {
        id: unidad.id,
        x: punto.x,
        y: punto.y,
        ancho: Math.min(220, texto.length * 6.6 + 12),
        seleccionada: selectedId === unidad.id || selectedId === unidad.placa,
      };
    }).sort((a, b) => Number(b.seleccionada) - Number(a.seleccionada));

    const ocupados = [];
    const colisiona = (rect) => ocupados.some((o) => (
      rect.x < o.x + o.ancho && rect.x + rect.ancho > o.x
      && rect.y < o.y + o.alto && rect.y + rect.alto > o.y
    ));

    const resultado = {};
    for (const c of candidatas) {
      const medio = ALTO_ETIQUETA / 2;
      const separacion = radio + SEPARACION;
      const opciones = [
        { dir: 'right', x: c.x + separacion, y: c.y - medio, ancho: c.ancho, alto: ALTO_ETIQUETA },
        { dir: 'top', x: c.x - c.ancho / 2, y: c.y - separacion - ALTO_ETIQUETA, ancho: c.ancho, alto: ALTO_ETIQUETA },
        { dir: 'bottom', x: c.x - c.ancho / 2, y: c.y + separacion, ancho: c.ancho, alto: ALTO_ETIQUETA },
        { dir: 'left', x: c.x - separacion - c.ancho, y: c.y - medio, ancho: c.ancho, alto: ALTO_ETIQUETA },
      ];
      const elegida = opciones.find((rect) => (
        rect.x >= MARGEN && rect.y >= MARGEN
        && rect.x + rect.ancho <= anchoMapa - MARGEN
        && rect.y + rect.alto <= altoMapa - MARGEN
        && !colisiona(rect)
      ));
      resultado[c.id] = elegida ? elegida.dir : null;
      if (elegida) ocupados.push(elegida);
    }

    onChange(resultado);
  }, [map, unidades, selectedId, radio, onChange]);

  useEffect(() => { repartir(); }, [repartir]);
  useMapEvents({ moveend: repartir, zoomend: repartir, resize: repartir });
  return null;
}

/* ---------- Componente ---------- */

// Recorrido pedido desde la pestaña «Consola principal»: al cambiar a «Mapas»
// este componente se desmonta, así que la solicitud se guarda fuera y la
// consume el FleetMap de Mapas al montarse.
let solicitudRecorridoMapas = null;

export default function FleetMap({ empresaId, userId, canImport = false, canDelete = false, vehicles = [], selectedId, onSelect, fuentePosiciones = 'demo', periodo = null, consolaVisible = false, mostrarTablasAlFinal = true, actualizarMapaCada = 30 * 1000, onActualizarMapaCada = null, errorUnidades = null, onReintentarUnidades = null, onIrAMapas = null, sateliteInicial = false, proveedor = 'zonar' }) {
  // proveedor='hunter' reutiliza este mismo mapa con datos de Hunter (mismo
  // aspecto, mismos controles): solo cambia la fuente de estado y recorrido.
  const esHunter = proveedor === 'hunter';
  // Mientras hay un popup abierto no se congelan las posiciones: así la ventana
  // no se cierra sola cuando llega la actualización periódica.
  const popupAbierto = useRef(false);
  const [popupVersion, setPopupVersion] = useState(0);
  const vehiculosCongelados = useRef(vehicles);
  if (!popupAbierto.current) vehiculosCongelados.current = vehicles;
  const vehiclesVisibles = popupAbierto.current ? vehiculosCongelados.current : vehicles;
  const esEscritorio = useEscritorio();
  const [rawGeofences, setRawGeofences] = useState([]);
  const [loading, setLoading] = useState(Boolean(empresaId));
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [mapRevision, setMapRevision] = useState(0);
  // FASE 3.7: editor de geocercas (renombrar, mover/insertar/quitar puntos,
  // rellenar huecos, dibujar y eliminar).
  const [editando, setEditando] = useState(false);
  const [editModo, setEditModo] = useState('mover'); // mover | insertar | quitar | dibujo
  const [editNombre, setEditNombre] = useState('');
  const [editGeo, setEditGeo] = useState(null);           // geometría en borrador
  const [editOriginal, setEditOriginal] = useState(null); // { nombre, geometria } guardados
  const [editRevision, setEditRevision] = useState(0);
  const [editGuardando, setEditGuardando] = useState(false);
  const [editEliminando, setEditEliminando] = useState(false);
  const [editMensaje, setEditMensaje] = useState(null);   // { tipo, texto }
  const [confirmarEliminar, setConfirmarEliminar] = useState(false);
  const [dibujo, setDibujo] = useState([]);               // [[lat, lng], ...]
  const [geofenceSearch, setGeofenceSearch] = useState('');
  const [mostrarBusquedaMovil, setMostrarBusquedaMovil] = useState(false);
  const [resultsOpen, setResultsOpen] = useState(false);
  const [selectedGeofenceId, setSelectedGeofenceId] = useState('');
  const [focusRequest, setFocusRequest] = useState(null);
  const [focusUnidadRequest, setFocusUnidadRequest] = useState(null);
  const [listening, setListening] = useState(false);
  const [voiceMessage, setVoiceMessage] = useState('');
  const [voiceSuggestions, setVoiceSuggestions] = useState([]);
  const voiceSearchSequence = useRef(0);
  const [listeningUnit, setListeningUnit] = useState(false);
  const [voiceUnitMessage, setVoiceUnitMessage] = useState('');
  // FASE 3.8: mapa llamativo — filtro por grupo (leyenda / JARVIS) y vista satélite.
  const [filtroGrupo, setFiltroGrupo] = useState('');
  const [vistaSatelite, setVistaSatelite] = useState(sateliteInicial);
  // Zonas → checkbox «Mostrar Unidades Dentro»: oculta/muestra los marcadores
  // de las unidades en el mapa (los datos del recorrido histórico no se ocultan).
  const [mostrarUnidadesEnMapa, setMostrarUnidadesEnMapa] = useState(true);
  const [aislarUnidad, setAislarUnidad] = useState(false);
  // Rótulos de unidades: el repartidor elige la dirección que no se superpone
  // con otro rótulo. null = no cabe y solo se muestra al pasar el cursor.
  const [direccionEtiquetasUnidad, setDireccionEtiquetasUnidad] = useState({});
  // La leyenda se muestra a demanda junto con la vista completa de la flota,
  // para no cubrir las herramientas ni la unidad que se está consultando.
  const [mostrarLeyendaGeocercas, setMostrarLeyendaGeocercas] = useState(true);
  const [reinicioBusqueda, setReinicioBusqueda] = useState(0);
  // En móvil el menú se abre como panel lateral; en escritorio queda fijo junto al mapa.
  const [menuMapasAbierto, setMenuMapasAbierto] = useState(false);
  const [seccionFlota, setSeccionFlota] = useState('localizador');
  const [mostrandoContenidoFlota, setMostrandoContenidoFlota] = useState(false);
  const panelInferiorAbierto = mostrandoContenidoFlota && !esEscritorio;
  useEffect(() => {
    if (!menuMapasAbierto) return undefined;
    const alPulsar = (event) => { if (event.key === 'Escape') setMenuMapasAbierto(false); };
    const overflowPrevio = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', alPulsar);
    return () => {
      document.body.style.overflow = overflowPrevio;
      window.removeEventListener('keydown', alPulsar);
    };
  }, [menuMapasAbierto]);
  const elegirSeccionMapa = (id) => {
    setMenuMapasAbierto(false);
    setMostrarLeyendaGeocercas(false);
    setSeccionFlota(id);
    setMostrandoContenidoFlota(true);
  };
  // Buscador de geocercas del panel: lista desplegable con chevron (estilo Select).
  const [buscadorGeocercasAbierto, setBuscadorGeocercasAbierto] = useState(false);
  // Consola Principal: sección activa y aviso de apertura externa.
  const [consolaSeccion, setConsolaSeccion] = useState('localizador');
  const [consolaApertura, setConsolaApertura] = useState(0);
  const [fitToken, setFitToken] = useState(0);
  // VII: recorrido histórico paginado por VENTANAS TEMPORALES (fecha + hora
  // en hora de Perú). La RPC no tiene offset, así que cada página es una
  // ventana contigua del rango (ver src/lib/agrotrackMapaHistorico.js).
  const [rutaDesde, setRutaDesde] = useState('');
  const [busquedaRuta, setBusquedaRuta] = useState('');
  const [rutaHasta, setRutaHasta] = useState('');
  const [rutaPlan, setRutaPlan] = useState(null);        // { totalPaginas, paginas, ... }
  const [rutaRangoTexto, setRutaRangoTexto] = useState('');
  const [rutaPagina, setRutaPagina] = useState(1);
  const [rutaPuntos, setRutaPuntos] = useState(null);    // null = sin cargar
  const [zoomRuta, setZoomRuta] = useState(12);
  // Tamaño (px) de los marcadores de unidades: se dibujan como iconos DOM en
  // el markerPane (z-index 600), por encima de TODAS las geocercas, y crecen
  // con el zoom para poder tocarlos sin seleccionar el polígono de abajo.
  const diametroUnidad = Math.min(32, Math.max(20, (zoomRuta - 9) * 3.2));
  // Un divIcon por color/estado (y su variante seleccionada) para que el
  // marcador no se recree en cada render; solo cambia al hacer zoom.
  const iconosUnidad = useMemo(() => {
    const crear = (dot, activo) => L.divIcon({
      className: `fleet-unidad-icon${activo ? ' fleet-unidad-icon--activa' : ''}`,
      html: `<span class="fleet-unidad-punto" style="background:${dot}"></span>`,
      iconSize: [diametroUnidad, diametroUnidad],
      iconAnchor: [diametroUnidad / 2, diametroUnidad / 2],
      popupAnchor: [0, -diametroUnidad / 2 - 4],
    });
    const base = {};
    const activo = {};
    Object.values(STATUS_META).forEach(({ dot }) => {
      base[dot] = crear(dot, false);
      activo[dot] = crear(dot, true);
    });
    return { base, activo };
  }, [diametroUnidad]);
  const [rutaCargando, setRutaCargando] = useState(false);
  // Progreso de carga completa del recorrido (todas las ventanas).
  const [rutaProgreso, setRutaProgreso] = useState(null);
  const [rutaError, setRutaError] = useState('');
  const [rutaMuestreada, setRutaMuestreada] = useState(false);
  const [rutaFitToken, setRutaFitToken] = useState(0);
  // VI: última posición con dirección/geocerca actual (agrotrack_estado_unidades_flota).
  const [estadoUnidades, setEstadoUnidades] = useState([]);
  const [estadoCargando, setEstadoCargando] = useState(false);
  const [estadoAviso, setEstadoAviso] = useState('');
  // Capa roja: visitas de tránsito (de_paso) del día del mapa.
  const [capaPasoActiva, setCapaPasoActiva] = useState(false);
  const [capaPaso, setCapaPaso] = useState(null); // { dia, visitas, puntos, error }
  // Fuerza la recarga cuando cambian los datos (Botón Actualizar).
  const [capaPasoVersion, setCapaPasoVersion] = useState(0);
  const capaPasoCargada = useRef('');
  const [ahoraPosiciones, setAhoraPosiciones] = useState(() => new Date());
  // Día del mapa en hora de Perú: cambia solo al cambiar la fecha, no cada minuto.
  const [diaMapa, setDiaMapa] = useState(() => diaMapaPeru());
  useEffect(() => {
    const reloj = setInterval(() => {
      const ahora = new Date();
      setAhoraPosiciones(ahora);
      // Cambio de día (medianoche en Perú): la capa roja debe mostrar el día nuevo.
      setDiaMapa((previo) => (previo === diaMapaPeru(ahora) ? previo : diaMapaPeru(ahora)));
    }, 60000);
    return () => clearInterval(reloj);
  }, []);
  // VI: grupos editables de las unidades (RPC nueva, con degradación amable).
  const [gruposPorPlaca, setGruposPorPlaca] = useState({});
  const [gruposCargando, setGruposCargando] = useState(false);
  const [gruposEditables, setGruposEditables] = useState(false);
  const [gruposAviso, setGruposAviso] = useState('');
  const [gruposError, setGruposError] = useState('');
  const [guardandoGrupo, setGuardandoGrupo] = useState(null);
  // Exportaciones de las tablas nuevas (XLSX se importa bajo demanda).
  const [exportandoCoordenadas, setExportandoCoordenadas] = useState(false);
  const [errorExportarCoordenadas, setErrorExportarCoordenadas] = useState('');
  const [exportandoRecorrido, setExportandoRecorrido] = useState(false);
  const [errorExportarRecorrido, setErrorExportarRecorrido] = useState('');
  const fileInputRef = useRef(null);
  const recognitionRef = useRef(null);
  const unitRecognitionRef = useRef(null);
  const applyVoiceRef = useRef(null);
  const applyUnitVoiceRef = useRef(null);
  const activeCompanyRef = useRef(empresaId);
  activeCompanyRef.current = empresaId;
  const activePlacaRef = useRef(selectedId);
  activePlacaRef.current = selectedId;
  // Nombre que tenía el borrador antes de entrar en modo "dibujar nueva".
  const nombreAntesDeDibujar = useRef('');
  // Referencias a marcadores para abrir la ficha desde el localizador.
  const markerRefs = useRef(new Map());
  // Geocerca cuyo globo de información está abierto (doble clic en el mapa).
  const tooltipGeocercaRef = useRef(null);
  // Recorrido pendiente de cargar desde la consola PRINCIPAL: la placa ya
  // cambió, el efecto sobre selectedId lo consume y carga la página 1.
  const rutaPendienteRef = useRef(null);

  const geofences = useMemo(() => rawGeofences.map(normalizeGeofence), [rawGeofences]);
  const withoutGeometry = useMemo(
    () => geofences.filter((geofence) => !geofence.geometria).length,
    [geofences],
  );

  // Solo los datos guardados: el encuadre del mapa no debe saltar cuando se
  // edita un polígono (FitMapToGeofences usa esta colección).
  const geoJsonBase = useMemo(
    () => ({
      type: 'FeatureCollection',
      features: geofences
        .filter((geofence) => geofence.geometria)
        .map((geofence) => ({
          type: 'Feature',
          geometry: geofence.geometria,
          properties: geofence,
        })),
    }),
    [geofences],
  );

  /* ----- Capa roja: visitas de paso del día (solo si está activada) ----- */

  useEffect(() => {
    if (!capaPasoActiva || !empresaId || fuentePosiciones !== 'real' || !diaMapa) {
      setCapaPaso(null);
      return undefined;
    }
    let cancelado = false;
    const clave = `${empresaId}|${diaMapa}|${capaPasoVersion}`;
    if (capaPasoCargada.current === clave) return undefined;
    capaPasoCargada.current = clave;
    setCapaPaso({ dia: diaMapa, visitas: [], puntos: [], cargando: true, error: '' });
    (async () => {
      try {
        const visitas = await leerVisitasPasoDia(empresaId, diaMapa);
        if (cancelado) return;
        const clase = clasificadorVisitas(visitas);
        const { data, error } = await supabase
          .from('agrotrack_posiciones')
          .select('placa, fecha, latitud, longitud')
          .eq('empresa_id', empresaId)
          .gte('fecha', `${diaMapa}T00:00:00-05`)
          .lte('fecha', `${diaMapa}T23:59:59-05`)
          .order('placa', { ascending: true })
          .order('fecha', { ascending: true })
          .limit(20000);
        if (error) throw error;
        if (cancelado) return;
        const puntos = (data || []).filter((p) => clase(p.placa, p.fecha) !== null);
        setCapaPaso({ dia: diaMapa, visitas, puntos, cargando: false, error: '' });
      } catch (e) {
        if (cancelado) return;
        setCapaPaso({
          dia: diaMapa,
          visitas: [],
          puntos: [],
          cargando: false,
          error: e?.message || 'No se pudo cargar la capa de visitas de paso.',
        });
      }
    })();
    return () => {
      cancelado = true;
    };
    // capaPasoVersion fuerza la recarga después de recalcular las visitas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capaPasoActiva, empresaId, fuentePosiciones, diaMapa, capaPasoVersion]);

  const segmentosPasoDia = useMemo(() => {
    if (!capaPasoActiva || !capaPaso?.puntos?.length) return [];
    const clase = clasificadorVisitas(capaPaso.visitas || []);
    return segmentosPaso(capaPaso.puntos, clase);
  }, [capaPasoActiva, capaPaso]);

  const resumenPasoDia = useMemo(() => {
    if (!capaPaso?.visitas?.length) return null;
    let paso = 0;
    let horasTrabajo = 0;
    capaPaso.visitas.forEach((v) => {
      if (v.de_paso === true) paso += 1;
      else horasTrabajo += Number(v.duracion_segundos || 0) / 3600;
    });
    return { paso, trabajo: capaPaso.visitas.length - paso, horasTrabajo: Math.round(horasTrabajo) };
  }, [capaPaso]);

  // Lo que se pinta: los datos guardados + el borrador de la geocerca en
  // edición, para ver el resultado de mover/insertar/quitar puntos en vivo.
  const geoJson = useMemo(() => {
    if (!editando || !editGeo || !selectedGeofenceId) return geoJsonBase;
    return {
      type: 'FeatureCollection',
      features: geoJsonBase.features.map((feature) =>
        feature.properties?.id === selectedGeofenceId ? { ...feature, geometry: editGeo } : feature,
      ),
    };
  }, [editando, editGeo, geoJsonBase, selectedGeofenceId]);

  // FASE 3.8: lo visible = pintado menos el filtro de grupo (si lo hay).
  // Se separa por grupo para pintar cada uno en su propia capa, de abajo
  // hacia arriba según ORDEN_DIBUJO: distrito → manual → oficina → campo.
  const geoJsonPorGrupo = useMemo(() => {
    const features = geoJson.features.filter(
      (feature) => !filtroGrupo || tipoDeGeocerca(feature) === filtroGrupo,
    );
    return ORDEN_DIBUJO
      .map((grupo) => ({
        grupo,
        data: {
          type: 'FeatureCollection',
          features: features.filter((feature) => tipoDeGeocerca(feature) === grupo),
        },
      }))
      .filter(({ data }) => data.features.length > 0);
  }, [geoJson, filtroGrupo]);

  // Resumen compacto (id/nombre/centro) para la IA que propone geocercas
  // por instrucción: NUNCA se envía la geometría completa.
  const geocercasIA = useMemo(() => resumenGeocercasParaIA(geofences), [geofences]);

  /* ----- VI / VIII: unidades con posición, estado enriquecido y grupos ----- */

  // Marcadores reales del mapa (lat/lng válidos y distintos de cero): el
  // localizador, la tabla de coordenadas y los marcadores usan ESTA lista,
  // así "una fila por marcador visible" es literal.
  const vehiclesConPosicion = useMemo(
    () => vehiclesVisibles.filter((vehicle) => (
      vehicle?.lat != null && vehicle?.lng != null
      && Number.isFinite(Number(vehicle.lat)) && Number.isFinite(Number(vehicle.lng))
      && Number(vehicle.lat) !== 0 && Number(vehicle.lng) !== 0
    )),
    [vehiclesVisibles, popupVersion],
  );

  // Unidades cuyos marcadores se pintan ahora mismo (mismo filtro que el mapa).
  const unidadesEnMapa = useMemo(() => (
    mostrarUnidadesEnMapa
      ? vehiclesConPosicion.filter((vehicle) => (
        !aislarUnidad || vehicle.placa === selectedId || vehicle.id === selectedId
      ))
      : []
  ), [mostrarUnidadesEnMapa, vehiclesConPosicion, aislarUnidad, selectedId]);

  // Evita re-renderizar el mapa cuando el reparto de rótulos no cambió.
  const actualizarDireccionesEtiquetas = useCallback((nuevas) => {
    setDireccionEtiquetasUnidad((prev) => {
      const claves = Object.keys(nuevas);
      const iguales = claves.length === Object.keys(prev).length
        && claves.every((id) => prev[id] === nuevas[id]);
      return iguales ? prev : nuevas;
    });
  }, []);

  // Padrón maestro de unidades (agrotrack_vehiculos) para el recorrido.
  const [unidadesMaestro, setUnidadesMaestro] = useState([]);
  const [areasHunter, setAreasHunter] = useState({});
  useEffect(() => {
    if (!empresaId) { setAreasHunter({}); return undefined; }
    let activo = true;
    setAreasHunter({});
    (async () => {
      const [areas, unidades] = await Promise.all([
        supabase.from('agrotrack_hunter_areas').select('equipo_id,area').eq('empresa_id', empresaId).limit(1000),
        supabase.from('agrotrack_hunter_estado_vivo').select('equipo_id,unidad').eq('empresa_id', empresaId).limit(1000),
      ]);
      if (!activo || areas.error || unidades.error) return;
      const nombres = new Map((unidades.data || []).map((u) => [String(u.equipo_id), u.unidad]));
      const resultado = {};
      for (const a of areas.data || []) {
        const nombre = nombres.get(String(a.equipo_id));
        if (nombre && a.area) resultado[normalizarVozPlaca(nombre)] = a.area;
      }
      setAreasHunter(resultado);
    })().catch(() => {});
    return () => { activo = false; };
  }, [empresaId]);
  useEffect(() => {
    if (!empresaId) return undefined;
    let cancelado = false;
    cargarVehiculosMaestro(empresaId)
      .then((r) => { if (!cancelado) setUnidadesMaestro(r.unidades || []); })
      .catch(() => { if (!cancelado) setUnidadesMaestro([]); });
    return () => { cancelado = true; };
  }, [empresaId]);

  // Última posición de cada placa con dirección y geocerca actual (RPC).
  const estadoPorPlaca = useMemo(() => {
    const mapa = new Map();
    estadoUnidades.forEach((fila) => {
      if (fila?.placa) mapa.set(fila.placa, fila);
    });
    // No mezclar coordenadas nuevas de la consola con una geocerca antigua.
    vehiclesConPosicion.forEach((v) => {
      const anterior = mapa.get(v.placa);
      if (!anterior || Date.parse(v.ultima_fecha || '') > Date.parse(anterior.ultima_fecha || '')) {
        mapa.set(v.placa, { placa: v.placa, ultima_fecha: v.ultima_fecha,
          unidad: v.descripcion, latitud: v.lat, longitud: v.lng,
          direccion: v.ultima_ubicacion, ultimo_evento: v.ultimo_evento,
          ultima_velocidad: v.velocidad_kmh,
          geocerca: geocercaDePunto(Number(v.lat), Number(v.lng), geofences) });
      }
    });
    return mapa;
  }, [estadoUnidades, vehiclesConPosicion, geofences]);

  const gruposConocidos = useMemo(() => listaGruposConocidos(gruposPorPlaca), [gruposPorPlaca]);

  const rangoCoordenadasTexto = useMemo(() => {
    if (periodo?.desde) return formatearRango(periodo.desde, periodo.hasta);
    if (fuentePosiciones === 'demo') return 'Datos de demostración';
    return '';
  }, [periodo, fuentePosiciones]);

  // Filas de la tabla de coordenadas: una por marcador visible.
  const filasCoordenadas = useMemo(
    () => vehiclesConPosicion.map((vehicle) => {
      const fila = estadoPorPlaca.get(vehicle.placa) || null;
      const fechaIso = fila?.ultima_fecha
        || (fuentePosiciones === 'real' ? vehicle.ultima_fecha : null)
        || null;
      const velocidadCruda = fila?.ultima_velocidad ?? vehicle.velocidad_kmh;
      const velocidad = velocidadCruda == null || velocidadCruda === '' || !Number.isFinite(Number(velocidadCruda))
        ? null
        : Number(velocidadCruda);
      const lat = Number(vehicle.lat);
      const lon = Number(vehicle.lng);
      return {
        clave: vehicle.placa,
        placa: vehicle.placa,
        descripcion: vehicle.descripcion || '',
        evento: fila?.ultimo_evento || vehicle.ultimo_evento || '',
        geocerca: geocercaDePunto(lat, lon, geofences),
        fecha: fechaIso,
        fechaTexto: fechaIso
          ? formatearFechaHora(fechaIso)
          : (vehicle.ultima_actualizacion || ''),
        direccion: fila?.direccion || vehicle.ultima_ubicacion || '',
        velocidad,
        velocidadTexto: velocidad == null ? '—' : `${velocidad} km/h`,
        contactoTexto: fechaIso
          ? formatearFechaLarga(fechaIso)
          : (vehicle.ultima_actualizacion || '—'),
        latitud: Number(vehicle.lat),
        longitud: Number(vehicle.lng),
        latTexto: Number(vehicle.lat).toFixed(5),
        lngTexto: Number(vehicle.lng).toFixed(5),
      };
    }),
    [vehiclesConPosicion, estadoPorPlaca, fuentePosiciones, geofences],
  );

  const ventanaRutaTexto = useMemo(() => {
    if (!rutaPlan) return '';
    const ventana = rutaPlan.paginas[rutaPagina - 1];
    return ventana ? textoVentana(ventana, formatearFechaHora) : '';
  }, [rutaPlan, rutaPagina]);

  const filteredGeofences = useMemo(
    () => searchGeofences(geofences, geofenceSearch),
    [geofenceSearch, geofences],
  );

  const selectedGeofence = geofences.find((geofence) => geofence.id === selectedGeofenceId);

  // VIII: unidades cuya última posición cae dentro de la geocerca elegida.
  // Primero se usa la RPC de estado (trae dirección y fecha); si no está
  // disponible se cruza con las coordenadas ya cargadas en el navegador.
  const unidadesEnGeocerca = useMemo(() => {
    if (!selectedGeofence?.geometria) return { estado: 'vacio', filas: [], error: '' };

    const desdeEstado = estadoPorPlaca.size > 0;
    const candidatos = (desdeEstado
      ? [...estadoPorPlaca.values()].map((f) => {
        const partes = String(f.unidad || '').split('/');
        return {
          placa: f.placa,
          descripcion: partes.length > 1 ? partes.slice(1).join('/').trim() : '',
          lat: Number(f.latitud),
          lng: Number(f.longitud),
          direccion: f.direccion || '',
          fecha: f.ultima_fecha || null,
          velocidad: f.ultima_velocidad,
        };
      })
      : vehiclesConPosicion.map((v) => ({
        placa: v.placa,
        descripcion: v.descripcion || '',
        lat: Number(v.lat),
        lng: Number(v.lng),
        direccion: v.ultima_ubicacion || '',
        fecha: fuentePosiciones === 'real' ? (v.ultima_fecha || null) : null,
        velocidad: v.velocidad_kmh,
      }))
    ).filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lng) && c.lat !== 0 && c.lng !== 0);

    const dentro = candidatos.filter((c) =>
      puntoEnPoligono(c.lng, c.lat, selectedGeofence.geometria));

    const cargando = estadoCargando && fuentePosiciones === 'real';
    // Sin ninguna candidata y con un aviso de la RPC: es un error, no un vacío.
    if (!candidatos.length && estadoAviso && !cargando) {
      return { estado: 'error', filas: [], error: estadoAviso };
    }

    return {
      estado: cargando ? 'cargando' : dentro.length ? 'ok' : 'vacio',
      filas: dentro.map((c) => ({
        placa: c.placa,
        descripcion: c.descripcion,
        direccion: c.direccion,
        fechaTexto: c.fecha ? formatearFechaLarga(c.fecha) : '—',
        posicionAviso: describirPosicion(c.fecha, ahoraPosiciones).texto,
        posicionReciente: describirPosicion(c.fecha, ahoraPosiciones).reciente,
        velocidadTexto: c.velocidad == null || !Number.isFinite(Number(c.velocidad))
          ? '—'
          : `${Number(c.velocidad)} km/h`,
      })),
      error: '',
    };
  }, [selectedGeofence, estadoPorPlaca, vehiclesConPosicion, estadoCargando, estadoAviso, fuentePosiciones, ahoraPosiciones]);
  const searchResults = geofenceSearch.trim() ? filteredGeofences.slice(0, 8) : [];
  const showResults = Boolean(geofenceSearch.trim()) && resultsOpen;

  /* ----- Derivados del editor (FASE 3.7) ----- */
  const seleccionEdicion = editando ? selectedGeofence : undefined;
  // Geometría por referencia: cada operación del editor crea una copia nueva.
  const sucio = Boolean(
    seleccionEdicion
    && (editNombre !== (editOriginal?.nombre ?? '')
      || editGeo !== (editOriginal?.geometria ?? null)),
  );
  const editVertices = editGeo ? contarVertices(editGeo) : 0;

  const refreshGeofences = useCallback(async (targetCompanyId = empresaId) => {
    if (targetCompanyId !== activeCompanyRef.current) return;
    if (!targetCompanyId) {
      setRawGeofences([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const rows = await listarGeocercas(targetCompanyId);
      if (targetCompanyId === activeCompanyRef.current) {
        setRawGeofences(rows);
        setMapRevision((revision) => revision + 1);
      }
    } catch (loadError) {
      if (targetCompanyId === activeCompanyRef.current) {
        setRawGeofences([]);
        setError(loadError.message || 'No se pudieron cargar las geocercas.');
      }
    } finally {
      if (targetCompanyId === activeCompanyRef.current) setLoading(false);
    }
  }, [empresaId]);

  useEffect(() => {
    setNotice('');
    setError('');
    setRawGeofences([]);
    setSelectedGeofenceId('');
    setFocusRequest(null);
    setGeofenceSearch('');
    setResultsOpen(false);
    setEditando(false);
    setEditModo('mover');
    setEditNombre('');
    setEditGeo(null);
    setEditOriginal(null);
    setEditMensaje(null);
    setConfirmarEliminar(false);
    setDibujo([]);
    refreshGeofences();
  }, [empresaId, refreshGeofences]);

  /* ----- Borrador del editor (FASE 3.7) ----- */

  // Borrador nuevo al cambiar de geocerca seleccionada. NO borra el mensaje:
  // tras "Guardar" o "Crear" la selección cambia y el mensaje debe seguir.
  useEffect(() => {
    const geofence = geofences.find((item) => item.id === selectedGeofenceId);
    setEditNombre(geofence?.nombre || '');
    setEditGeo(geofence?.geometria || null);
    setEditOriginal(geofence ? { nombre: geofence.nombre, geometria: geofence.geometria } : null);
    setEditModo('mover');
    setDibujo([]);
    setConfirmarEliminar(false);
    // geofences se omite a propósito: solo interesa el cambio de selección.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGeofenceId]);

  // Tras recargar los datos (importar / guardar / eliminar) el borrador se
  // sincroniza con lo que quedó guardado en la base.
  useEffect(() => {
    if (!selectedGeofenceId) return;
    const geofence = geofences.find((item) => item.id === selectedGeofenceId);
    if (!geofence) return;
    setEditNombre(geofence.nombre);
    setEditGeo(geofence.geometria);
    setEditOriginal({ nombre: geofence.nombre, geometria: geofence.geometria });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geofences]);

  // Avisa en consola si hay geocercas sin geometría legible (ayuda a diagnosticar
  // si la columna es `geometria` o `poligono`).
  useEffect(() => {
    if (rawGeofences.length && withoutGeometry) {
      console.warn(
        `[FleetMap] ${withoutGeometry} de ${rawGeofences.length} geocercas no tienen geometría legible. Campos de la primera fila:`,
        Object.keys(rawGeofences[0] || {}),
      );
    }
  }, [rawGeofences, withoutGeometry]);

  const focusGeofence = useCallback((geofence) => {
    setSelectedGeofenceId(geofence.id);
    setEditMensaje(null);
    if (geofence.geometria) {
      setFocusRequest({ geometry: geofence.geometria, token: Date.now() });
    }
  }, []);

  // Enfoca una unidad en el mapa (marcador seleccionado + flyTo). Se usa al
  // hacer clic en el localizador y al elegirla en Coordenadas de unidades.
  const enfocarUnidad = useCallback((placa) => {
    setAislarUnidad(true);
    setMostrarLeyendaGeocercas(false);
    const objetivo = vehiclesConPosicion.find((v) => v.placa === placa)
      || vehicles.find((v) => v.placa === placa);
    if (!objetivo) return;
    const lat = Number(objetivo.lat);
    const lon = Number(objetivo.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat === 0 || lon === 0) return;
    if (typeof document !== 'undefined') {
      document.getElementById('mapa-flota')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    setFocusUnidadRequest({ lat, lon, placa, token: Date.now() });
  }, [vehiclesConPosicion, vehicles]);

  /* ----- VI: última posición con dirección y geocerca actual ----- */

  useEffect(() => {
    let cancelado = false;
    if (!empresaId || fuentePosiciones !== 'real') {
      setEstadoUnidades([]);
      setEstadoCargando(false);
      setEstadoAviso('');
      return undefined;
    }
    setEstadoCargando(true);
    setEstadoAviso('');
    const leerEstado = esHunter
      ? () => leerEstadoHunterVivo(empresaId)
      : () => obtenerEstadoVivo(empresaId).catch(() => obtenerEstadoUnidadesFlota(empresaId, { desde: null, hasta: null }));
    leerEstado()
      .then((filas) => {
        if (!cancelado) setEstadoUnidades(filas || []);
      })
      .catch((estadoError) => {
        if (cancelado) return;
        // Sin la RPC el mapa y las tablas siguen funcionando: solo faltan
        // dirección y geocerca actual (se muestran como "—").
        setEstadoUnidades([]);
        setEstadoAviso(estadoError?.message || 'No se pudo cargar el estado de unidades.');
      })
      .finally(() => {
        if (!cancelado) setEstadoCargando(false);
      });
    return () => {
      cancelado = true;
    };
  }, [empresaId, fuentePosiciones, periodo?.desde, periodo?.hasta, esHunter]);

  /* ----- VI: grupos editables de las unidades (RPC con fallback) ----- */

  useEffect(() => {
    let cancelado = false;
    if (!empresaId) {
      setGruposPorPlaca({});
      setGruposEditables(false);
      setGruposCargando(false);
      setGruposAviso('');
      return undefined;
    }
    setGruposCargando(true);
    setGruposAviso('');
    setGruposError('');
    const leerGrupos = esHunter ? cargarGruposHunter : cargarGruposUnidades;
    leerGrupos(empresaId)
      .then((resultado) => {
        if (cancelado) return;
        setGruposPorPlaca(resultado.grupos);
        setGruposEditables(resultado.disponible);
        setGruposAviso(resultado.aviso || '');
      })
      .finally(() => {
        if (!cancelado) setGruposCargando(false);
      });
    return () => {
      cancelado = true;
    };
  }, [empresaId, esHunter]);

  /** Asigna (o quita, con texto vacío) el grupo de una placa: optimista. */
  const guardarGrupoDeUnidad = useCallback(async (placa, grupo) => {
    if (!empresaId || !placa) return;
    const limpio = String(grupo ?? '').trim();
    const anterior = String(gruposPorPlaca[placa] ?? '').trim();
    if (limpio === anterior) return;
    setGruposError('');
    setGuardandoGrupo(placa);
    // Guardado optimista: se pinta ya; si la RPC falla se revierte.
    setGruposPorPlaca((prev) => ({ ...prev, [placa]: limpio }));
    try {
      await guardarGrupoUnidad(empresaId, placa, limpio);
    } catch (guardadoError) {
      setGruposPorPlaca((prev) => {
        const copia = { ...prev };
        if (anterior) copia[placa] = anterior;
        else delete copia[placa];
        return copia;
      });
      setGruposError(guardadoError?.message || 'No se pudo guardar el grupo de la unidad.');
    } finally {
      setGuardandoGrupo(null);
    }
  }, [empresaId, gruposPorPlaca]);

  /* ----- VII: recorrido histórico paginado por ventanas temporales ----- */

  // Rango por defecto: el último día con datos del periodo cargado, de
  // 00:00 a 23:59 en hora de Perú (mismo criterio de los reportes).
  useEffect(() => {
    const ultimo = ultimoDiaLima(periodo?.hasta) || ultimoDiaLima(periodo?.desde);
    if (!ultimo) return;
    setRutaDesde((prev) => prev || `${ultimo}T00:00`);
    setRutaHasta((prev) => prev || `${ultimo}T23:59`);
  }, [periodo]);

  // Al cambiar de empresa o de unidad se limpia todo lo del recorrido anterior.
  useEffect(() => {
    setRutaPlan(null);
    setRutaPuntos(null);
    setRutaError('');
    setRutaCargando(false);
    setRutaPagina(1);
    setRutaMuestreada(false);
    setRutaRangoTexto('');
  }, [empresaId, selectedId]);

  /** Carga UNA página (ventana del plan) de la fuente que corresponda. */
  const cargarPaginaRuta = useCallback(async (id, pagina) => {
    if (esHunter) {
      const puntos = await cargarRecorridoHunter(empresaId, { equipo: id, desde: pagina.desde, hasta: pagina.hasta, avisar: (aviso) => {
        if (id === activePlacaRef.current) setRutaError(aviso);
      } });
      return { puntos, muestreada: false };
    }
    return cargarPaginaRecorrido(empresaId, { placa: id, pagina });
  }, [empresaId, esHunter]);

  /** Carga UNA página (ventana del plan). En el navegador solo vive esa página. */
  const ejecutarPaginaRuta = useCallback(async (plan, indice) => {
    const ventana = plan?.paginas?.[indice - 1];
    if (!ventana || !empresaId || !selectedId) return;
    setRutaCargando(true);
    setRutaError('');
    try {
      const { puntos, muestreada } = await cargarPaginaRuta(selectedId, ventana);
      // Si mientras cargaba cambió la unidad, se descarta la respuesta vieja.
      if (selectedId === activePlacaRef.current) {
        setRutaPuntos(puntos || []);
        setRutaPagina(indice);
        setRutaMuestreada(muestreada);
        setRutaFitToken(Date.now());
      }
    } catch (routeError) {
      setRutaPuntos(null);
      setRutaError(routeError.message || 'No se pudo cargar el recorrido.');
    } finally {
      setRutaCargando(false);
    }
  }, [empresaId, selectedId, cargarPaginaRuta]);

  // Carga TODO el recorrido dentro del rango elegido (todas las ventanas):
  // pide pagina por pagina y las fusiona; el navegador solo conserva el total
  // (<= 900 filas por llamada, nunca el histórico crudo completo).
  const cargarRecorridoCon = useCallback(async (desde, hasta) => {
    if (!empresaId || !selectedId) return;
    setAislarUnidad(true);
    const { desde: d, hasta: h, texto } = rangoLibreLima(desde, hasta);
    if (!d || !h) {
      setRutaError('Elige la fecha y hora de inicio y de fin del recorrido (hora de Perú).');
      return;
    }
    const plan = planearPaginas(d, h);
    if (!plan.ok) {
      setRutaPlan(null);
      setRutaPuntos(null);
      setRutaError(plan.motivo || 'No se pudo preparar el rango del recorrido.');
      return;
    }
    setRutaCargando(true);
    setRutaError('');
    setRutaProgreso({ hecho: 0, total: plan.totalPaginas });
    setRutaDesde(desde);
    setRutaHasta(hasta);
    const todos = [];
    let muestreada = false;
    try {
      for (let i = 1; i <= plan.totalPaginas; i += 1) {
        const ventana = plan.paginas[i - 1];
        // eslint-disable-next-line no-await-in-loop
        const { puntos, muestreada: llena } = await cargarPaginaRuta(selectedId, ventana);
        // Si cambió la unidad mientras cargaba, se descarta la respuesta.
        if (selectedId !== activePlacaRef.current) return;
        todos.push(...puntos);
        muestreada = muestreada || llena;
        setRutaProgreso({ hecho: i, total: plan.totalPaginas });
      }
      setRutaPlan({
        ...plan,
        totalPaginas: Math.max(1, Math.ceil(todos.length / 100)),
        paginas: [],
      });
      setRutaPuntos(todos);
      setRutaPagina(1);
      setRutaMuestreada(muestreada);
      setRutaRangoTexto(texto);
      setRutaFitToken(Date.now());
    } catch (err) {
      setRutaPuntos(null);
      setRutaError(err?.message || 'No se pudo cargar el recorrido.');
    } finally {
      setRutaCargando(false);
      setRutaProgreso(null);
    }
  }, [empresaId, selectedId, cargarPaginaRuta]);

  const cargarRecorrido = useCallback(async () => {
    return cargarRecorridoCon(rutaDesde, rutaHasta);
  }, [cargarRecorridoCon, rutaDesde, rutaHasta]);

  const cambiarPaginaRuta = useCallback((indice) => {
    if (!rutaPlan) return;
    const destino = Math.min(Math.max(1, Number(indice) || 1), rutaPlan.totalPaginas);
    if (destino === rutaPagina || rutaCargando) return;
    setRutaPagina(destino);
    setRutaFitToken(Date.now());
  }, [rutaPlan, rutaPagina, rutaCargando]);

  const limpiarRecorrido = () => {
    setRutaPlan(null);
    setRutaPuntos(null);
    setRutaError('');
    setRutaPagina(1);
    setRutaMuestreada(false);
    setRutaRangoTexto('');
  };

  /* ----- Exportaciones de las tablas nuevas (XLSX bajo demanda) ----- */

  const exportarCoordenadas = async () => {
    setExportandoCoordenadas(true);
    setErrorExportarCoordenadas('');
    try {
      const { exportarCoordenadasUnidadesExcel } = await import('../../../lib/exportExcel');
      exportarCoordenadasUnidadesExcel(filasCoordenadas, {
        rangoTexto: rangoCoordenadasTexto,
        fuente: fuentePosiciones,
        unidades: filasCoordenadas.length,
      });
    } catch (exportError) {
      setErrorExportarCoordenadas(exportError?.message || 'No se pudo generar el archivo de Excel.');
    } finally {
      setExportandoCoordenadas(false);
    }
  };

  // Buscador de unidad para el recorrido histórico: escribe y aparecen las
  // coincidencias; al pulsar una unidad la selecciona y la centra en el mapa.
  const resultadosRuta = useMemo(() => {
    const term = normalizeText(busquedaRuta.trim());
    const placaBuscada = normalizarVozPlaca(busquedaRuta);
    if (!term) return [];
    // 18/11/2026 (obs. VII/X): además de las unidades con posición del panel,
    // las del padrón maestro (44): el recorrido histórico se puede pedir
    // aunque la unidad no tenga posición en las últimas 24 h.
    const conocidas = new Set(vehiclesConPosicion.map((v) => v.placa));
    const candidatas = [
      ...vehiclesConPosicion,
      ...unidadesMaestro.filter((u) => !conocidas.has(u.placa)),
    ];
    return candidatas
      .filter((v) => [v.placa, v.descripcion, v.modelo, v.conductor_nombre, v.ultimo_evento, v.area, v.area_operativa, areasHunter[normalizarVozPlaca(v.placa)], v.grupo, gruposPorPlaca[v.placa]]
        .filter(Boolean)
        .some((campo) => normalizeText(campo).includes(term) || (placaBuscada.length >= 3 && normalizarVozPlaca(campo).includes(placaBuscada))) || (clavePlacaFonetica(busquedaRuta) && clavePlacaFonetica(v.placa) === clavePlacaFonetica(busquedaRuta)))
      .slice(0, 8);
  }, [busquedaRuta, vehiclesConPosicion, unidadesMaestro, gruposPorPlaca, areasHunter]);

  const selectUnidadRuta = (placa) => {
    if (onSelect) onSelect(placa);
    enfocarUnidad(placa);
    setBusquedaRuta('');
  };

  /* ----- Consola PRINCIPAL · Ubicaciones Históricas (dictado → recorrido) ----- */

  // Buscador de unidades con placa normalizada (voz y escritura): exactas o
  // por contenido, hasta 8, tal como el buscador de recorrido en el cabecera.
  const buscarUnidadesConsola = useCallback((texto) => {
    const termRaw = String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const termPlaca = normalizarVozPlaca(texto);
    if (!termRaw && !termPlaca) return [];
    return vehiclesConPosicion
      .filter((v) => [v.placa, v.descripcion, v.modelo, v.conductor_nombre, v.ultimo_evento]
        .filter(Boolean)
        .some((campo) => {
          const textoCampo = String(campo).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
          if (termRaw && textoCampo.includes(termRaw)) return true;
          return termPlaca.length >= 3 && normalizarVozPlaca(textoCampo).includes(termPlaca);
        }))
      .slice(0, 8);
  }, [vehiclesConPosicion]);

  // Recibe la elección desde la consola PRINCIPAL: selecciona la unidad, fija
  // las fechas del recorrido y encola la carga (o carga de inmediato si la
  // unidad ya estaba seleccionada).
  const elegirUnidadConsola = useCallback((placa, { desde, hasta } = {}) => {
    const placaFinal = String(placa || '').trim().toUpperCase();
    const d = desde || rutaDesde;
    const h = hasta || rutaHasta;
    if (!placaFinal) return 'Falta la placa de la unidad.';
    if (onSelect) onSelect(placaFinal);
    if (selectedId === placaFinal) {
      cargarRecorridoCon(d, h);
    } else {
      rutaPendienteRef.current = { desde: d, hasta: h };
    }
    if (typeof document !== 'undefined') {
      document.getElementById('mapa-flota')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    return `Recorrido de «${placaFinal}» · cargando…`;
  }, [onSelect, rutaDesde, rutaHasta, selectedId, cargarRecorridoCon]);

  // Consumo del recorrido pendiente tras cambiar la unidad: la limpieza del
  // estado anterior ocurre antes (su efecto está declarado más arriba) y aquí
  // se dispara la carga con las fechas elegidas en la consola.
  useEffect(() => {
    const pen = rutaPendienteRef.current;
    if (!pen || !selectedId) return undefined;
    rutaPendienteRef.current = null;
    cargarRecorridoCon(pen.desde, pen.hasta);
    return undefined;
  }, [selectedId, cargarRecorridoCon]);

  // Recorrido pedido desde «Consola principal»: al llegar a Mapas se abre la
  // sección Ubicaciones Históricas y se vuelve a cargar la misma unidad/rango.
  useEffect(() => {
    const solicitud = solicitudRecorridoMapas;
    if (!solicitud || !consolaVisible || !empresaId || !selectedId) return;
    if (solicitud.placa && solicitud.placa !== selectedId) return;
    solicitudRecorridoMapas = null;
    setConsolaSeccion('historicas');
    setConsolaApertura((n) => n + 1);
    cargarRecorridoCon(solicitud.desde, solicitud.hasta);
  }, [consolaVisible, empresaId, selectedId, cargarRecorridoCon]);

  const exportarRecorridoPagina = async () => {
    setExportandoRecorrido(true);
    setErrorExportarRecorrido('');
    try {
      const { exportarRecorridoExcel } = await import('../../../lib/exportExcel');
      exportarRecorridoExcel(rutaValidos, {
        placa: selectedId,
        rangoTexto: rutaRangoTexto,
        pagina: rutaPagina,
        totalPaginas: rutaPlan?.totalPaginas || 1,
        ventanaTexto: ventanaRutaTexto,
        muestreada: rutaMuestreada,
      });
    } catch (exportError) {
      setErrorExportarRecorrido(exportError?.message || 'No se pudo generar el archivo de Excel.');
    } finally {
      setExportandoRecorrido(false);
    }
  };

  /* ----- Voz · unidad/placa y lectura del popup ----- */

  const geocercaActualUnidad = (vehicle) => {
    if (!vehicle) return '';
    const fila = estadoPorPlaca.get(vehicle.placa) || null;
    const actual = fila?.geocerca
      || geocercaDePunto(Number(vehicle.lat), Number(vehicle.lng), geofences) || 'Sin geocerca';
    return describirPosicion(fila?.ultima_fecha || vehicle.ultima_fecha, ahoraPosiciones).reciente
      ? actual : `${actual} (última posición conocida; sin reporte reciente)`;
  };

  const filaCoordenadaPorPlaca = useMemo(
    () => new Map(filasCoordenadas.map((fila) => [fila.clave, fila])),
    [filasCoordenadas],
  );

  const decir = async (texto) => {
    try {
      if (Capacitor.isNativePlatform()) { await VozAgrilux.hablar({ texto }); return; }
      if (!('speechSynthesis' in window)) throw new Error('Voz no disponible');
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(texto);
      utterance.lang = 'es-PE'; utterance.rate = 0.9;
      const voces = window.speechSynthesis.getVoices();
      utterance.voice = voces.find((v) => /^es[-_]PE$/i.test(v.lang)) || voces.find((v) => /^es([-_]|$)/i.test(v.lang)) || null;
      utterance.onerror = () => setVoiceMessage('No se pudo reproducir el audio. Revisa el volumen y la voz del dispositivo.');
      window.speechSynthesis.speak(utterance);
    } catch {
      setVoiceMessage('No se pudo reproducir el audio. Revisa el volumen multimedia y el motor de texto a voz en español.');
    }
  };

  const leerVentanaUnidad = (vehicle) => {
    const estadoPlaca = estadoPorPlaca.get(vehicle?.placa) || null;
    const geocerca = estadoPlaca?.geocerca || geocercaDePunto(Number(vehicle?.lat), Number(vehicle?.lng), geofences);
    decir(textoUbicacionVoz({ unidad: vehicle?.placa, geocerca, fecha: estadoPlaca?.ultima_fecha || vehicle?.ultima_fecha, ahora: ahoraPosiciones, evento: estadoPlaca?.ultimo_evento || vehicle?.ultimo_evento }));
  };

  const aplicarVozUnidad = (transcript) => {
    const query = normalizarVozPlaca(stripVoiceCommand(transcript));
    const queryTexto = normalizeText(stripVoiceCommand(transcript));
    if (!query || !queryTexto) {
      setVoiceUnitMessage('No se reconoció una placa. Intenta decir solo la placa o escríbela.');
      return;
    }
    const foneticos = placasFoneticas(vehiclesConPosicion, stripVoiceCommand(transcript));
    const alias = unidadesAliasVoz(vehiclesConPosicion, stripVoiceCommand(transcript));
    const candidatos = foneticos.length ? foneticos : alias.length ? alias : vehiclesConPosicion.filter((vehicle) => {
      const campos = [vehicle.placa, vehicle.descripcion, vehicle.modelo, vehicle.conductor_nombre, vehicle.ultimo_evento];
      return campos.filter(Boolean).some((campo) => (
        normalizarVozPlaca(campo).includes(query) || normalizeText(campo).includes(queryTexto)
      ));
    });
    if (!candidatos.length && query) {
      setBusquedaRuta(aliasVozUnidad(stripVoiceCommand(transcript)) || stripVoiceCommand(transcript));
      setVoiceUnitMessage(`No encontré una máquina para "${transcript}". Intenta decir solo la placa.`);
      return;
    }
    const exacto = foneticos.length > 1 ? null : candidatos.find((vehicle) => normalizarVozPlaca(vehicle.placa) === query) || null;
    const elegida = exacto || (candidatos.length === 1 ? candidatos[0] : null);
    if (elegida) {
      selectUnidadRuta(elegida.placa);
      setVoiceUnitMessage(`Unidad ${elegida.placa} · geocerca ${geocercaActualUnidad(elegida)}.`);
      leerVentanaUnidad(elegida);
      return;
    }
    if (candidatos.length > 1) {
      setBusquedaRuta(alias.length ? aliasVozUnidad(stripVoiceCommand(transcript)) : stripVoiceCommand(transcript));
      setVoiceUnitMessage(`Hay ${candidatos.length} coincidencias. Elige la unidad en la lista.`);
      decir('Encontré varias máquinas. Selecciona una en la lista.');
      return;
    }
    setBusquedaRuta(stripVoiceCommand(transcript));
    setVoiceUnitMessage('');
  };

  applyUnitVoiceRef.current = aplicarVozUnidad;

  const toggleVoiceUnidad = async () => {
    if (Capacitor.isNativePlatform()) {
      if (listeningUnit) {
        setListeningUnit(false);
        return;
      }
      const plugin = (await loadNativeSpeechRecognition())?.plugin;
      if (!plugin) {
        setVoiceUnitMessage('Reconocimiento de voz no disponible en este dispositivo.');
        return;
      }
      try {
        const { available } = await plugin.available();
        if (!available) {
          setVoiceUnitMessage('Activa “Speech Services by Google” e intenta de nuevo.');
          return;
        }
        const perm = await plugin.requestPermissions().catch(() => null);
        if (perm?.speechRecognition === 'denied') {
          setVoiceUnitMessage('Permiso de micrófono denegado. Actívalo en Ajustes → Agrilux → Permisos.');
          return;
        }
        setListeningUnit(true);
        setVoiceUnitMessage('Escuchando… di la placa de la máquina.');
        const result = await plugin.start({
          language: 'es-PE',
          maxResults: 5,
          prompt: 'Di la placa de la máquina',
          popup: true,
          partialResults: false,
        });
        setListeningUnit(false);
        const match = (result?.matches || []).find((m) => m && m.trim())?.trim() || '';
        if (match) applyUnitVoiceRef.current?.(match);
        else setVoiceUnitMessage('No te escuché. Intenta de nuevo cerca del micrófono.');
      } catch (error) {
        setListeningUnit(false);
        setVoiceUnitMessage('No te escuché bien. Revisa internet y los permisos de micrófono.');
        console.warn('[Unidad] dictado falló:', error);
      }
      return;
    }
    if (!SpeechRecognitionCtor) {
      setVoiceUnitMessage('Tu navegador no soporta búsqueda por voz. Usa Chrome o Edge.');
      return;
    }
    if (listeningUnit) {
      unitRecognitionRef.current?.stop();
      return;
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = 'es-PE';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setListeningUnit(true);
      setVoiceUnitMessage('Escuchando… di la placa de la máquina.');
    };
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0]?.transcript || '')
        .join(' ')
        .trim();
      if (!transcript) return;
      const isFinal = event.results[event.results.length - 1]?.isFinal;
      if (isFinal) {
        applyUnitVoiceRef.current?.(transcript);
      } else {
        setBusquedaRuta(transcript);
      }
    };
    recognition.onerror = (event) => {
      const messages = {
        'not-allowed': 'Permite el acceso al micrófono en el navegador para usar la voz.',
        'service-not-allowed': 'Permite el acceso al micrófono en el navegador para usar la voz.',
        'no-speech': 'No te escuché. Toca el micrófono e inténtalo de nuevo.',
        'audio-capture': 'No se detectó ningún micrófono.',
        network: 'La búsqueda por voz necesita conexión a internet.',
      };
      setVoiceUnitMessage(messages[event.error] || 'No se pudo reconocer la voz. Inténtalo de nuevo.');
    };
    recognition.onend = () => {
      setListeningUnit(false);
      unitRecognitionRef.current = null;
    };

    unitRecognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setListeningUnit(false);
      unitRecognitionRef.current = null;
    }
  };

  // Puntos con coordenadas numéricas: un NaN o undefined rompe Leaflet.
  // Se enriquece cada punto con `geocerca` (polígono de menor área que lo
  // contiene); se calcula una sola vez por carga de la página.
  const rutaValidos = useMemo(
    () => {
      const inicio = (rutaPagina - 1) * 100;
      return (rutaPuntos || [])
        .filter(
          (punto) => Number.isFinite(Number(punto.latitud)) && Number.isFinite(Number(punto.longitud)),
        )
        .slice(inicio, rutaPagina * 100)
        .map((punto, indice) => ({
          ...punto,
          orden: inicio + indice + 1,
          geocerca: geocercaDePunto(Number(punto.latitud), Number(punto.longitud), geofences),
        }));
    },
    [rutaPuntos, rutaPagina, geofences],
  );

  const handleSelectGeofence = (geofence) => {
    focusGeofence(geofence);
    setGeofenceSearch(geofence.nombre || '');
    setResultsOpen(false);
  };

  const handleSearchChange = (event) => {
    setGeofenceSearch(event.target.value);
    setResultsOpen(true);
    setVoiceMessage('');
  };

  const handleSearchKeyDown = (event) => {
    if (event.key === 'Enter' && searchResults[0]) {
      event.preventDefault();
      handleSelectGeofence(searchResults[0]);
    }
    if (event.key === 'Escape') setResultsOpen(false);
  };

  const clearSelection = () => {
    setSelectedGeofenceId('');
    setGeofenceSearch('');
    setResultsOpen(false);
    setVoiceMessage('');
    setEditMensaje(null);
  };

  /* ----- Acciones del asistente JARVIS (FASE 3.8) -----
   * El chat le pide a la IA una acción; este callback la ejecuta en el mapa
   * y devuelve una nota corta que JARVIS muestra debajo de su respuesta. */
  const ejecutarAccionAsistente = useCallback((accion) => {
    if (!accion || typeof accion !== 'object') return '';
    if (accion.tipo === 'enfocar' || accion.tipo === 'seleccionar') {
      const objetivo = geofences.find((g) => g.id === accion.geocerca_id);
      if (!objetivo) throw new Error('No encontré esa geocerca en la empresa.');
      focusGeofence(objetivo);
      if (accion.tipo === 'seleccionar') setGeofenceSearch(objetivo.nombre || '');
      return accion.tipo === 'enfocar'
        ? `Llevándote a «${objetivo.nombre}».`
        : `Seleccionada «${objetivo.nombre}».`;
    }
    if (accion.tipo === 'enfocar_unidad') {
      const placa = String(accion.placa || '').trim().toUpperCase();
      const objetivo = vehiclesConPosicion.find((v) => String(v.placa).toUpperCase() === placa)
        || vehicles.find((v) => String(v.placa).toUpperCase() === placa);
      if (!objetivo) throw new Error(`No encontré la unidad «${placa}».`);
      if (onSelect) onSelect(objetivo.placa);
      enfocarUnidad(objetivo.placa);
      return `Llevándote a «${objetivo.placa}» · geocerca ${geocercaActualUnidad(objetivo)}.`;
    }
    if (accion.tipo === 'filtrar_grupo') {
      const grupo = accion.grupo;
      if (!grupo || !COLORES_GRUPO[grupo]) throw new Error('Ese grupo no existe.');
      setFiltroGrupo(grupo);
      return `Mostrando solo: ${ETIQUETAS_GRUPO[grupo]}.`;
    }
    if (accion.tipo === 'limpiar') {
      setFiltroGrupo('');
      clearSelection();
      return 'Filtros y selección limpiados.';
    }
    if (accion.tipo === 'ajustar_todo') {
      setFiltroGrupo('');
      setFitToken(Date.now());
      return 'Encuadrando todas las geocercas.';
    }
    return '';
  }, [geofences, focusGeofence, vehiclesConPosicion, vehicles, onSelect, enfocarUnidad]);

  /* ----- Editor de geocercas (FASE 3.7) ----- */

  const aplicarGeo = (nueva) => {
    setEditGeo(nueva);
    setEditRevision((revision) => revision + 1);
  };

  const entrarEdicion = () => {
    setEditando(true);
    setEditModo('mover');
    setEditMensaje(null);
    setConfirmarEliminar(false);
  };

  const salirEdicion = () => {
    setEditando(false);
    setEditModo('mover');
    setDibujo([]);
    setEditMensaje(null);
    setConfirmarEliminar(false);
    setEditNombre(editOriginal?.nombre ?? '');
    setEditGeo(editOriginal?.geometria ?? null);
    setEditRevision((revision) => revision + 1);
  };

  const cambiarModoEdicion = (modo) => {
    setConfirmarEliminar(false);
    if (modo === 'dibujo') {
      nombreAntesDeDibujar.current = editNombre;
      setDibujo([]);
      setEditNombre('');
      setEditModo('dibujo');
      setEditMensaje(null);
      return;
    }
    setEditModo((anterior) => (anterior === modo ? 'mover' : modo));
    setEditMensaje(null);
  };

  const cancelarDibujo = () => {
    setDibujo([]);
    setEditModo('mover');
    setEditNombre(nombreAntesDeDibujar.current);
    setEditMensaje(null);
    setEditRevision((revision) => revision + 1);
  };

  const agregarPuntoDibujo = (punto) => {
    setDibujo((puntos) => [...puntos, punto]);
    setEditMensaje(null);
  };

  const guardarCambios = async () => {
    if (!seleccionEdicion || !empresaId) return;
    const cambios = {};
    if (editNombre !== (editOriginal?.nombre ?? '')) cambios.nombre = editNombre;
    if (editGeo !== (editOriginal?.geometria ?? null)) cambios.geometria = editGeo;
    if (!Object.keys(cambios).length) {
      setEditMensaje({ tipo: 'info', texto: 'No hay cambios para guardar.' });
      return;
    }

    setEditGuardando(true);
    setEditMensaje(null);
    try {
      await guardarGeocerca(empresaId, { id: seleccionEdicion.id, ...cambios });
      await refreshGeofences();
      setEditMensaje({
        tipo: 'ok',
        texto: 'Cambios guardados: la geocerca ya se usa en el mapa y en los reportes.',
      });
    } catch (guardadoError) {
      setEditMensaje({ tipo: 'error', texto: guardadoError.message || 'No se pudieron guardar los cambios.' });
    } finally {
      setEditGuardando(false);
    }
  };

  const descartarCambios = () => {
    setEditNombre(editOriginal?.nombre ?? '');
    aplicarGeo(editOriginal?.geometria ?? null);
    setEditMensaje(null);
    setConfirmarEliminar(false);
  };

  // Rellena los huecos (anillos interiores) con el mismo reparador de la
  // exportación a Zonar: sirve para arreglar geocercas como "Medano".
  const rellenarHuecoSeleccion = () => {
    if (!editGeo) return;
    const { geometria, report } = rellenarHueco(editGeo);
    if (!geometria) {
      setEditMensaje({ tipo: 'error', texto: 'No se pudo rellenar: la geometría no es válida.' });
      return;
    }
    aplicarGeo(geometria);
    if (report.huecosRellenados > 0) {
      setEditMensaje({
        tipo: 'ok',
        texto:
          `Se rellenaron ${report.huecosRellenados} hueco(s): ${report.verticesAntes} → ` +
          `${report.verticesDespues} vértices${report.partesDescartadas ? ` · ${report.partesDescartadas} parte(s) descartada(s) por ser muy pequeña(s)` : ''}. ` +
          'Pulsa Guardar para conservarlo.',
      });
    } else {
      setEditMensaje({
        tipo: 'info',
        texto:
          `Esta geocerca no tiene huecos; se limpió la geometría (${report.verticesAntes} → ` +
          `${report.verticesDespues} vértices). Pulsa Guardar para conservarlo o Descartar para deshacer.`,
      });
    }
  };

  const moverPunto = (parte, anillo, indice, punto) => {
    if (!editGeo) return;
    const nueva = moverVertice(editGeo, parte, anillo, indice, punto);
    if (!nueva) {
      setEditMensaje({ tipo: 'error', texto: 'No se pudo mover ese punto.' });
      return;
    }
    aplicarGeo(nueva);
  };

  const insertarPunto = (punto) => {
    if (!editGeo) return;
    const resultado = insertarVerticeEnBorde(editGeo, punto);
    if (!resultado) {
      setEditMensaje({
        tipo: 'info',
        texto: 'No hay ningún borde cerca de ese clic (se busca hasta 400 m). Acércate al borde e inténtalo otra vez.',
      });
      return;
    }
    aplicarGeo(resultado.geometria);
    setEditMensaje(null);
  };

  const quitarPunto = (parte, anillo, indice) => {
    if (!editGeo) return;
    const nueva = quitarVertice(editGeo, parte, anillo, indice);
    if (!nueva) {
      setEditMensaje({
        tipo: 'error',
        texto: 'Un polígono necesita al menos 3 puntos: ya no se puede quitar ningún punto.',
      });
      return;
    }
    aplicarGeo(nueva);
    setEditMensaje(null);
  };

  // Propuesta de la IA (FASE: IA en Gestión): entra como BORRADOR en modo
  // "dibujar" con el nombre precargado. La creación sigue siendo humana
  // (el usuario revisa el polígono y pulsa "Crear geocerca").
  const aplicarPropuestaIA = ({ nombre, puntos }) => {
    if (!Array.isArray(puntos) || puntos.length < 3) return;
    nombreAntesDeDibujar.current = editNombre;
    setDibujo(puntos);
    setEditNombre(nombre);
    setEditModo('dibujo');
    setEditMensaje({
      tipo: 'info',
      texto:
        `Propuesta de la IA: "${nombre}" con ${puntos.length} puntos. Revísala en el mapa `
        + '(puedes cambiar el nombre) y pulsa "Crear geocerca" para guardarla: la IA no escribe en la base.',
    });
    setEditRevision((revision) => revision + 1);
  };

  const crearNueva = async () => {
    if (!empresaId) return;
    // Los puntos del dibujo van en [lat, lng] (orden del mapa); la geometría
    // GeoJSON va en [lon, lat].
    const geometria = poligonoDePuntos(dibujo.map(([lat, lng]) => [lng, lat]));
    if (!geometria) {
      setEditMensaje({ tipo: 'error', texto: 'La geocerca nueva necesita al menos 3 puntos.' });
      return;
    }
    if (!editNombre.trim()) {
      setEditMensaje({ tipo: 'error', texto: 'Escribe un nombre para la geocerca nueva.' });
      return;
    }

    setEditGuardando(true);
    setEditMensaje(null);
    try {
      const creada = await crearGeocerca(empresaId, { nombre: editNombre.trim(), geometria });
      await refreshGeofences();
      setDibujo([]);
      setEditModo('mover');
      setSelectedGeofenceId(creada.id);
      setEditMensaje({ tipo: 'ok', texto: `Se creó la geocerca "${creada.nombre}".` });
    } catch (creadoError) {
      setEditMensaje({ tipo: 'error', texto: creadoError.message || 'No se pudo crear la geocerca.' });
    } finally {
      setEditGuardando(false);
    }
  };

  const eliminarSeleccion = async () => {
    if (!seleccionEdicion || !empresaId) return;
    // Confirmación en dos pasos: un DELETE no se puede deshacer.
    if (!confirmarEliminar) {
      setConfirmarEliminar(true);
      setEditMensaje({
        tipo: 'info',
        texto: 'Vuelve a pulsar "Eliminar" para confirmar. Esta acción no se puede deshacer.',
      });
      return;
    }

    setEditEliminando(true);
    setEditMensaje(null);
    try {
      await quitarGeocerca(empresaId, seleccionEdicion.id);
      setConfirmarEliminar(false);
      await refreshGeofences();
      setSelectedGeofenceId('');
      setEditMensaje({ tipo: 'ok', texto: 'Geocerca eliminada.' });
    } catch (eliminadoError) {
      setConfirmarEliminar(false);
      setEditMensaje({ tipo: 'error', texto: eliminadoError.message || 'No se pudo eliminar la geocerca.' });
    } finally {
      setEditEliminando(false);
    }
  };

  /* ----- Búsqueda por voz ----- */

  const applyVoiceResult = async (transcript, alternativas = []) => {
    const secuencia = ++voiceSearchSequence.current;
    setVoiceSuggestions([]);
    const cleaned = stripVoiceCommand(transcript);
    const query = normalizeText(cleaned);
    const clave = normalizarVozPlaca(cleaned);
    if (!query) { setVoiceMessage('Di el nombre de una máquina, placa, área o geocerca.'); return; }
    const unidades = [...new Map([...unidadesMaestro, ...vehiclesConPosicion].filter((v) => v.placa).map((v) => [v.placa, v])).values()];
    const consultas = [...new Set([transcript, ...alternativas].filter(Boolean).map(stripVoiceCommand))];
    const candidatas = unidades.filter((v) => consultas.some((texto) => {
      const q = normalizeText(texto), c = normalizarVozPlaca(texto);
      return q && [v.placa, v.descripcion, v.modelo, v.area, v.area_operativa, areasHunter[normalizarVozPlaca(v.placa)], v.grupo, gruposPorPlaca[v.placa]].filter(Boolean).some((campo) => normalizeText(campo).includes(q) || (c.length >= 2 && normalizarVozPlaca(campo).includes(c)));
    }));
    const foneticas = placasFoneticas(unidades, cleaned);
    const alias = unidadesAliasVoz(unidades, cleaned);
    const exactas = candidatas.filter((v) => normalizarVozPlaca(v.placa) === clave);
    const seleccionables = candidatas.length > 1 ? candidatas : foneticas.length ? foneticas : exactas.length ? exactas : candidatas.length ? candidatas : alias;
    if (seleccionables.length === 1) {
      setGeofenceSearch(''); setResultsOpen(false); setBusquedaRuta('');
      selectUnidadRuta(seleccionables[0].placa);
      setVoiceMessage(`Seleccionada la máquina «${seleccionables[0].placa}»${alias.includes(seleccionables[0]) && !candidatas.includes(seleccionables[0]) ? ' (posible coincidencia de voz; comprueba la unidad)' : foneticas.length && normalizarVozPlaca(seleccionables[0].placa) !== clave ? ' (coincidencia B/V)' : ''}.`);
      leerVentanaUnidad(seleccionables[0]);
      return;
    }
    if (seleccionables.length > 1) {
      setGeofenceSearch(''); setResultsOpen(false);
      setVoiceSuggestions(seleccionables.slice(0, 8).map((v) => ({ tipo: 'unidad', id: v.placa, nombre: v.placa })));
      setVoiceMessage(`Encontré ${seleccionables.length} máquinas. Elige una de las opciones.`);
      decir('Encontré varias máquinas. Selecciona una en la lista.');
      return;
    }
    let matches = searchGeofences(geofences, cleaned);
    let usedQuery = cleaned;
    if (!matches.length) {
      matches = searchGeofences(geofences, transcript);
      usedQuery = transcript;
    }
    setGeofenceSearch(usedQuery);
    if (!matches.length) {
      setResultsOpen(false);
      const parecidas = sugerenciasVozUnidades(unidades, consultas);
      const sugerencias = parecidas.map((v) => ({ tipo: 'unidad', id: v.placa, nombre: v.placa }));
      setVoiceSuggestions(sugerencias);
      setVoiceMessage('Buscando una coincidencia con el asistente…');
      try {
        const respuesta = await fetch('/api/voice-assistant', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(30000), body: JSON.stringify({ modo: 'mapa', mensaje: `Búsqueda por voz. Transcripción principal: ${transcript}. Alternativas del reconocimiento: ${alternativas.join(' / ')}. Si hay dudas no elijas una máquina al azar.`, historial: [], geocercas: resumenGeocercasParaIA(geofences), unidades: resumenUnidadesParaIA(unidades), seleccion: null }) });
        if (!respuesta.ok) throw new Error('Asistente no disponible');
        const data = await respuesta.json();
        if (secuencia !== voiceSearchSequence.current) return;
        const acciones = (Array.isArray(data.acciones) ? data.acciones : []).filter((a) => ['enfocar_unidad', 'enfocar', 'seleccionar'].includes(a?.tipo));
        for (const accion of acciones) {
          const unidad = accion.tipo === 'enfocar_unidad' && unidades.find((v) => normalizeText(v.placa) === normalizeText(accion.placa));
          const geocerca = accion.tipo !== 'enfocar_unidad' && geofences.find((g) => String(g.id) === String(accion.geocerca_id));
          if (unidad && !sugerencias.some((s) => s.tipo === 'unidad' && s.id === unidad.placa)) sugerencias.push({ tipo: 'unidad', id: unidad.placa, nombre: unidad.placa });
          if (geocerca) sugerencias.push({ tipo: 'geocerca', id: geocerca.id, nombre: geocerca.nombre });
        }
      } catch { /* La búsqueda local sigue disponible si falla el asistente. */ }
      if (secuencia !== voiceSearchSequence.current) return;
      setVoiceSuggestions(sugerencias.slice(0, 8));
      setVoiceMessage(sugerencias.length ? `Escuché «${transcript}». ¿Buscabas alguna de estas opciones?` : `Escuché «${transcript}», pero no encontré coincidencias. Di la placa completa o escríbela.`);
      return;
    }
    const [best] = matches;
    focusGeofence(best);
    if (matches.length > 1) {
      setResultsOpen(true);
      setVoiceMessage(`Seleccioné "${best.nombre}". Hay ${matches.length - 1} coincidencias más en la lista.`);
    } else {
      setResultsOpen(false);
      setVoiceMessage(`Seleccioné "${best.nombre}".`);
    }
  };
  applyVoiceRef.current = applyVoiceResult;

  const toggleVoiceSearch = async () => {
    if (!listening) { voiceSearchSequence.current++; setVoiceSuggestions([]); }
    if (Capacitor.isNativePlatform()) {
      if (listening) return;
      const plugin = (await loadNativeSpeechRecognition())?.plugin;
      if (!plugin) {
        setVoiceMessage('Reconocimiento de voz no disponible en este dispositivo. Puedes escribir el nombre.');
        return;
      }
      try {
        const { available } = await plugin.available();
        if (!available) {
          setVoiceMessage('El reconocimiento de voz no está disponible. Revisa los servicios de voz de Google.');
          return;
        }
        const permiso = await plugin.requestPermissions();
        if (permiso.speechRecognition !== 'granted') {
          setVoiceMessage('Activa el micrófono en Ajustes del teléfono → Aplicaciones → Agrilux → Permisos → Micrófono.');
          return;
        }
        setListening(true);
        setVoiceMessage('Escuchando… di una máquina, placa, área o geocerca.');
        const resultado = await plugin.start({ language: 'es-PE', maxResults: 5, prompt: 'Di una máquina, placa, área o geocerca', popup: true, partialResults: false });
        const opciones = (resultado?.matches || []).filter((valor) => valor?.trim()).map((valor) => valor.trim());
        if (opciones.length) applyVoiceRef.current?.(opciones[0], opciones.slice(1));
        else setVoiceMessage('No te escuché. Toca el micrófono e inténtalo de nuevo.');
      } catch {
        setVoiceMessage('No se pudo reconocer la voz. Revisa el micrófono y la conexión a internet.');
      } finally {
        setListening(false);
      }
      return;
    }
    if (!SpeechRecognitionCtor) {
      setVoiceMessage('Tu navegador no soporta búsqueda por voz. Usa Chrome o Edge.');
      return;
    }
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = 'es-PE';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 5;

    recognition.onstart = () => {
      setListening(true);
      setVoiceMessage('Escuchando… di una máquina, placa, área o geocerca.');
    };
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0]?.transcript || '')
        .join(' ')
        .trim();
      if (!transcript) return;
      const isFinal = event.results[event.results.length - 1]?.isFinal;
      if (isFinal) {
        const ultimo = event.results[event.results.length - 1];
        const alternativas = event.results.length === 1 ? Array.from(ultimo).slice(1).map((r) => r.transcript).filter(Boolean) : [];
        applyVoiceRef.current?.(transcript, alternativas);
      } else {
        setGeofenceSearch(transcript);
        setResultsOpen(false);
      }
    };
    recognition.onerror = (event) => {
      const messages = {
        'not-allowed': 'En Chrome, toca el icono junto a la dirección → Permisos → Micrófono → Permitir. Después vuelve a tocar el micrófono.',
        'service-not-allowed': 'El servicio de voz está bloqueado. Revisa el permiso de micrófono del navegador y del teléfono.',
        'no-speech': 'No te escuché. Toca el micrófono e inténtalo de nuevo.',
        'audio-capture': 'No se detectó ningún micrófono.',
        network: 'La búsqueda por voz necesita conexión a internet.',
      };
      setVoiceMessage(messages[event.error] || 'No se pudo reconocer la voz. Inténtalo de nuevo.');
    };
    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setListening(false);
      recognitionRef.current = null;
    }
  };

  useEffect(() => () => unitRecognitionRef.current?.abort?.(), []);
  useEffect(() => () => recognitionRef.current?.abort?.(), []);

  /* ----- Importación ----- */

  const handleImport = async (event) => {
    const file = event.target.files?.[0];
    if (!file || !empresaId) return;

    setImporting(true);
    setError('');
    setNotice('');
    try {
      const resumen = await importarGeocercasZip(file, empresaId, userId);
      if (empresaId) {
        await refreshGeofences(empresaId);
        setNotice(textoResumenImportacion(resumen));
      }
    } catch (importError) {
      setError(importError.message || 'No se pudo importar el archivo de geocercas.');
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  /* ----- Tablas VI compartidas entre la Consola principal y Mapas ----- */
  const mostrarTodasLasUnidades = () => {
    setAislarUnidad(false);
    setMostrarLeyendaGeocercas(!mostrandoContenidoFlota);
    setMostrarUnidadesEnMapa(true);
    setReinicioBusqueda((valor) => valor + 1);
    setBusquedaRuta('');
    setFocusRequest(null);
    onSelect?.('');
    setFitToken((valor) => valor + 1);
  };
  const localizadorNodo = vehicles.length ? (
    <PanelGruposUnidades
      unidades={vehiclesConPosicion}
      gruposPorPlaca={gruposPorPlaca}
      gruposConocidos={gruposConocidos}
      editable={gruposEditables && !gruposCargando}
      cargando={gruposCargando}
      aviso={gruposAviso && gruposAviso !== estadoAviso ? gruposAviso : ''}
      error={gruposError}
      guardandoPlaca={guardandoGrupo}
      seleccionadoId={selectedId}
      modoDescripcion={!gruposEditables && !gruposCargando}
      reinicioBusqueda={reinicioBusqueda}
      onSeleccionar={(placa) => {
        if (onSelect) onSelect(placa);
        enfocarUnidad(placa);
      }}
      onGuardar={guardarGrupoDeUnidad}
    />
  ) : null;

  const coordenadasNodo = vehicles.length ? (
    <TablaCoordenadas
      filas={filasCoordenadas}
      rangoTexto={rangoCoordenadasTexto}
      exportando={exportandoCoordenadas}
      errorExportar={errorExportarCoordenadas}
      onExportar={exportarCoordenadas}
      onEnfocar={(placa) => {
        if (onSelect) onSelect(placa);
        enfocarUnidad(placa);
      }}
    />
  ) : null;

  const estadoAvisoNodo = estadoAviso ? (
    <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800" role="status">
      <AlertCircle size={13} className="mt-0.5 shrink-0" />
      <span>{estadoAviso}</span>
    </p>
  ) : null;

  const localizadorConAviso = (
    <>
      {estadoAvisoNodo ? <div className="mb-3">{estadoAvisoNodo}</div> : null}
      {localizadorNodo}
    </>
  );

  const verRecorridoDetallado = () => {
    if (consolaVisible) {
      requestAnimationFrame(() => {
        document.getElementById('recorrido-detallado')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      return;
    }
    if (onIrAMapas && selectedId) {
      solicitudRecorridoMapas = { placa: selectedId, desde: rutaDesde, hasta: rutaHasta };
      onIrAMapas();
      return;
    }
    document.getElementById('recorrido-detallado')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const ubicacionesHistoricasNodo = empresaId && fuentePosiciones !== 'demo' && (vehicles.length || unidadesMaestro.length) ? (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-wider text-primary">Ubicaciones históricas</p>
          <p className="mt-0.5 text-[11px] text-[#537665]">
            {selectedId ? `Unidad seleccionada: ${selectedId}` : 'Selecciona una unidad en el mapa o en la lista.'}
            {' '}· rango con fecha y hora.
          </p>
        </div>
        {rutaPlan ? (
          <button
            type="button"
            onClick={verRecorridoDetallado}
            className="shrink-0 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 transition-colors hover:bg-emerald-100"
          >
            Ver recorrido detallado
          </button>
        ) : null}
      </div>
      <div className="mt-2 grid gap-2">
        <label className="flex flex-col gap-1 text-[11px] font-semibold text-[#426C50]">
          Catálogo de unidades
          <select value={selectedId || ''} onChange={(event) => event.target.value ? selectUnidadRuta(event.target.value) : onSelect?.('')} className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-forest">
            <option value="">Selecciona una unidad</option>
            {[...new Map([...vehicles, ...unidadesMaestro].filter((v) => v.placa).map((v) => [v.placa, v])).values()].sort((a, b) => a.placa.localeCompare(b.placa, 'es', { numeric: true })).map((v) => <option key={v.placa} value={v.placa}>{v.placa}{v.descripcion ? ` · ${v.descripcion}` : ''}</option>)}
          </select>
        </label>
        <label className="relative flex flex-col gap-1 text-[11px] font-semibold text-[#426C50]">
          Unidad (placa o descripción)
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
            <Search size={13} className="shrink-0 text-[#6A8B76]" aria-hidden="true" />
            <input
              type="search"
              value={busquedaRuta || selectedId || ''}
              onChange={(event) => {
                setBusquedaRuta(event.target.value);
                setVoiceUnitMessage('');
              }}
              placeholder="1639-1K, SEGURIDAD…"
              autoComplete="off"
              aria-label="Buscar unidad para el recorrido"
              className="w-full bg-transparent text-xs font-semibold text-forest outline-none placeholder:font-normal placeholder:text-[#789683]"
            />
            {busquedaRuta || selectedId ? (
              <button
                type="button"
                onClick={() => {
                  setBusquedaRuta('');
                  setVoiceUnitMessage('');
                  if (onSelect) onSelect('');
                }}
                aria-label="Limpiar unidad y buscar otra"
                title="Quitar la unidad y buscar otra"
                className="shrink-0 text-[#537665] hover:text-forest"
              >
                <X size={14} />
              </button>
            ) : null}
            <button
              type="button"
              onClick={toggleVoiceUnidad}
              className={`relative grid h-8 w-8 shrink-0 place-items-center rounded-full transition-all hover:scale-105 focus:outline-none focus:ring-2 ${
                listeningUnit
                  ? 'animate-pulse bg-red-500 text-white shadow-[0_0_12px_rgba(239,68,68,0.6)] focus:ring-red-200'
                  : 'bg-emerald-500 text-white hover:bg-emerald-600 focus:ring-emerald-200'
              }`}
              aria-label={listeningUnit ? 'Detener búsqueda por voz' : 'Buscar unidad por voz'}
              aria-pressed={listeningUnit}
              title={Capacitor.isNativePlatform() || SpeechRecognitionCtor ? 'Buscar máquina por voz' : 'Tu navegador no soporta voz'}
            >
              {Capacitor.isNativePlatform() || SpeechRecognitionCtor ? <Mic size={15} /> : <MicOff size={15} />}
            </button>
          </div>
          {voiceUnitMessage ? (
            <p className="mt-1 max-w-64 text-[10px] leading-snug text-[#537665]" role="status" aria-live="polite">
              {voiceUnitMessage}
            </p>
          ) : null}
          {resultadosRuta.length ? (
            <ul className="absolute left-0 top-full z-30 mt-1 w-72 max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
              {resultadosRuta.map((v) => (
                <li key={v.placa}>
                  <button
                    type="button"
                    onClick={() => selectUnidadRuta(v.placa)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-slate-50"
                  >
                    <MapPin size={13} className="shrink-0 text-forest" />
                    <span className="min-w-0">
                      <span className="block font-semibold text-forest">{v.placa}{v.descripcion ? ` · ${v.descripcion}` : ''}</span>
                      <span className="block truncate text-[10px] text-[#6A8B76]">
                        {(Number(v.velocidad_kmh) || 0) > 0 ? `${Number(v.velocidad_kmh)} km/h` : 'Detenida / sin dato'}{v.ultimo_evento ? ` · ${v.ultimo_evento}` : ''}
                      </span>
                      <span className="block truncate text-[10px] text-emerald-700">
                        Geocerca: {filaCoordenadaPorPlaca.get(v.placa)?.geocerca || geocercaActualUnidad(v)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : busquedaRuta.trim() ? (
            <p className="absolute left-0 top-full z-30 mt-1 w-72 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] text-[#6A8B76] shadow-lg">
              Ninguna unidad coincide con «{busquedaRuta.trim()}».
            </p>
          ) : null}
        </label>
        <div className="flex flex-wrap gap-2" aria-label="Fechas rápidas para el recorrido">
          {[['Hoy', 0], ['Ayer', 1]].map(([label, dias]) => <button key={label} type="button" onClick={() => { const dia = diaMapaPeru(Date.now(), dias); setRutaDesde(`${dia}T00:00`); setRutaHasta(`${dia}T23:59`); }} className="min-h-10 rounded-lg border border-emerald-300 bg-white px-3 text-xs font-bold text-emerald-800 hover:bg-emerald-50">{label}</button>)}
          <span className="self-center text-[11px] text-slate-500">O elige fechas y horas abajo (Perú).</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-[11px] font-semibold text-[#426C50]">
            Desde · hora de Perú
            <input
              type="datetime-local"
              value={rutaDesde}
              onChange={(event) => setRutaDesde(event.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-normal text-forest outline-none focus:border-emerald-500"
              aria-label="Inicio del recorrido (fecha y hora)"
            />
          </label>
          <label className="flex flex-col gap-1 text-[11px] font-semibold text-[#426C50]">
            Hasta · hora de Perú
            <input
              type="datetime-local"
              value={rutaHasta}
              onChange={(event) => setRutaHasta(event.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-normal text-forest outline-none focus:border-emerald-500"
              aria-label="Fin del recorrido (fecha y hora)"
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={cargarRecorrido}
            disabled={rutaCargando || !selectedId || !rutaDesde || !rutaHasta}
            className="inline-flex items-center gap-1.5 rounded-lg bg-forest px-3 py-2 text-xs font-semibold text-white hover:bg-forest-dark disabled:opacity-50"
          >
            {rutaCargando ? <LoaderCircle size={14} className="animate-spin" /> : <MapPin size={14} />}
            {rutaCargando
              ? rutaProgreso
                ? `Cargando ${rutaProgreso.hecho}/${rutaProgreso.total}…`
                : 'Cargando…'
              : 'Ver recorrido'}
          </button>
          {rutaPlan ? (
            <button
              type="button"
              onClick={limpiarRecorrido}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-[#426C50] hover:bg-white hover:text-forest"
            >
              <X size={14} /> Limpiar
            </button>
          ) : null}
        </div>
      </div>
      {rutaError ? (
        <p className="mt-2 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800" role="alert">
          <AlertCircle size={14} className="mt-0.5 shrink-0" />
          <span>{rutaError}</span>
        </p>
      ) : null}
      {rutaMuestreada && rutaPuntos && !rutaError ? (
        <p className="mt-2 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800" role="status">
          <AlertCircle size={14} className="mt-0.5 shrink-0" />
          <span>
            Esta ventana superó el tope de 900 puntos y la RPC la muestreó. Reduce el rango
            (por ejemplo a un día) para ver todos los puntos.
          </span>
        </p>
      ) : null}
      {rutaPlan && !rutaError ? (
        <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800" role="status">
          Rango {rutaRangoTexto} · Página {rutaPagina} de {rutaPlan.totalPaginas}
          {' '}· hasta 100 puntos por página
          {rutaPuntos && rutaPuntos.length > 0
            ? ` · ${rutaPuntos.length} puntos GPS${rutaPuntos.some((punto) => punto.es_alerta)
              ? ` · ${rutaPuntos.filter((punto) => punto.es_alerta).length} con alerta de velocidad o pánico`
              : ''}`
            : ''}
          .
          <div className="mt-2 flex items-center gap-2">
            <button type="button" disabled={rutaPagina <= 1 || rutaCargando} onClick={() => cambiarPaginaRuta(rutaPagina - 1)} className="rounded border border-emerald-300 bg-white px-2 py-1 disabled:opacity-40">Anterior</button>
            <button type="button" disabled={rutaPagina >= rutaPlan.totalPaginas || rutaCargando} onClick={() => cambiarPaginaRuta(rutaPagina + 1)} className="rounded border border-emerald-300 bg-white px-2 py-1 disabled:opacity-40">Siguiente</button>
          </div>
        </div>
      ) : null}
      {!rutaError && rutaPuntos && !rutaCargando && rutaPuntos.length === 0 ? (
        <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800" role="status">
          No hay posiciones de {selectedId} en el rango elegido. Cambia el rango y vuelve a consultar.
        </p>
      ) : null}
    </div>
  ) : null;

  // Buscador simple de geocercas para el panel Flota (solo input + voz).
  const resultadosGeocerca = filteredGeofences.slice(0, 12);
  const buscadorGeocercasNodo = (
    <div className="space-y-2">
      <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-100">
        <Search size={17} className="shrink-0 text-slate-400" aria-hidden="true" />
        <input
          type="text"
          value={geofenceSearch}
          onChange={(event) => {
            setGeofenceSearch(event.target.value);
            setBuscadorGeocercasAbierto(true);
            setVoiceMessage('');
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && resultadosGeocerca[0]) {
              event.preventDefault();
              handleSelectGeofence(resultadosGeocerca[0]);
              setBuscadorGeocercasAbierto(false);
            }
            if (event.key === 'Escape') setBuscadorGeocercasAbierto(false);
          }}
          placeholder="Buscar geocerca por nombre o decirlo con voz…"
          aria-label="Buscar geocerca por nombre"
          autoComplete="off"
          className="w-full min-w-0 bg-transparent text-sm text-slate-700 outline-none placeholder:text-slate-400"
        />
        {geofenceSearch || selectedGeofenceId ? (
          <button type="button" onClick={clearSelection} aria-label="Limpiar búsqueda" className="shrink-0 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
            <X size={15} />
          </button>
        ) : (
          <span className="shrink-0 text-[11px] text-slate-400">{geofences.length} geocercas</span>
        )}
        <button
          type="button"
          onClick={toggleVoiceSearch}
          aria-label={listening ? 'Detener búsqueda por voz' : 'Buscar máquina, placa, área o geocerca por voz'}
          aria-pressed={listening}
          title={SpeechRecognitionCtor ? 'Buscar por voz' : 'Tu navegador no soporta voz'}
          className={`relative grid h-9 w-9 shrink-0 place-items-center rounded-full transition-all hover:scale-105 focus:outline-none focus:ring-4 ${
            listening
              ? 'animate-pulse bg-gradient-to-br from-red-400 to-red-600 text-white shadow-[0_0_18px_rgba(239,68,68,0.6)] focus:ring-red-200'
              : 'bg-gradient-to-br from-emerald-400 via-emerald-500 to-teal-600 text-white shadow-[0_4px_16px_rgba(16,185,129,0.5)] focus:ring-emerald-200'
          }`}
        >
          {SpeechRecognitionCtor ? <Mic size={18} /> : <MicOff size={18} />}
          {!listening && SpeechRecognitionCtor ? (
            <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400/30" aria-hidden="true" />
          ) : null}
        </button>
      </div>

      {voiceMessage ? (
        <p className="text-[10px] leading-snug text-slate-500" role="status" aria-live="polite">{voiceMessage}</p>
      ) : null}

      {buscadorGeocercasAbierto && geofenceSearch.trim() ? (
        <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          {resultadosGeocerca.length ? (
            resultadosGeocerca.map((geofence) => (
              <button
                key={geofence.id}
                type="button"
                onClick={() => {
                  handleSelectGeofence(geofence);
                  setBuscadorGeocercasAbierto(false);
                }}
                className={`flex w-full items-start gap-2.5 px-3 py-2.5 text-left text-xs transition-colors hover:bg-emerald-50 ${
                  selectedGeofenceId === geofence.id ? 'bg-emerald-50' : ''
                }`}
              >
                <MapPinned size={14} className="mt-0.5 shrink-0 text-emerald-700" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-slate-800">{geofence.nombre}</span>
                  {[geofence.division, geofence.anexo, geofence.distrito].filter(Boolean).length ? (
                    <span className="block truncate text-[10px] text-slate-500">
                      {[geofence.division, geofence.anexo, geofence.distrito].filter(Boolean).join(' · ')}
                    </span>
                  ) : null}
                </span>
              </button>
            ))
          ) : (
            <p className="px-3 py-3 text-center text-[11px] text-slate-500">Sin geocercas con «{geofenceSearch.trim()}».</p>
          )}
        </div>
      ) : null}
    </div>
  );

  // Panel Zonas (estilo Zonar) reutilizado del Consola principal.
  const zonasPanelNodo = (
    <ZonasPanel
      geofences={geofences}
      selectedId={selectedGeofenceId}
      onSeleccionar={(id) => {
        if (!id) {
          clearSelection();
          return;
        }
        const g = geofences.find((f) => f.id === id);
        if (!g) return;
        document.getElementById('mapa-flota')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        focusGeofence(g);
        setGeofenceSearch(g.nombre || '');
      }}
      unidadesEnGeocerca={unidadesEnGeocerca}
      mostrarUnidades={mostrarUnidadesEnMapa}
      onToggleMostrarUnidades={setMostrarUnidadesEnMapa}
      actualizarMapaCada={actualizarMapaCada}
      onActualizarMapaCada={onActualizarMapaCada}
      compacto
    />
  );

  const contenidoPanelFlota = (() => {
    const seccion = SECCIONES_FLOTA.find((s) => s.id === seccionFlota) || SECCIONES_FLOTA[0];
    const cuerpo = seccionFlota === 'localizador'
      ? localizadorNodo
      : seccionFlota === 'historicas'
          ? ubicacionesHistoricasNodo
          : seccionFlota === 'geocercas'
            ? buscadorGeocercasNodo
            : seccionFlota === 'zonas'
              ? zonasPanelNodo
              : seccionFlota === 'configuracion'
                ? <ConfiguracionPrincipal empresaId={empresaId} userId={userId} puedePosiciones={canImport} />
                : null;
    return cuerpo || <Proximamente etiqueta={seccion.label} />;
  })();

  const nodoRecorrido = rutaPlan && mostrandoContenidoFlota && seccionFlota === 'historicas' ? (
    <TablaRecorrido
      puntos={rutaValidos}
      placa={selectedId}
      pagina={rutaPagina}
      totalPaginas={rutaPlan.totalPaginas}
      ventanaTexto={ventanaRutaTexto}
      muestreada={rutaMuestreada}
      cargando={rutaCargando}
      exportando={exportandoRecorrido}
      errorExportar={errorExportarRecorrido}
      onPagina={cambiarPaginaRuta}
      onExportar={exportarRecorridoPagina}
      integrado={consolaVisible}
    />
  ) : null;

  return (
    <section className="bg-[#F1F8F2] rounded-2xl border border-[#B8D8BE] shadow-sm overflow-hidden min-w-0">
      {/* El panel de Geocercas vive en Consola/PRINCIPAL → Configuración. */}

      {error ? (
        <div className="mx-4 sm:mx-5 mb-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800" role="alert">
          <AlertCircle size={15} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}
      {notice ? (
        <p className="mx-4 sm:mx-5 mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800" role="status">
          {notice}
        </p>
      ) : null}
      {!empresaId && !loading ? (
        <p className="mx-4 sm:mx-5 mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Inicia sesión y selecciona la empresa para ver sus geocercas.
        </p>
      ) : null}
      {!loading && empresaId && geofences.length === 0 && !error ? (
        <p className="mx-4 sm:mx-5 mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Esta empresa aún no tiene geocercas cargadas.
        </p>
      ) : null}
      {!loading && geofences.length > 0 && withoutGeometry > 0 ? (
        <p className="mx-4 sm:mx-5 mb-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800" role="status">
          <AlertCircle size={15} className="mt-0.5 shrink-0" />
          <span>
            {withoutGeometry} de {geofences.length} geocercas no tienen una geometría legible y no se
            pueden dibujar. Revisa en Supabase que el polígono esté guardado en la columna
            <code className="mx-1">geometria</code> o <code className="mx-1">poligono</code>.
          </span>
        </p>
      ) : null}

      <button type="button" onClick={() => setMostrarBusquedaMovil((abierto) => !abierto)} aria-expanded={mostrarBusquedaMovil} aria-controls="busquedas-mapa" className="mx-2 my-1 inline-flex min-h-10 items-center gap-2 rounded-lg border border-emerald-200 bg-white px-3 text-xs font-semibold text-forest lg:hidden">
        <Search size={16} /> {mostrarBusquedaMovil ? 'Ocultar búsqueda' : 'Buscar máquina o geocerca'}
      </button>
      <div id="busquedas-mapa" className={mostrarBusquedaMovil ? '' : 'hidden lg:block'}>
      {geofences.length > 0 ? (
        <div className="px-4 sm:px-5 pb-3">
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-100">
            <Search size={17} className="shrink-0 text-slate-400" />
            <input
              type="text"
              value={geofenceSearch}
              onChange={handleSearchChange}
              onFocus={() => setResultsOpen(true)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Buscar geocerca por nombre o decirlo con voz…"
              className="w-full bg-transparent text-sm text-slate-700 outline-none placeholder:text-slate-400"
              aria-label="Buscar geocercas por nombre"
              aria-controls="geofence-search-results"
              aria-expanded={showResults}
              autoComplete="off"
            />
            {geofenceSearch || selectedGeofenceId ? (
              <button
                type="button"
                onClick={clearSelection}
                className="shrink-0 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Limpiar búsqueda"
              >
                <X size={15} />
              </button>
            ) : (
              <span className="shrink-0 text-[11px] text-slate-400">{geofences.length} geocercas</span>
            )}
            <button
              type="button"
              onClick={toggleVoiceSearch}
              className={`relative grid h-11 w-11 shrink-0 place-items-center rounded-full transition-all hover:scale-105 focus:outline-none focus:ring-4 ${
                listening
                  ? 'animate-pulse bg-gradient-to-br from-red-400 to-red-600 text-white shadow-[0_0_18px_rgba(239,68,68,0.6)] focus:ring-red-200'
                  : 'bg-gradient-to-br from-emerald-400 via-emerald-500 to-teal-600 text-white shadow-[0_4px_16px_rgba(16,185,129,0.5)] focus:ring-emerald-200'
              }`}
              aria-label={listening ? 'Detener búsqueda por voz' : 'Buscar máquina, placa, área o geocerca por voz'}
              aria-pressed={listening}
              title={SpeechRecognitionCtor || Capacitor.isNativePlatform() ? 'Buscar por voz' : 'Tu navegador no soporta voz'}
            >
              {SpeechRecognitionCtor || Capacitor.isNativePlatform() ? <Mic size={21} /> : <MicOff size={21} />}
              {!listening && (SpeechRecognitionCtor || Capacitor.isNativePlatform()) ? (
                <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400/30" aria-hidden="true" />
              ) : null}
            </button>
          </div>

          {voiceMessage ? (
            <p className="mt-1.5 px-1 text-[11px] text-slate-500" role="status" aria-live="polite">
              {voiceMessage}
            </p>
          ) : null}

          {selectedGeofence && !selectedGeofence.geometria ? (
            <p className="mt-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800" role="status">
              La geocerca «{selectedGeofence.nombre}» no tiene geometría guardada, por eso el mapa no puede
              llevarte hasta ella.
            </p>
          ) : null}

          {showResults ? (
            <div id="geofence-search-results" className="mt-1 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg" role="listbox" aria-label="Resultados de geocercas">
              {searchResults.length ? (
                <>
                  {searchResults.map((geofence) => (
                    <button
                      key={geofence.id}
                      type="button"
                      role="option"
                      aria-selected={selectedGeofenceId === geofence.id}
                      onClick={() => handleSelectGeofence(geofence)}
                      className={`flex w-full items-start gap-3 border-b border-slate-100 px-3 py-2.5 text-left last:border-b-0 hover:bg-emerald-50 ${
                        selectedGeofenceId === geofence.id ? 'bg-emerald-50' : ''
                      }`}
                    >
                      <MapPin size={15} className="mt-0.5 shrink-0 text-emerald-700" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-slate-800">{geofence.nombre}</span>
                        <span className="mt-0.5 block text-[11px] text-slate-500">
                          {[geofence.division, geofence.anexo, geofence.distrito].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                    </button>
                  ))}
                  {filteredGeofences.length > searchResults.length ? (
                    <p className="px-3 py-2 text-[11px] text-slate-500">
                      Mostrando 8 de {filteredGeofences.length} coincidencias. Escribe más para afinar la búsqueda.
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="px-3 py-3 text-xs text-slate-500">No encontramos geocercas con ese nombre.</p>
              )}
            </div>
          ) : null}
        </div>
      ) : null}

      {consolaVisible && vehicles.length ? (
        <div className="relative px-3 pb-2 lg:hidden">
          <label className="sr-only" htmlFor="busqueda-maquina-movil">Buscar máquina o placa</label>
          <input id="busqueda-maquina-movil" type="search" value={busquedaRuta} onChange={(e) => setBusquedaRuta(e.target.value)} placeholder="Buscar máquina, placa o área…" autoComplete="off" className="min-h-11 w-full rounded-xl border border-emerald-300 bg-white px-3 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500" />
          {busquedaRuta.trim() ? <div className="absolute left-3 right-3 top-full z-[1001] max-h-60 overflow-auto rounded-xl border border-slate-200 bg-white shadow-lg">
            {resultadosRuta.length ? resultadosRuta.map((v) => <button key={v.placa} type="button" onClick={() => selectUnidadRuta(v.placa)} className="block min-h-11 w-full border-b border-slate-100 px-3 py-2 text-left text-sm text-slate-800 hover:bg-emerald-50">{v.placa}{v.descripcion ? ` · ${v.descripcion}` : ''}</button>) : <p className="p-3 text-sm text-slate-600">No encontramos máquinas con ese nombre.</p>}
          </div> : null}
        </div>
      ) : null}
      </div>
      <div className="px-1 pb-2 sm:px-2 lg:grid lg:grid-cols-[minmax(300px,360px)_minmax(0,1fr)] lg:items-start lg:gap-2">
        <aside className="hidden min-w-0 overflow-hidden rounded-xl border border-emerald-200 bg-white lg:flex lg:h-[calc(100dvh-2.8rem)] lg:flex-col" aria-label="Menú de mapas">
          {mostrandoContenidoFlota ? (
            <section className="flex min-h-0 flex-1 flex-col" aria-label="Herramienta del mapa">
              <div className="border-b border-emerald-100 bg-forest px-2 py-2">
                <button
                  type="button"
                  onClick={() => {
                    setMostrandoContenidoFlota(false);
                    setMostrarLeyendaGeocercas(true);
                  }}
                  className="flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-white hover:bg-white/10"
                >
                  <ChevronLeft size={18} aria-hidden="true" />
                  Volver al menú
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-2">
                {contenidoPanelFlota}
              </div>
            </section>
          ) : (
            <>
              <div className="flex items-center gap-2 border-b border-emerald-100 bg-forest px-3 py-3 text-white">
                <Menu size={18} aria-hidden="true" />
                <h3 className="text-sm font-bold">Menú de mapas</h3>
              </div>
              <nav className="min-h-0 flex-1 overflow-y-auto p-2" aria-label="Secciones del mapa">
                <MenuSecciones
                  seccionId={seccionFlota}
                  onSeleccionar={elegirSeccionMapa}
                  compacto
                  amplio
                />
              </nav>
            </>
          )}
        </aside>
        <div id="mapa-flota" className="relative z-0 isolate scroll-mt-4 min-w-0 overflow-hidden rounded-[14px] border border-[#A7C7AB] bg-white shadow-sm">
        <button
          type="button"
          onClick={() => setMenuMapasAbierto(true)}
          aria-expanded={menuMapasAbierto}
          aria-haspopup="dialog"
          aria-label="Abrir menú de mapas"
          title="Menú de mapas"
          className="absolute left-3 top-3 z-[1000] flex h-11 max-w-[58%] items-center gap-2 rounded-lg bg-forest px-3 text-sm font-semibold text-white shadow-lg lg:hidden"
        >
          <Menu size={18} />
          <span className="truncate">{(SECCIONES_FLOTA.find((s) => s.id === seccionFlota) || SECCIONES_FLOTA[0]).label}</span>
        </button>
        <button type="button" onClick={mostrarTodasLasUnidades} className="absolute right-3 top-3 z-[1000] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 shadow">Ver todas las máquinas</button>
        <div className="absolute right-3 top-16 z-[1000] flex max-w-[70%] flex-col items-end gap-1">
          <button type="button" onClick={toggleVoiceSearch} aria-label={listening ? 'Búsqueda por voz escuchando' : 'Buscar por voz'} aria-pressed={listening} className={`flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-bold text-white shadow-lg focus:outline-none focus:ring-4 focus:ring-emerald-200 ${listening ? 'bg-red-600' : 'bg-emerald-700'}`}>
            {SpeechRecognitionCtor || Capacitor.isNativePlatform() ? <Mic size={19} /> : <MicOff size={19} />}
            {listening ? 'Escuchando…' : 'Buscar por voz'}
          </button>
          {voiceMessage && <p role="status" aria-live="polite" className="max-w-64 rounded-lg bg-white px-2 py-1 text-xs text-slate-800 shadow">{voiceMessage}</p>}
          {voiceSuggestions.length > 0 && <div className="max-h-48 w-60 max-w-full overflow-y-auto rounded-lg border border-emerald-200 bg-white p-1 shadow-lg" aria-label="Posibles coincidencias de voz">
            {voiceSuggestions.map((s) => <button key={`${s.tipo}-${s.id}`} type="button" className="block min-h-11 w-full rounded px-3 py-2 text-left text-sm text-slate-800 hover:bg-emerald-50" onClick={() => {
              voiceSearchSequence.current++;
              setVoiceSuggestions([]);
              if (s.tipo === 'unidad') {
                const unidad = [...vehiclesConPosicion, ...unidadesMaestro].find((v) => v.placa === s.id);
                if (!unidad) { setVoiceMessage('La unidad ya no está disponible. Vuelve a buscar.'); return; }
                setGeofenceSearch(''); selectUnidadRuta(unidad.placa); leerVentanaUnidad(unidad);
              } else {
                const geocerca = geofences.find((g) => String(g.id) === String(s.id));
                if (!geocerca) { setVoiceMessage('La geocerca ya no está disponible. Vuelve a buscar.'); return; }
                setGeofenceSearch(geocerca.nombre); focusGeofence(geocerca);
              }
              setVoiceMessage(`Seleccionaste «${s.nombre}».`);
            }}>{s.nombre} <span className="text-xs text-slate-500">· {s.tipo === 'unidad' ? 'máquina' : 'geocerca'}</span></button>)}
          </div>}
        </div>
        <MapContainer
          className={`${vistaSatelite ? 'fleet-map fleet-map--satelite' : 'fleet-map'} h-[calc(100dvh-2.8rem)] min-h-[250px]`}
          center={[-6.78, -79.83]}
          zoom={12}
          maxZoom={21}
          scrollWheelZoom
          style={{ width: '100%', borderRadius: 14, background: '#E7EDE1' }}
        >
          <TileLayer
            maxZoom={21}
            maxNativeZoom={19}
            key={vistaSatelite ? 'satelite' : 'calle'}
            attribution={
              vistaSatelite
                ? 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics'
                : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            }
            url={
              vistaSatelite
                ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
                : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
            }
          />

          <ZoomRutaTracker onZoom={setZoomRuta} />

          <AjustarTamanoMapa panelAbierto={panelInferiorAbierto} />

          <RepartirEtiquetasUnidades
            unidades={unidadesEnMapa}
            selectedId={selectedId}
            radio={diametroUnidad / 2}
            onChange={actualizarDireccionesEtiquetas}
          />

          <CerrarTooltipGeocerca tooltipRef={tooltipGeocercaRef} />

          {geoJsonPorGrupo.map(({ grupo, data }) => (
            <GeoJSON
              key={`${grupo}-${empresaId || 'none'}-${mapRevision}-${editRevision}-${filtroGrupo || 'todos'}`}
              data={data}
              style={(feature) => {
                const properties = feature?.properties || {};
                const selected = properties.id === selectedGeofenceId;
                const tipo = tipoDeGeocerca(feature);
                const paleta = selected ? COLORES_GRUPO.seleccion : COLORES_GRUPO[tipo];
                const base = ESTILO_POR_GRUPO[tipo] || ESTILO_POR_GRUPO.poligono;
                return {
                  color: paleta.borde,
                  weight: selected ? 4 : base.weight,
                  opacity: selected ? 1 : base.opacity,
                  fillColor: paleta.relleno,
                  fillOpacity: selected ? 0.45 : base.fillOpacity,
                };
              }}
              onEachFeature={(feature, layer) => {
                featureTooltip(feature, layer);
                // Doble clic = dos clics en 1 segundo sobre la misma geocerca.
                let ultimoClic = 0;
                layer.on('click', (event) => {
                  // En modo "insertar" o "dibujar" el clic lo maneja el mapa
                  // (agrega el punto): la selección no cambia.
                  if (editModo === 'insertar' || editModo === 'dibujo') return;
                  // VIII: al elegir la geocerca (clic en el polígono) el mapa
                  // se ajusta a ella, igual que desde el buscador.
                  focusGeofence(feature.properties || {});
                  const ahora = Date.now();
                  if (ahora - ultimoClic <= 1000) {
                    ultimoClic = 0;
                    // Muestra el globo con nombre, grupo y distrito.
                    tooltipGeocercaRef.current?.closeTooltip?.();
                    if (feature.properties?.nombre) {
                      layer.openTooltip(event.latlng);
                      tooltipGeocercaRef.current = layer;
                      // El globo recién abierto no debe cerrarse con el
                      // clic que llega al mapa.
                      L.DomEvent.stopPropagation(event);
                    } else {
                      tooltipGeocercaRef.current = null;
                    }
                  } else {
                    ultimoClic = ahora;
                  }
                });
                layer.on('dblclick', (event) => {
                  if (editModo === 'insertar' || editModo === 'dibujo') return;
                  // Evita que el doble-clic haga zoom.
                  L.DomEvent.stopPropagation(event);
                  L.DomEvent.preventDefault(event);
                });
              }}
            />
          ))}
          {editando ? (
            <GeocercaVertexLayer
              modo={editModo}
              geometria={editGeo}
              dibujo={dibujo}
              onMover={moverPunto}
              onInsertar={insertarPunto}
              onQuitar={quitarPunto}
              onPuntoDibujo={agregarPuntoDibujo}
            />
          ) : null}
          {geoJsonBase.features.length > 0 || vehicles.length > 0 ? (
            <FitMapToGeofences geoJson={geoJsonBase} vehicles={vehicles} focusRequest={focusRequest} fitToken={fitToken} panelAbierto={panelInferiorAbierto} />
          ) : null}
          <FocusUnidad unidadFocus={focusUnidadRequest} marcadores={markerRefs.current} panelAbierto={panelInferiorAbierto} />
          {/* Capa roja: visitas de tránsito (de_paso) del día. Debajo de las
              unidades para no tapar los marcadores. */}
          {capaPasoActiva && segmentosPasoDia.map((segmento, indice) => {
            const esPaso = segmento.clase === 'paso';
            return (
              <Polyline
                key={`paso-${segmento.placa}-${indice}`}
                positions={segmento.puntos}
                pathOptions={{ color: '#ffffff', weight: esPaso ? 7 : 5, opacity: 0.9 }}
              >
                <Tooltip direction="top" opacity={1} className="fleet-unit-tooltip">
                  <div className="text-[11px] leading-snug">
                    <p className="font-bold text-slate-800">
                      {segmento.placa} · {esPaso ? 'visita de paso' : 'visita de trabajo'}
                    </p>
                    <p className="text-slate-600">
                      {esPaso
                        ? 'Tránsito por el lote: no se cuenta como trabajo.'
                        : 'Recorrido dentro del lote que sí cuenta como trabajo.'}
                    </p>
                  </div>
                </Tooltip>
              </Polyline>
            );
          })}
          {capaPasoActiva && segmentosPasoDia.map((segmento, indice) => (
            <Polyline
              key={`paso-color-${segmento.placa}-${indice}`}
              positions={segmento.puntos}
              pathOptions={{ color: segmento.clase === 'paso' ? '#dc2626' : '#16a34a', weight: 4, opacity: 1 }}
            />
          ))}
          {rutaValidos.length > 0 ? (
            <>
              <Polyline positions={rutaValidos.map((punto) => [Number(punto.latitud), Number(punto.longitud)])} pathOptions={{ color: '#ffffff', weight: 8, opacity: 1 }} />
              <Polyline
                positions={rutaValidos.map((punto) => [Number(punto.latitud), Number(punto.longitud)])}
                 pathOptions={{ color: '#d50000', weight: 4, opacity: 1 }}
              />
              {rutaValidos.map((punto, indice) => {
                const esInicio = indice === 0;
                const esActual = indice === rutaValidos.length - 1;
                const tipo = esInicio ? 'inicio' : esActual ? 'actual' : punto.es_alerta ? 'alerta' : 'normal';
                return (
                  <Marker
                    key={`ruta-punto-${punto.id ?? `${punto.fecha}-${punto.latitud}-${punto.longitud}`}`}
                    position={[Number(punto.latitud), Number(punto.longitud)]}
                    icon={iconoPuntoRuta(punto.orden, tipo)}
                    zIndexOffset={esActual ? 300 : esInicio ? 200 : 100}
                  >
                    <Tooltip direction="top" opacity={1} className="fleet-unit-tooltip">
                      <div className="text-[11px] leading-snug">
                        <p className="font-bold text-slate-800">
                          Punto {punto.orden}{esInicio ? ' · inicio' : esActual ? ' · último punto' : ''}
                        </p>
                        <p className="text-slate-600">{formatearFechaHora(punto.fecha)}</p>
                        <p className="text-slate-600">
                          {punto.evento || '—'}
                          {punto.geocerca ? ` · ${punto.geocerca}` : ''}
                        </p>
                      </div>
                    </Tooltip>
                  </Marker>
                );
              })}
              {rutaValidos
                .filter((punto) => punto.es_alerta)
                .map((punto) => (
                  <CircleMarker
                    key={`alerta-${punto.id}`}
                    center={[Number(punto.latitud), Number(punto.longitud)]}
                    radius={5}
                    pathOptions={{ color: '#FFFFFF', weight: 2, fillColor: '#F59E0B', fillOpacity: 1 }}
                  >
                    <Tooltip direction="top" offset={[0, -6]} opacity={1} className="fleet-unit-tooltip">
                      <div className="text-[11px] leading-snug">
                        <p className="font-bold text-slate-900">{punto.evento}</p>
                        <p className="text-slate-600">{formatearFechaHora(punto.fecha)}</p>
                        {punto.velocidad != null ? (
                          <p className="text-slate-600">{punto.velocidad} km/h</p>
                        ) : null}
                      </div>
                    </Tooltip>
                  </CircleMarker>
                ))}
              <FitMapToRoute
                puntos={rutaValidos.map((punto) => [Number(punto.latitud), Number(punto.longitud)])}
                token={rutaFitToken}
              />
            </>
          ) : null}
          {unidadesEnMapa.map((vehicle) => {
            const meta = STATUS_META[vehicle.estado] || STATUS_META.offline;
            const seleccionada = selectedId === vehicle.id || selectedId === vehicle.placa;
            const direccionEtiqueta = direccionEtiquetasUnidad[vehicle.id];
            const separacionEtiqueta = diametroUnidad / 2 + 6;
            const offsetEtiqueta = direccionEtiqueta === 'left'
              ? [-separacionEtiqueta, 0]
              : direccionEtiqueta === 'top'
                ? [0, -separacionEtiqueta]
                : direccionEtiqueta === 'bottom'
                  ? [0, separacionEtiqueta]
                  : [separacionEtiqueta, 0];
            const latitud = Number(vehicle.lat);
            const longitud = Number(vehicle.lng);
            const estadoPlaca = estadoPorPlaca.get(vehicle.placa) || null;
            const fechaPosicion = fuentePosiciones === 'real'
              ? (vehicle.ultima_fecha ? formatearFechaHora(vehicle.ultima_fecha) : '')
              : vehicle.ultima_actualizacion;
            const velocidad = Number(vehicle.velocidad_kmh);
            const horasMotor = vehicle.horas_motor ?? vehicle.hrs_motor ?? vehicle.motor_horas;
            // VI: campos del popup estilo Zonar que vienen de la RPC de estado
            // (dirección, geocerca actual); si no hay RPC se completan con lo
            // que ya traía el vehículo y lo que falte queda en "—".
            const direccionPopup = estadoPlaca?.direccion
              || (fuentePosiciones === 'real' ? vehicle.ultima_ubicacion : '');
            const eventoPopup = vehicle.ultimo_evento || estadoPlaca?.ultimo_evento || '';
            const fechaEvento = estadoPlaca?.ultima_fecha
              ? formatearFechaHora(estadoPlaca.ultima_fecha)
              : (fuentePosiciones === 'real' && vehicle.ultima_fecha
                ? formatearFechaHora(vehicle.ultima_fecha)
                : '');
            const geocercaPopup = geocercaActualUnidad(vehicle);
            const posicionAntigua = fuentePosiciones === 'real' && !describirPosicion(vehicle.ultima_fecha, ahoraPosiciones).reciente;
            return (
              <Marker
                key={vehicle.id}
                ref={(ref) => {
                  if (ref) markerRefs.current.set(vehicle.placa, ref);
                  else markerRefs.current.delete(vehicle.placa);
                }}
                position={[latitud, longitud]}
                icon={(seleccionada ? iconosUnidad.activo : iconosUnidad.base)[meta.dot]}
                zIndexOffset={seleccionada ? 1000 : 0}
                eventHandlers={onSelect ? { click: () => { setAislarUnidad(true); setMostrarLeyendaGeocercas(false); onSelect(vehicle.id); } } : undefined}
              >
                <Tooltip
                  key={`${vistaSatelite ? 'satelite' : 'calle'}-${direccionEtiqueta === null ? 'oculto' : direccionEtiqueta || 'derecha'}`}
                  permanent={direccionEtiqueta !== null}
                  direction={direccionEtiqueta || 'right'}
                  offset={offsetEtiqueta}
                  opacity={1}
                  className={`fleet-unidad-label${vistaSatelite ? ' fleet-unidad-label--satelite' : ''}`}
                >
                  {vehicle.placa}{vehicle.descripcion ? ` · ${vehicle.descripcion}` : ''}
                </Tooltip>
                {/* Ventana flotante (popup) con las características de la
                    máquina al hacer clic. Se pintan solo los campos que
                    existan: sirve igual para datos reales (placa, modelo,
                    estado, velocidad, km, último evento) que para la demo. */}
                <Popup
                  className="fleet-unit-popup"
                  maxWidth={260}
                  autoPan={false}
                  closeButton
                  onOpen={() => { popupAbierto.current = true; }}
                  onClose={() => { popupAbierto.current = false; setPopupVersion((v) => v + 1); }}
                >
                  <div className="text-[12px] leading-snug space-y-1.5 min-w-[200px]">
                    <p className="font-bold text-slate-900 text-[13px]">{vehicle.placa}</p>
                    <p className="text-slate-600">{vehicle.descripcion || vehicle.modelo || '—'}</p>
                    <div className="flex items-center gap-1.5">
                      <span className="inline-block w-2 h-2 rounded-full shrink-0" style={{ background: meta.dot }} />
                      <span className="text-slate-700 font-medium">{posicionAntigua ? 'Sin reporte reciente' : meta.label}</span>
                      {Number.isFinite(velocidad) && velocidad > 0 ? (
                        <span className="text-slate-500">· {velocidad} km/h</span>
                      ) : null}
                    </div>
                    {direccionPopup ? (
                      <p className="text-slate-500">Dirección: <span className="text-slate-700">{direccionPopup}</span></p>
                    ) : null}
                    {vehicle.marca || vehicle.tipo || vehicle.anio ? (
                      <p className="text-slate-500">
                        {[vehicle.marca, vehicle.tipo, vehicle.anio].filter(Boolean).join(' · ')}
                      </p>
                    ) : null}
                    {vehicle.conductor_nombre ? (
                      <p className="text-slate-500">Conductor: <span className="text-slate-700">{vehicle.conductor_nombre}</span></p>
                    ) : null}
                    {eventoPopup ? (
                      <p className="text-slate-500">
                        Último evento: <span className="text-slate-700">{eventoPopup}</span>
                        {fechaEvento ? <span className="text-slate-500"> · {fechaEvento}</span> : null}
                      </p>
                    ) : null}
                    {Number.isFinite(Number(vehicle.km_recorridos)) && Number(vehicle.km_recorridos) > 0 ? (
                      <p className="text-slate-500">Km recorridos (24 h): <span className="text-slate-700">{Number(vehicle.km_recorridos).toLocaleString('es-PE')} km</span></p>
                    ) : null}
                    {Number.isFinite(Number(vehicle.odometro_km)) && Number(vehicle.odometro_km) > 0 ? (
                      <p className="text-slate-500">Odómetro: <span className="text-slate-700">{Number(vehicle.odometro_km).toLocaleString('es-PE')} km</span></p>
                    ) : null}
                    <p className="text-slate-500">Geocerca: <span className="text-slate-700">{geocercaPopup}</span></p>
                    <p className="text-slate-500">
                      Hrs. motor:{' '}
                      <span className="text-slate-700">
                        {horasMotor != null && Number.isFinite(Number(horasMotor)) ? `${Number(horasMotor)} h` : '—'}
                      </span>
                    </p>
                    {vehicle.ultima_ubicacion ? (
                      <p className="text-slate-500">Ubicación: <span className="text-slate-700">{vehicle.ultima_ubicacion}</span></p>
                    ) : null}
                    {vehicle.nivel_tanque_pct != null ? (
                      <p className="text-slate-500">Tanque: <span className="text-slate-700">{vehicle.nivel_tanque_pct}%</span></p>
                    ) : null}
                    <p className="text-slate-500">Último reporte: {fechaPosicion || 'Sin fecha disponible'}</p>
                    {posicionAntigua ? <p className="text-amber-700">La posición puede estar desactualizada; no indica el estado actual.</p> : null}
                    {fuentePosiciones !== 'real' ? (
                      <p className="text-slate-400">GPS de demostración</p>
                    ) : null}
                    <button type="button" onClick={() => { onSelect?.(vehicle.placa); setAislarUnidad(true); setMostrarLeyendaGeocercas(false); setSeccionFlota('historicas'); setConsolaSeccion('historicas'); setMostrandoContenidoFlota(true); }} className="mt-2 block w-full rounded-lg bg-emerald-700 px-3 py-2 text-center text-xs font-bold text-white hover:bg-emerald-800">Ver recorrido</button>
                    <button
                      type="button"
                      onClick={() => leerVentanaUnidad(vehicle)}
                      className="mt-1 inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 focus:outline-none focus:ring-2 focus:ring-emerald-300"
                      aria-label="Escuchar los datos de la máquina"
                    >
                      <Volume2 size={12} aria-hidden="true" />
                      Escuchar
                    </button>
                  </div>
                </Popup>
              </Marker>
            );
          })}
          {/* FASE 3.8: controles flotantes del mapa (leyenda, ficha, satélite, JARVIS). */}
          {(fuentePosiciones === 'real' && empresaId) || (geofences.length > 0 && mostrarLeyendaGeocercas) ? (
            <div className="pointer-events-none absolute bottom-3 left-3 z-[1100] flex max-w-[260px] flex-col items-start gap-2">
              {fuentePosiciones === 'real' && empresaId ? (
                <div className="pointer-events-auto">
                  <ControlCapaPaso
                    activo={capaPasoActiva}
                    onToggle={() => setCapaPasoActiva((valor) => !valor)}
                    resumen={resumenPasoDia}
                    cargando={Boolean(capaPaso?.cargando)}
                    error={capaPaso?.error || ''}
                    onRecargar={() => setCapaPasoVersion((n) => n + 1)}
                  />
                </div>
              ) : null}
              {geofences.length > 0 && mostrarLeyendaGeocercas ? (
                <div className="pointer-events-auto">
                  <LeyendaGrupos geofences={geofences} />
                </div>
              ) : null}
            </div>
          ) : null}
          <ControlVistaSatelite satelite={vistaSatelite} onToggle={() => setVistaSatelite((valor) => !valor)} />
          <FichaGeocerca
            geocerca={selectedGeofence}
            onCerrar={() => setSelectedGeofenceId('')}
            unidadesDentro={
              unidadesEnGeocerca.estado === 'cargando' || unidadesEnGeocerca.estado === 'error'
                ? null
                : unidadesEnGeocerca.filas.length
            }
          />
          <AsistenteMapa
            geofences={geofences}
            seleccion={selectedGeofence || null}
            onAccion={ejecutarAccionAsistente}
            unidades={vehiclesConPosicion}
          />
        </MapContainer>
        {mostrandoContenidoFlota ? (
          <div className="absolute inset-x-0 bottom-0 z-[1000] flex max-h-[50%] flex-col rounded-t-2xl border-t border-emerald-200 bg-white shadow-[0_-8px_24px_rgba(15,23,42,0.18)] lg:hidden">
            <div className="flex items-center justify-between gap-2 px-3 py-1.5">
              <p className="truncate text-xs font-bold uppercase tracking-wide text-slate-500">Herramienta</p>
              <button
                type="button"
                onClick={() => {
                  setMostrandoContenidoFlota(false);
                  setMostrarLeyendaGeocercas(true);
                }}
                aria-label="Ocultar herramienta"
                title="Ocultar"
                className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X size={16} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {contenidoPanelFlota}
            </div>
          </div>
        ) : null}
        </div>
      </div>
      {menuMapasAbierto ? createPortal(
        <div className="fixed inset-0 z-[80] lg:hidden" role="dialog" aria-modal="true" aria-label="Menú de mapas">
          <button
            type="button"
            aria-label="Cerrar menú de mapas"
            onClick={() => setMenuMapasAbierto(false)}
            className="menu-fondo absolute inset-0 bg-black/45"
          />
          <div className="menu-lateral absolute inset-y-0 left-0 flex w-[min(86%,320px)] flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between gap-2 bg-forest px-4 py-3">
              <span className="min-w-0 truncate text-sm font-bold text-white">Menú de mapas</span>
              <button
                type="button"
                onClick={() => setMenuMapasAbierto(false)}
                aria-label="Cerrar menú de mapas"
                title="Cerrar"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-white hover:bg-white/10"
              >
                <X size={18} />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-2" aria-label="Secciones del mapa">
              <MenuSecciones
                seccionId={seccionFlota}
                onSeleccionar={elegirSeccionMapa}
                compacto
                amplio
              />
            </nav>
          </div>
        </div>,
        document.body,
      ) : null}

      {/* 18/11/2026 (observación X): antes, si la lista de unidades no
          cargaba, el localizador, los grupos y las coordenadas desaparecían
          sin aviso. Ahora se explica el motivo y se puede reintentar. */}
      {!vehicles.length && fuentePosiciones !== 'demo' ? (
        <div className="mx-4 sm:mx-5 mb-3 flex flex-wrap items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] text-amber-800" role="status">
          <AlertCircle size={13} className="mt-0.5 shrink-0" />
          <span className="min-w-0 flex-1">
            {fuentePosiciones === 'cargando'
              ? 'Cargando las unidades: el localizador, los grupos y las coordenadas aparecen aquí en unos segundos.'
              : `No se pudo cargar la lista de unidades, por eso no aparecen el localizador, los grupos ni las coordenadas.${errorUnidades ? ` Motivo: ${errorUnidades}` : ''}`}
          </span>
          {fuentePosiciones !== 'cargando' && onReintentarUnidades ? (
            <button
              type="button"
              onClick={onReintentarUnidades}
              className="rounded-md border border-amber-300 bg-white px-2 py-1 font-semibold text-amber-800 hover:bg-amber-100"
            >
              Reintentar
            </button>
          ) : null}
        </div>
      ) : null}

      {(mostrandoContenidoFlota && seccionFlota === 'localizador') ? <div id="coordenadas-unidades" className="scroll-mt-4 px-4 sm:px-5 pb-3">{coordenadasNodo}</div> : null}

      {/* Coordenadas del recorrido: debajo del mapa, arriba de la consola Principal. */}
      {nodoRecorrido ? (
        <div id="recorrido-detallado" className="scroll-mt-4 px-4 sm:px-5 pb-3">{nodoRecorrido}</div>
      ) : null}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[#B8D8BE] px-3 py-1.5 text-[11px] text-slate-500 sm:px-4">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm border border-green-700 bg-green-500/30" />
          Límites reales importados
        </span>
        <span className="inline-flex items-center gap-1.5">
          <MapPin size={12} className="text-blue-600" />
          {fuentePosiciones === 'real'
            ? `Última posición real por unidad (${vehicles.length})`
            : fuentePosiciones === 'cargando'
              ? 'Cargando posiciones GPS…'
              : fuentePosiciones === 'ninguna'
                ? 'Sin posiciones disponibles'
                : 'Posiciones GPS simuladas'}
        </span>
        {rutaPuntos && rutaPuntos.length > 0 ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-4 h-0.5 rounded bg-blue-600" />
            Recorrido de {selectedId} · {rutaRangoTexto} · página {rutaPagina}/{rutaPlan?.totalPaginas || 1}
          </span>
        ) : null}
        {rutaPuntos && rutaPuntos.some((punto) => punto.es_alerta) ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 border border-white" />
            Alertas sobre la ruta
          </span>
        ) : null}
        <span className="inline-flex items-center gap-1.5 sm:ml-auto">
          <Info size={12} /> Haz clic en un polígono para ver sus atributos.
        </span>
      </div>
    </section>
  );
}
