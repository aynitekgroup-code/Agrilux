# Sentinel AI — API de ingesta para ESP32 (v2)

Dispositivo → **Edge Function `sentinel-ingest`** de Supabase. HTTP REST simple, pensada para ESP32 con Arduino/PlatformIO (WiFi + cliente HTTP). No requiere librerías MQTT para la versión mínima.

> **Autenticación por dispositivo**: cada estación tiene su propio token (se entrega una vez al registrarla). Nunca se comparte el token de la empresa ni la service role key en el dispositivo.

## 1. Registro de la estación

Se hace desde la aplicación (pestaña **Dispositivos** → *Registrar estación*). La respuesta muestra **una sola vez**:

| Campo | Descripción |
|---|---|
| `id` | Identificador del dispositivo (`x-device-id` de las peticiones) |
| `token` | Token de 64 caracteres hexadecimales (Bearer) |

Guarde ambos en el ESP32 (flash/NVS). Si se pierde, se registra una estación nueva.

## 2. Envío de una medición

```
POST {SUPABASE_URL}/functions/v1/sentinel-ingest
Content-Type: application/json
Authorization: Bearer <TOKEN_DISPOSITIVO>
x-device-id: <ID_DISPOSITIVO>
```

### Cuerpo (todos los campos son opcionales, pero al menos uno debe venir)

| Campo | Tipo | Rango | Descripción |
|---|---|---|---|
| `fecha` | string ISO 8601 | ±30 días | Hora de la lectura. Si falta, usa la del servidor |
| `secuencia` | string | — | Identificador único de la lectura (p. ej. contador). **Duplicado → se ignora sin error** |
| `temperatura_aire` | number | −40 … 85 °C | Temperatura ambiental (DHT22/SHT31) |
| `humedad_relativa` | number | 0 … 100 % | Humedad ambiental |
| `humedad_suelo` | number | 0 … 100 % | Humedad del suelo (ver `suelo_tipo`) |
| `suelo_tipo` | string | `relativa` \| `volumetrica_calibrada` | `relativa` = escala del sensor, **no** es contenido volumétrico |
| `temperatura_suelo` | number | −55 … 125 °C | Temperatura en la raíz |
| `temperatura_foliar` | number | −40 … 85 °C | Temperatura foliar (nuevo en v2) |
| `humedad_foliar` | number | 0 … 100 % | Humedad foliar (nuevo en v2) |
| `foliar_mojado` | boolean | — | Sensor de mojado foliar (true/false) |
| `bateria_v` | number | 0 … 30 V | Voltaje de la batería |
| `gps_lat` / `gps_lon` | number | −90…90 / −180…180 | Posición de la estación (nuevo en v2) |
| `origen` | string | `dispositivo` \| `simulador` | Por defecto `dispositivo`; el simulador envía `simulador` |

### Respuestas

| Código | Cuerpo | Significado |
|---|---|---|
| `200` | `{"ok":true,"insertado":true}` | Lectura guardada |
| `200` | `{"ok":true,"insertado":false,"duplicado":true}` | `secuencia` ya existía: no se duplica |
| `401` | `{"error":"No autorizado"}` | Token o `x-device-id` inválidos |
| `422` | `{"error":"Medición inválida"}` | Algún valor fuera de rango o cuerpo vacío |
| `409` | `{"error":"Fuera de ventana"}` | `fecha` a más de 30 días o más de 5 minutos en el futuro |

## 3. Ejemplo mínimo (ESP32, Arduino)

```cpp
#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>

const char* URL = "https://RTZNNWGGG...supabase.co/functions/v1/sentinel-ingest";
const char* TOKEN = "TOKEN_DE_64_HEX";     // se guardó al registrar
const char* DEV_ID = "UUID_DEL_DISPOSITIVO";
const int INTERVALO_MS = 15 * 60 * 1000;   // 15 min (configurable)

void enviarLectura(float tAire, float hAire, float hSuelo, float tSuelo, float bateria) {
  StaticJsonDocument<512> doc;
  doc["fecha"] = iso8601Local();           // 2026-12-08T12:00:00-05:00
  doc["secuencia"] = String((uint32_t)(millis() / 1000)) + "-" + String(seq++);
  doc["temperatura_aire"] = tAire;
  doc["humedad_relativa"] = hAire;
  doc["humedad_suelo"] = hSuelo;
  doc["suelo_tipo"] = "relativa";
  doc["temperatura_suelo"] = tSuelo;
  doc["bateria_v"] = bateria;
  doc["origen"] = "dispositivo";

  String cuerpo; serializeJson(doc, cuerpo);

  HTTPClient http;
  http.begin(URL);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("Authorization", String("Bearer ") + TOKEN);
  http.addHeader("x-device-id", DEV_ID);
  int codigo = http.POST(cuerpo);          // 200 = ok (o duplicado)
  Serial.printf("POST %d: %s\n", codigo, http.getString().c_str());
  http.end();
}
```

**Buenas prácticas**

- Reintente con espera creciente (p. ej. 5 s, 30 s, 2 min) si la red falla; al recuperar, envíe con el mismo `secuencia` (el servidor descarta duplicados).
- Envíe `gps_lat/gps_lon` solo si tiene fix; si no, omita los campos (nunca 0,0).
- Con WiFi inestable, envíe en cola local y sincronice en orden cronológico.
- El intervalo configurado en la estación (columna `intervalo_min`, por defecto 15 min) es el que debe usar el dispositivo; la aplicación lo muestra en Dispositivos.

## 4. Probar sin hardware

```bash
# Serie local (no toca la red):
node scripts/sentinel-simulador.mjs --local --horas 24 --intervalo 15

# Contra la base (marcada siempre como origen "simulador"):
export SENTINEL_INGEST_URL="https://...supabase.co/functions/v1/sentinel-ingest"
export SENTINEL_DEVICE_ID="..."
export SENTINEL_DEVICE_TOKEN="..."
node scripts/sentinel-simulador.mjs --enviar --horas 6 --intervalo 15
```

Todas las lecturas del simulador se guardan con `origen='simulador'` y la interfaz las muestra como **datos de demostración**.

## 5. Despliegue de la función

```bash
supabase functions deploy sentinel-ingest --no-verify-jwt
```

`--no-verify-jwt` es intencional: la función valida su propio token por dispositivo en cada petición. Los secretos (`SUPABASE_SERVICE_ROLE_KEY`) los inyecta Supabase; **nunca** se comparten con el navegador ni con el repositorio.
