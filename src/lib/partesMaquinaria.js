// El parte de campo, no la telemetría, es la fuente de horas pagables.
// Todas las escrituras pasan por RPC con comprobación de membresía y rol.
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const HORA_LOCAL = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d$/;
const TAMANO_PAGINA = 500;

function texto(valor, maximo) {
  const resultado = String(valor ?? '').trim();
  if (!resultado || resultado.length > maximo) throw new Error(`Texto obligatorio (máximo ${maximo} caracteres).`);
  return resultado;
}

export function fechaHoraParte(valor) {
  const cadena = String(valor || '');
  if (!HORA_LOCAL.test(cadena)) throw new Error('Introduce fecha y hora válidas en Perú.');
  const fecha = new Date(`${cadena}:00-05:00`);
  if (!Number.isFinite(fecha.getTime())
    || new Date(fecha.getTime() - 5 * 3600000).toISOString().slice(0, 16) !== cadena) {
    throw new Error('Fecha u hora imposible.');
  }
  return fecha.toISOString();
}

export function prepararParte(formulario, ahora = Date.now()) {
  const fuente = formulario.fuente;
  if (!['zonar', 'hunter'].includes(fuente)) throw new Error('Selecciona Zonar o Hunter.');
  const equipo = texto(formulario.equipo, 128);
  const dia = String(formulario.dia || '');
  if (!DIA.test(dia)) throw new Error('Día inválido.');
  const desde = fechaHoraParte(formulario.desde);
  const hasta = fechaHoraParte(formulario.hasta);
  const segundosTurno = (Date.parse(hasta) - Date.parse(desde)) / 1000;
  if (formulario.desde.slice(0, 10) !== dia || segundosTurno <= 0
    || segundosTurno > 86400 || Date.parse(hasta) > ahora) {
    throw new Error('El turno debe empezar el día indicado, durar como máximo 24 h y haber terminado.');
  }
  const horas = Number(String(formulario.horas || '').replace(',', '.'));
  const segundos = Math.round(horas * 3600);
  if (!Number.isFinite(horas) || horas <= 0 || !Number.isInteger(segundos)
    || segundos < 1 || segundos > segundosTurno) {
    throw new Error('Las horas declaradas deben ser positivas y no superar el turno.');
  }
  return {
    p_fuente: fuente, p_equipo_id: equipo, p_dia: dia,
    p_desde: desde, p_hasta: hasta, p_area: texto(formulario.area, 200),
    p_folio: texto(formulario.folio, 100), p_actividad: texto(formulario.actividad, 500),
    p_horas_declaradas_seg: segundos,
  };
}

export async function listarPartes(sb, empresaId, dia) {
  if (!DIA.test(dia)) throw new Error('Día inválido.');
  const filas = [];
  for (let offset = 0; offset < 10000; offset += TAMANO_PAGINA) {
    // Orden total y páginas explícitas: PostgREST limita por defecto a 1000.
    const { data, error } = await sb.from('partes_maquinaria')
      .select('id,empresa_id,fuente,equipo_id,dia,desde,hasta,area,folio,actividad,horas_declaradas_seg,horas_aprobadas_seg,estado,motivo_revision,presentado_por,presentado_en,revisado_por,revisado_en')
      .eq('empresa_id', empresaId).eq('dia', dia)
      .order('presentado_en', { ascending: true }).order('id', { ascending: true })
      .range(offset, offset + TAMANO_PAGINA - 1);
    if (error) throw error;
    filas.push(...(data || []));
    if (!data || data.length < TAMANO_PAGINA) return filas;
  }
  throw new Error('Hay más de 10 000 partes este día: acota la consulta antes de exportar.');
}

export async function presentarParte(sb, empresaId, formulario) {
  const { data, error } = await sb.rpc('presentar_parte_maquinaria', {
    p_empresa_id: empresaId, ...prepararParte(formulario),
  });
  if (error) throw error;
  return data;
}

export async function revisarParte(sb, parte, { aprobar, horas, motivo }) {
  if (!parte?.id || parte.estado !== 'pendiente') throw new Error('El parte ya no está pendiente.');
  const razon = texto(motivo, 1000);
  if (razon.length < 5) throw new Error('Explica la decisión en al menos 5 caracteres.');
  let segundos = null;
  if (aprobar === true) {
    const cifra = Number(String(horas ?? '').replace(',', '.'));
    segundos = Math.round(cifra * 3600);
    const turno = (Date.parse(parte.hasta) - Date.parse(parte.desde)) / 1000;
    if (String(horas ?? '').trim() === '' || !Number.isFinite(cifra)
      || cifra < 0 || !Number.isInteger(segundos) || segundos > turno) {
      throw new Error('Las horas aprobadas deben estar entre 0 y la duración del turno.');
    }
  } else if (aprobar !== false) throw new Error('Decisión inválida.');
  const { error } = await sb.rpc('revisar_parte_maquinaria', {
    p_parte_id: parte.id, p_aprobar: aprobar,
    p_horas_aprobadas_seg: segundos, p_motivo: razon,
  });
  if (error) throw error;
}

export function textoExcel(valor) {
  const cadena = String(valor ?? '');
  return /^[\s]*[=+\-@]/.test(cadena) ? `'${cadena}` : cadena;
}

export function partesAprobadosParaExcel(partes) {
  return partes.filter((parte) => parte.estado === 'aprobado'
    && Number.isInteger(parte.horas_aprobadas_seg)
    && parte.horas_aprobadas_seg >= 0
    && parte.revisado_por && parte.revisado_en).map((parte) => ({
    'Parte ID': parte.id,
    'Folio': textoExcel(parte.folio),
    'Día': parte.dia,
    'Proveedor': parte.fuente,
    'Equipo ID': textoExcel(parte.equipo_id),
    'Área': textoExcel(parte.area),
    'Actividad': textoExcel(parte.actividad),
    'Desde (Perú)': new Date(parte.desde).toLocaleString('es-PE', { timeZone: 'America/Lima' }),
    'Hasta (Perú)': new Date(parte.hasta).toLocaleString('es-PE', { timeZone: 'America/Lima' }),
    'Segundos aprobados': parte.horas_aprobadas_seg,
    'Horas aprobadas (h)': parte.horas_aprobadas_seg / 3600,
    'Presentado por': parte.presentado_por,
    'Aprobado por': parte.revisado_por,
    'Aprobado en': parte.revisado_en,
    'Motivo': textoExcel(parte.motivo_revision),
  }));
}
