#!/usr/bin/env node
/**
 * agentes/zonar/agente.mjs
 * Agente local Zonar -> Agrilux (corre en la PC de Carlos; sale con su IP).
 *
 * Uso:
 *   node agente.mjs correr                 descarga lo de AYER y lo ingresa
 *   node agente.mjs correr --probar        solo 1 unidad (prueba de humo)
 *   node agente.mjs correr --desde=2026-11-10 --hasta=2026-11-12
 *   node agente.mjs correr                 ayer + los días que falten de los últimos 31 (recupera huecos)
 *   node agente.mjs correr --sin-ingerir   solo descarga los JSON (nada a Agrilux)
 *   node agente.mjs correr --unidades=1414-1K,T-01
 *   node agente.mjs envivo                 tiempo real: lee Zonar cada 2 min (Ctrl+C para salir)
 *   node agente.mjs envivo --una-vez       una sola vuelta (para probar)
 *   node agente.mjs descubrir              primera corrida de diagnóstico
 *   node agente.mjs estado                 último resumen guardado
 *
 * Credenciales: node configurar.mjs  (se guardan en %APPDATA%\agrilux-zonar).
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { RUTAS, cargarConfig, asegurarCarpetas } from './src/config.js';
import { crearLog, ejecutarCorrida } from './src/pipeline.js';
import { ejecutarEnVivo } from './src/envivo.js';
import { conectarAgrilux, diasIncompletos } from './src/agrilux.js';
import {
  loginZonar, crudoUnidades, crudoArbolUnidades, crudoHistorial, hoyPeru, restarDias,
} from './src/zonar.js';
import { fechaDesdeJsonZonar, armarFilaZonar } from './lib/parse.js';
import { auditarHistorial } from './src/auditoria.js';
import { supervisarZonar } from './src/supervision.js';
import { reconciliarHistorial } from './src/reconciliar.js';
import { descargarResumenOficial, guardarResumenesOficiales } from './src/resumenOficial.js';

function parsear(argv) {
  return parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      desde: { type: 'string' },
      hasta: { type: 'string' },
      unidades: { type: 'string' },
      probar: { type: 'boolean' },
      'sin-ingerir': { type: 'boolean' },
      'sin-guardar': { type: 'boolean' },
      'fecha-modo': { type: 'string' },
      'una-vez': { type: 'boolean' },
      intervalo: { type: 'string' },
      historial: { type: 'string' },
      aplicar: { type: 'boolean' },
      'dias-recientes': { type: 'string' },
    },
  });
}

/* ── descubrir: diagnóstico de la primera corrida ─────────────────────────── */

