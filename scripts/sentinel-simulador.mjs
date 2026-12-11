#!/usr/bin/env node
/**
 * scripts/sentinel-simulador.mjs — Simulador de dispositivo IoT Sentinel AI
 *
 * Genera lecturas de los 7 sensores del ESP32 sin hardware físico y las
 * identifica siempre como `origen: "simulador"` (la base las guarda marcadas
 * y la interfaz las muestra como demostración).
 *
 * Modos:
 *   --local   (por defecto) imprime las lecturas en JSON; no toca la red.
 *   --enviar  hace POST a la Edge Function sentinel-ingest (requiere
 *             SENTINEL_INGEST_URL, SENTINEL_DEVICE_ID y SENTINEL_DEVICE_TOKEN).
 *
 * Uso:
 *   node scripts/sentinel-simulador.mjs --local --horas 24 --intervalo 15
 *   node scripts/sentinel-simulador.mjs --enviar --horas 6 --intervalo 15
 *
 * Variables (solo --enviar): ver .env.example. Nunca se suben al repositorio.
 */
import { writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const modo = args.includes('--enviar') ? 'enviar' : 'local';
const leer = (clave, defecto) => {
  const i = args.indexOf(clave);
  return i >= 0 && args[i + 1] ? args[i + 1] : defecto;
};
const horas = Number(leer('--horas', '24'));
const intervaloMin = Number(leer('--intervalo', '15'));
const salida = leer('--salida', '');

if (!Number.isFinite(horas) || horas <= 0 || horas > 24 * 30) {
  console.error('--horas debe estar entre 0 y 720 (30 días).'); process.exit(1);
}
if (!Number.isFinite(intervaloMin) || intervaloMin < 1 || intervaloMin > 1440) {
  console.error('--intervalo debe estar entre 1 y 1440 minutos.'); process.exit(1);
}

/** Onda suave determinista: mismo número de serie → mismas lecturas. */
const onda = (i, fase, amplitud, base) =>
  +(base + amplitud * Math.sin(i / 9 + fase)).toFixed(1);

/**
 * Genera la serie de lecturas. `desde` permite backfill histórico (hasta 30
 * días, límite del ingest). Marcas de escenario para probar el motor:
 *  - 12 % de las lecturas: humedad foliar alta sostenida (hongo favorable)
 *  - 8 %: suelo seco (estrés hídrico)
 *  - 5 %: batería baja (alerta de batería)
 */
export function generarLecturas({ horas, intervaloMin, ahora = Date.now() } = {}) {
  const total = Math.max(1, Math.floor((horas * 60) / intervaloMin));
  const inicio = ahora - total * intervaloMin * 60000;
  const filas = [];
  for (let i = 0; i < total; i += 1) {
    const fecha = new Date(inicio + i * intervaloMin * 60000);
    const escenario = i % 100;
    const humedadFoliar = escenario < 12
      ? +(90 + 6 * Math.sin(i / 5)).toFixed(1)
      : +(55 + 15 * Math.sin(i / 11)).toFixed(1);
    const humedadSuelo = escenario >= 12 && escenario < 20
      ? +(14 + 3 * Math.sin(i / 7)).toFixed(1)
      : +(40 + 6 * Math.sin(i / 13)).toFixed(1);
    filas.push({
      fecha: fecha.toISOString(),
      secuencia: `sim-${fecha.toISOString().replace(/[:.]/g, '-')}`,
      temperatura_aire: onda(i, 0, 4, 26),
      humedad_relativa: onda(i, 1.2, 10, 75),
      humedad_suelo: humedadSuelo,
      suelo_tipo: 'relativa',
      temperatura_suelo: onda(i, 0.6, 2, 23),
      temperatura_foliar: onda(i, 0.3, 3.5, 27),
      humedad_foliar: humedadFoliar,
      foliar_mojado: humedadFoliar >= 85,
      bateria_v: escenario >= 95 ? +(3.28 + 0.02 * Math.sin(i)).toFixed(2)
        : +(3.9 + 0.1 * Math.sin(i / 35)).toFixed(2),
      gps_lat: -6.81, gps_lon: -79.77,
      origen: 'simulador',
    });
  }
  return filas;
}

async function enviar(url, deviceId, token, filas) {
  let enviados = 0; let duplicados = 0; let errores = 0;
  for (const fila of filas) {
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'x-device-id': deviceId,
        },
        body: JSON.stringify(fila),
      });
      const data = await r.json().catch(() => ({}));
      if (r.ok && data.duplicado) duplicados += 1;
      else if (r.ok) enviados += 1;
      else { errores += 1; console.error(`  ✗ ${r.status} ${data.error || ''} (${fila.secuencia})`); }
    } catch (e) { errores += 1; console.error(`  ✗ red: ${e.message}`); }
  }
  return { enviados, duplicados, errores };
}

const filas = generarLecturas({ horas, intervaloMin });

if (modo === 'local') {
  const texto = JSON.stringify(filas, null, 2);
  if (salida) { writeFileSync(salida, texto); console.log(`${filas.length} lecturas → ${salida}`); }
  else console.log(texto);
  console.error(`Simulación local: ${filas.length} lecturas de ${horas} h cada ${intervaloMin} min (origen: simulador).`);
} else {
  const url = process.env.SENTINEL_INGEST_URL;
  const deviceId = process.env.SENTINEL_DEVICE_ID;
  const token = process.env.SENTINEL_DEVICE_TOKEN;
  if (!url || !deviceId || !token) {
    console.error('Faltan SENTINEL_INGEST_URL, SENTINEL_DEVICE_ID o SENTINEL_DEVICE_TOKEN (ver .env.example).');
    process.exit(1);
  }
  console.error(`Enviando ${filas.length} lecturas a ${url} …`);
  const r = await enviar(url, deviceId, token, filas);
  console.error(`Listo: ${r.enviados} guardadas, ${r.duplicados} duplicadas, ${r.errores} con error.`);
  if (r.errores > 0) process.exitCode = 1;
}
