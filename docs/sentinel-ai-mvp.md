# Sentinel AI V1

Módulo independiente de estaciones de palta. El acceso requiere empresa
activa y membresías cargadas; cualquier membresía activa de Pomalca bloquea
el módulo, también en RLS. Las reglas son umbrales provisionales ajustables:
no diagnostican Lasiodiplodia, no representan probabilidad de infección y no
sustituyen una inspección profesional.

## Instalación (no ejecutada automáticamente)

1. Aplicar `supabase/migrations/202612050001_sentinel.sql` al proyecto, tras
   revisar `onboarding_es_miembro` y las políticas de membresía existentes.
2. Desplegar `sentinel-ingest` **sin verificación JWT del gateway**; el
   endpoint comprueba su propio token por dispositivo. Ejemplo:
   `supabase functions deploy sentinel-ingest --no-verify-jwt`.
   `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` son variables del servidor,
   nunca del navegador o el firmware.
3. En Sentinel → Dispositivos, registrar una estación real y guardar el UUID
   y token mostrados una sola vez. Mantenerlos fuera del repositorio y de logs.
   Una estación de demostración no recibe token ni acepta telemetría real.

## ESP32

Enviar por HTTPS `POST https://<proyecto>.supabase.co/functions/v1/sentinel-ingest`
con `Authorization: Bearer <token individual>`, `x-device-id: <UUID>` y
`Content-Type: application/json`:

```json
{"secuencia":"arranque-01-000001","fecha":"2026-12-03T08:10:00-05:00","temperatura_aire":25.2,"humedad_relativa":82.1,"humedad_suelo":42,"suelo_tipo":"relativa","temperatura_suelo":22.4,"foliar_mojado":true,"bateria_v":3.9}
```

Hora con zona horaria obligatoria; sincronizar el reloj. Cada lectura debe
tener una secuencia única persistente por estación; un reintento con la misma
secuencia se confirma como duplicado sin insertar otra fila. Se admiten
reenvíos de hasta 30 días y un adelanto máximo de 5 minutos. Enviar cada 10
minutos y verificar certificado TLS. `suelo_tipo` es `relativa` o
`volumetrica_calibrada`: usar el segundo únicamente tras calibrar.
`foliar_mojado` es booleano; los umbrales del sensor requieren calibración.

## Limitaciones

- El modo demo genera 24 h de datos ficticios en el navegador y no almacena
  esas lecturas; su estación e inspecciones están identificadas como simuladas.
- Las reglas se evalúan al recibir una medición real reciente; las alertas
  quedan guardadas por lectura y se consultan en la sección. La demostración
  permite registrarlas manualmente identificadas como simulación. No hay
  cron, avisos push ni entrenamiento de modelos.
- La IA usa el servicio existente bajo demanda: puede no estar disponible y su
  salida debe ser revisada. No debe interpretarse como diagnóstico.
- El acumulado foliar es una cota observada, basada en dos lecturas mojadas
  consecutivas con separación máxima de 15 min; no completa huecos.
- No hay rotación/revocación de credenciales desde la interfaz, calibración
  asistida, verificación física, rate limiting dedicado ni prueba de carga.
  Para producción deben añadirse antes de desplegar dispositivos masivamente.
- Las fotografías son privadas; una subida parcial fallida puede dejar un
  objeto huérfano. Revisar retención y limpieza antes de producción.
- Las migraciones, Edge Function, RLS y almacenamiento no se han desplegado
  ni validado en un proyecto remoto por esta implementación.