async function modoDescubrir(cfg, log) {
  const carpeta = RUTAS.descubrimiento;
  const desde = restarDias(hoyPeru(), 1);
  const hasta = desde;

  log.info('Modo descubrir: login + unidades + 1 historial de muestra.');
  const sesion = await loginZonar(cfg.zonar);
  log.info(`Zonar OK (${sesion.fullname || cfg.zonar.usuario}) · userId=${sesion.userId}`);

  // a) Unidades crudas
  const unidades = await crudoUnidades(cfg.zonar, sesion.token);
  fs.writeFileSync(pathJoin(carpeta, 'unidades.json'), JSON.stringify(unidades, null, 1));
  log.info(`Unidades: ${unidades.length} marcadores. Guardado en ${pathJoin(carpeta, 'unidades.json')}`);
  if (unidades[0]) {
    log.info(`  ejemplo: ${JSON.stringify(unidades[0]).slice(0, 400)}`);
    // GetUnitsLocator puede traer UnitID o solo MarkerID (el que usa la UI).
    const conUnitId = unidades.filter((u) => u.UnitID ?? u.unitId ?? u.MarkerID).length;
    const conNombre = unidades.filter((u) => String(u.MarkerName || u.Unit || '').trim()).length;
    log.info(`  con UnitID: ${conUnitId}/${unidades.length} · con nombre: ${conNombre}/${unidades.length}`);
  }

  // b) Árbol REST (best-effort, para comparar)
  try {
    const arbol = await crudoArbolUnidades(cfg.zonar, sesion.token);
    fs.writeFileSync(pathJoin(carpeta, 'arbol-unidades.json'), JSON.stringify(arbol, null, 1));
    log.info(`Árbol GROUPSANDUNITS: guardado (${Array.isArray(arbol) ? `${arbol.length} nodos` : typeof arbol}).`);
    if (Array.isArray(arbol) && arbol[0]) log.info(`  ejemplo nodo: ${JSON.stringify(arbol[0]).slice(0, 400)}`);
  } catch (e) {
    log.aviso(`Árbol REST no disponible: ${e.message}`);
  }

  // c) Historial de muestra de la primera unidad
  const muestra = unidades[0];
  if (!muestra) throw new Error('No hay unidades para la muestra.');
  const unitId = muestra.UnitID ?? muestra.unitId ?? muestra.MarkerID;
  const nombre = muestra.MarkerName ?? muestra.Unit ?? String(unitId);
  log.info(`Historial de muestra: ${nombre} (id ${unitId}) · ${desde} → ${hasta}`);
  const marcas = await crudoHistorial(cfg.zonar, sesion.token, { unitId, desde, hasta });
  fs.writeFileSync(pathJoin(carpeta, 'historial-muestra.json'), JSON.stringify(marcas, null, 1));
  log.info(`  ${marcas.length} marcas. Guardado en ${pathJoin(carpeta, 'historial-muestra.json')}`);

  if (marcas.length) {
    const primera = marcas[0];
    log.info(`  claves: ${Object.keys(primera).join(', ')}`);
    const fechas = marcas.slice(0, 5).map((m) => m.LastEventDate ?? m.Date);
    log.info(`  fechas crudas: ${JSON.stringify(fechas)}`);
    log.info(`  fechas normalizadas: ${JSON.stringify(fechas.map((f) => fechaDesdeJsonZonar(f, cfg.corrida.fecha_modo)))}`);

    let ok = 0;
    let malas = 0;
    const ejemplosError = [];
    for (const m of marcas) {
      const { error } = armarFilaZonar(m, 'EMPRESA-PRUEBA', null, { fechaModo: cfg.corrida.fecha_modo });
      if (error) {
        malas += 1;
        if (ejemplosError.length < 5) ejemplosError.push(`${error} → ${JSON.stringify(m).slice(0, 200)}`);
      } else ok += 1;
    }
    log.info(`  filas válidas: ${ok} · inválidas: ${malas}`);
    ejemplosError.forEach((e) => log.aviso(`  inválida: ${e}`));

    const { row } = armarFilaZonar(primera, 'EMPRESA-PRUEBA', 'USER-PRUEBA', { fechaModo: cfg.corrida.fecha_modo });
    if (row) log.info(`  fila de ejemplo: ${JSON.stringify(row).slice(0, 500)}`);
  } else {
    log.aviso('  sin marcas para ese día (¿la unidad estuvo sin reportar?).');
  }

  log.info('Descubrimiento listo. Revisa los archivos y, si el formato de fecha se ve bien,');
  log.info('corre la prueba real:  node agente.mjs correr --probar');
}

/* ── estado ───────────────────────────────────────────────────────────────── */

function modoEstado() {
  if (!fs.existsSync(RUTAS.estado)) {
    console.log('Todavía no hay corridas registradas (no existe estado.json).');
    return;
  }
  console.log(fs.readFileSync(RUTAS.estado, 'utf8'));
}

/* ── main ─────────────────────────────────────────────────────────────────── */

function pathJoin(dir, archivo) {
  return path.join(dir, archivo);
}

async function main() {
  const { values, positionals } = parsear(process.argv.slice(2));
  const comando = (positionals[0] || 'correr').toLowerCase();

  if (comando === 'estado') {
    modoEstado();
    return;
  }

  asegurarCarpetas();
  const cfg = cargarConfig();

  if (values['fecha-modo']) {
    if (!['auto', 'local', 'utc'].includes(values['fecha-modo'])) {
      throw new Error(`--fecha-modo debe ser auto, local o utc (recibido: ${values['fecha-modo']})`);
    }
    cfg.corrida.fecha_modo = values['fecha-modo'];
  }

  const log = crearLog();
  log.info(`Agente Zonar→Agrilux · comando: ${comando} · log: ${log.archivo}`);

  if (comando === 'supervisar') {
    const agrilux = await conectarAgrilux(cfg.agrilux);
    log.info(`Supervisión Zonar: ${JSON.stringify(await supervisarZonar(agrilux.supabase, agrilux.empresaId))}`);
    return;
  }

  if (comando === 'resumen-oficial') {
    const hoy = hoyPeru();
    const diasRecientes = values['dias-recientes'] == null ? null : Number(values['dias-recientes']);
    if (diasRecientes != null && (!Number.isInteger(diasRecientes) || diasRecientes < 1 || diasRecientes > 3)) {
      throw new Error('--dias-recientes debe estar entre 1 y 3.');
    }
    if (diasRecientes && (values.desde || values.unidades || values.hasta)) {
      throw new Error('No combines --dias-recientes con filtros manuales.');
    }
    if (values.hasta && values.hasta !== values.desde) throw new Error('Solo un día por ejecución manual.');
    const dias = diasRecientes ? Array.from({ length: diasRecientes }, (_, i) => restarDias(hoy, i + 1))
      : [values.desde || restarDias(hoy, 1)];
    if (dias.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d) || d >= hoy)) {
      throw new Error('El resumen oficial solo se importa para días cerrados de Perú.');
    }
    const { listarUnidades } = await import('./src/zonar.js');
    const sesion = await loginZonar(cfg.zonar);
    const unidades = await listarUnidades(cfg.zonar, sesion.token);
    const placaFiltro = String(values.unidades || '').trim().toUpperCase();
    if (placaFiltro.includes(',')) throw new Error('Indica solo una placa por filtro.');
    const seleccion = unidades.map((u) => ({
      unitId: u.unitId, placa: String(u.nombre || '').split('/')[0].trim().toUpperCase(),
    })).filter((u) => !placaFiltro || u.placa === placaFiltro);
    if (!seleccion.length || placaFiltro && seleccion.length !== 1
      || new Set(seleccion.map((u) => u.placa)).size !== seleccion.length) {
      throw new Error('La selección contiene placas duplicadas o no identifica la unidad.');
    }
    const filas = [];
    let sinFila = 0;
    for (const dia of dias) {
      for (const item of seleccion) {
        const fila = await descargarResumenOficial(cfg.zonar, sesion.token, { ...item, dia });
        if (fila) filas.push(fila);
        else sinFila += 1;
        log.info(`Resumen oficial ${item.placa} ${dia}: ${fila ? 'validado' : 'sin fila en Zonar'}`);
        if (seleccion.length > 1) await new Promise((resolve) => setTimeout(resolve, Math.max(200, cfg.corrida.delay_ms)));
      }
    }
    let guardadas = 0;
    if (values.aplicar && filas.length) {
      const agrilux = await conectarAgrilux(cfg.agrilux);
      guardadas = await guardarResumenesOficiales(agrilux.supabase, agrilux.empresaId, filas);
    }
    log.info(`Resumen oficial: ${JSON.stringify({ dias, unidades: seleccion.length, filas: filas.length, sinFila, guardadas, aplicado: Boolean(values.aplicar) })}`);
    return;
  }

  if (comando === 'auditar' || comando === 'reconciliar') {
    const placa = String(values.unidades || '').trim().toUpperCase();
    const diasRecientes = values['dias-recientes'] == null ? null : Number(values['dias-recientes']);
    if (comando === 'auditar' && (!placa || placa.includes(',') || !values.desde || (values.hasta && values.hasta !== values.desde))) {
      throw new Error('Usa auditar --unidades=PLACA --desde=AAAA-MM-DD para una unidad y un día.');
    }
    if (comando === 'reconciliar' && (diasRecientes !== null && (!Number.isInteger(diasRecientes) || diasRecientes < 1 || diasRecientes > 3))) {
      throw new Error('--dias-recientes debe estar entre 1 y 3.');
    }
    if (comando === 'reconciliar' && !diasRecientes && (!placa || placa.includes(',') || !values.desde || values.hasta && values.hasta !== values.desde)) {
      throw new Error('Indica una placa y día o --dias-recientes=2.');
    }
    if (comando === 'reconciliar' && diasRecientes && (values.desde || values.hasta || placa)) throw new Error('No combines --dias-recientes con otros filtros.');
    const { listarUnidades, historialUnidad } = await import('./src/zonar.js');
    const sesion = await loginZonar(cfg.zonar);
    const unidades = await listarUnidades(cfg.zonar, sesion.token);
    const agrilux = await conectarAgrilux(cfg.agrilux);
    const seleccion = diasRecientes ? unidades.map((u) => ({
      unidad: u, placa: String(u.nombre || '').split('/')[0].trim().toUpperCase(),
    })) : unidades.filter((u) => String(u.nombre || '').split('/')[0].trim().toUpperCase() === placa)
      .map((u) => ({ unidad: u, placa }));
    if (!seleccion.length || !diasRecientes && seleccion.length !== 1) throw new Error('La placa no identifica exactamente una unidad de Zonar.');
    const hoy = hoyPeru();
    const placasVistas = new Set();
    for (const item of seleccion) {
      if (!item.placa || !item.unidad.unitId || placasVistas.has(item.placa)) {
        throw new Error('Zonar devolvió placas o identificadores vacíos/duplicados; se detuvo toda la reconciliación.');
      }
      placasVistas.add(item.placa);
    }
    // Revisión de días cerrados: incluye AYER y hasta dos días previos.
    const dias = diasRecientes ? Array.from({ length: diasRecientes }, (_, i) => restarDias(hoy, i + 1)) : [values.desde];
    if (comando === 'reconciliar' && dias.some((dia) => dia >= hoy)) {
      throw new Error('Solo se reconcilian días cerrados en hora de Perú.');
    }
    let fallos = 0;
    for (const dia of dias) {
      for (const item of seleccion) {
        try {
          const params = {
            ...agrilux, unitId: item.unidad.unitId, placa: item.placa, dia, zonar: cfg.zonar,
            token: sesion.token, historialUnidad, fechaModo: cfg.corrida.fecha_modo,
          };
          const resultado = comando === 'auditar' ? await auditarHistorial(params)
            : await reconciliarHistorial(params, { aplicar: Boolean(values.aplicar) });
          log.info(`${comando}: ${JSON.stringify(resultado)}`);
        } catch (e) {
          fallos += 1;
          log.aviso(`${comando} ${item.placa} ${dia}: ${e.message}`);
        }
        if (seleccion.length > 1) await new Promise((resolve) => setTimeout(resolve, Math.max(200, cfg.corrida.delay_ms)));
      }
    }
    if (fallos) throw new Error(`${fallos} unidad/día fallaron; revisar log antes de considerar la reconciliación completa.`);
    return;
  }

  if (comando === 'descubrir') {
    await modoDescubrir(cfg, log);
    return;
  }
  if (comando === 'envivo') {
    await ejecutarEnVivo(cfg, {
      unaVez: Boolean(values['una-vez']),
      intervaloSeg: values.intervalo ? Number(values.intervalo) : null,
      historialMin: values.historial ? Number(values.historial) : null,
    }, log);
    return;
  }
  if (comando !== 'correr') {
    throw new Error(`Comando desconocido: "${comando}". Usa: correr | envivo | descubrir | estado.`);
  }

  const opts = {
    desde: values.desde || null,
    hasta: values.hasta || null,
    probar: Boolean(values.probar),
    sinIngerir: Boolean(values['sin-ingerir']),
    guardar: values['sin-guardar'] ? false : undefined,
    unidades: values.unidades
      ? values.unidades.split(',').map((s) => s.trim()).filter(Boolean)
      : null,
  };

  // 18/11/2026: sin --desde, además de ayer revisa los últimos
  // corrida.dias_recuperar días y baja DÍA POR DÍA los que falten o estén
  // incompletos (así un apagón de la PC no deja huecos como el del 12 al 15/11).
  if (!opts.desde && !opts.probar && !opts.sinIngerir && cfg.corrida.dias_recuperar > 0) {
    const ayer = restarDias(hoyPeru(), 1);
    const inicio = restarDias(ayer, cfg.corrida.dias_recuperar);
    let dias = [ayer];
    try {
      const agrilux = await conectarAgrilux(cfg.agrilux);
      const faltan = await diasIncompletos(agrilux, inicio, ayer);
      dias = [...new Set([...faltan.map((f) => f.dia), ayer])].sort();
      const huecos = faltan.filter((f) => f.dia !== ayer);
      if (huecos.length) {
        log.aviso(`Días incompletos en Agrilux que se recuperan ahora: ${huecos.map((f) => `${f.dia} (${f.posiciones})`).join(', ')}`);
      }
    } catch (e) {
      log.aviso(`No se pudo revisar los días faltantes (${e.message}); se baja solo ayer.`);
    }
    let algunoOk = false;
    for (const dia of dias) {
      const r = await ejecutarCorrida(cfg, { ...opts, desde: dia, hasta: dia }, log);
      algunoOk = algunoOk || r.ok || r.unidades_ok > 0;
    }
    if (!algunoOk) process.exitCode = 1;
    return;
  }

  const resumen = await ejecutarCorrida(cfg, opts, log);
  if (!resumen.ok && resumen.unidades_ok === 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(`\n[ERROR] ${e.message}`);
  try {
    asegurarCarpetas();
    fs.appendFileSync(
      path.join(RUTAS.logs, 'errores.log'),
      `[${new Date().toISOString()}] ${e.message}\n`,
    );
  } catch {
    /* mejor esfuerzo */
  }
  process.exitCode = 1;
});
