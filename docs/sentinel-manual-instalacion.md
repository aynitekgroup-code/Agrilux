# Agrilux Sentinel AI — Manual de instalación y despliegue

Guía paso a paso para instalar Sentinel AI (IoT + riesgos + WhatsApp) en un proyecto Supabase + Vercel existente. **Ningún paso modifica funcionalidades ya existentes de Agrilux**: todo vive en tablas, funciones y rutas nuevas.

> Eslogan: *Anticipamos los riesgos antes de que se conviertan en pérdidas.*

## 0. Requisitos

- Proyecto Supabase con acceso al **SQL Editor** y a **Edge Functions**.
- Proyecto Vercel con acceso a variables de entorno (el plan Hobby ya usa 12 funciones serverless; Sentinel no añade ninguna en Vercel: todo pasa por Edge Functions de Supabase).
- Node.js 18+ en la máquina de trabajo (pruebas y simulador).
- Opcional: credenciales de **WhatsApp Business Cloud API** (Meta) para envíos reales.

## 1. Base de datos (SQL Editor, en este orden)

> **Estado: ya aplicadas el 08/12/2026 en el proyecto `rtznwwggggjcjfjzqsax`** (pasos 1 a 3 ejecutados y verificados). Los pasos siguientes siguen pendientes. Si se instala en otro proyecto, ejecutar en este orden:

1. `scripts/onboarding-es-miembro.sql` — solo si nunca se instaló (`onboarding_es_miembro`/`onboarding_es_admin`).
2. `supabase/migrations/202612050001_sentinel.sql` — esquema V1 (dispositivos, mediciones, alertas, observaciones, RLS, bucket `sentinel-fotos`).
3. `supabase/migrations/202612080002_sentinel_v2.sql` — esquema V2 (GPS/fundo/cultivo/intervalo, sensores foliares, origen simulador, alertas con nivel/explicación/validación, reglas versionadas, destinatarios con consentimiento, historial de mensajes y conversación, `sentinel_empresa_de_telefono`).
4. `scripts/cron-sentinel.sql` — **opcional**: alertas cada 30 min y reporte diario. Reemplazar `REEMPLAZA_CRON_SECRET` y `REEMPLAZA_EMPRESA_ID` antes de ejecutar.

> La V1 **no es idempotente** en las políticas de storage: si ya existe `sentinel_fotos_select`, ejecutarla de nuevo termina en error `42710` en esa última línea (lo demás ya quedó aplicado). En una base limpia no hay problema.

Verificación:

```sql
select table_name from information_schema.tables
 where table_schema = 'public' and table_name like 'sentinel_%' order by 1;
select rolle_name, table_name from information_schema.role_table_grants
 where table_name like 'sentinel_%' and grantee = 'anon';
```

## 2. Edge Functions

```bash
supabase functions deploy sentinel-ingest --no-verify-jwt
supabase functions deploy sentinel-whatsapp
```

Secretos (Dashboard → Edge Functions → Secrets, o CLI):

| Secreto | Obligatorio | Uso |
|---|---|---|
| `WHATSAPP_TOKEN` | no (fase de prueba) | Token de Meta; **sin él el modo es simulación** |
| `WHATSAPP_PHONE_NUMBER_ID` | no | Número oficial de WhatsApp Business |
| `WHATSAPP_VERIFY_TOKEN` | sí si hay webhook | Cadena acordada con Meta para verificar el webhook |
| `WHATSAPP_APP_SECRET` | recomendado | Valida la firma `X-Hub-Signature-256` de Meta |
| `CRON_SECRET` | sí si usa pg_cron | Cabecera `x-cron-secret` de los cron |

`SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` los inyecta Supabase.

## 3. Variables de entorno

Copiar `.env.example` a `.env` (local) y configurar en Vercel (producción). Reglas:

- Todo lo que empieza con `VITE_` es **público** (va al navegador).
- El resto son **secretos del servidor**: nunca se suben al repositorio ni se exponen en el frontend.
- WhatsApp: los tokens solo viven en los secretos de la Edge Function.

## 4. Aplicación

```bash
npm ci
cp .env.example .env   # completar valores
npm test               # 383 pruebas
npm run build          # compilación + PWA
```

Despliegue: subir a la rama `main` (Vercel publica automáticamente en `https://www.vitalfarmbright.store`).

Acceso: ruta `/sentinel` (guardián `RutaSentinel`). **Pomalca no ve Sentinel AI** (la RLS `sentinel_acceso` y `puedeVerSentinel` excluyen esa membresía).

> Nota de rendimiento: el service worker precachea `index.html`; para ver un despliegue nuevo hay que desregistrar el SW y borrar `workbox-precache*`.

## 5. Puesta en marcha (checklist de aceptación)

1. Crear empresa y fundo → ya existente en Agrilux.
2. Pestaña **Dispositivos** → *Registrar estación* → copiar `id` y `token` (se muestran una sola vez).
3. Generar datos:
   ```bash
   node scripts/sentinel-simulador.mjs --enviar --horas 24 --intervalo 15
   ```
   Todas las lecturas quedan con `origen = simulador` y la interfaz las marca como **datos de demostración**.
4. **Vista general**: semáforo, mapa, tabla de sectores, conectividad, batería, gráficos, alertas, recomendaciones, historial WhatsApp y exportación CSV (filtros por fundo, sector, dispositivo, nivel, búsqueda y período).
5. Botón **Evaluar riesgos y crear alertas**: corre el motor bajo solicitud y crea alertas explicadas (nivel, factores, duración, acción).
6. **Panel agrónomo**: crear versión de regla → guardar y aprobar; confirmar o descartar alertas (queda autor y fecha; descartar marca falsa alarma).
7. WhatsApp: sin credenciales, todos los envíos quedan en `sentinel_mensajes` con estado **simulado**. Con credenciales, se envían de verdad.
8. Asistente: responder por WhatsApp `estado`, `alertas`, `batería`, `riego`, `confirmar <riesgo>`, `descartar <riesgo>`.
9. Aislamiento: crear una segunda empresa y comprobar que no ve los datos de la primera.
10. Historial completo: alertas, mensajes y conversación en sus tablas.

## 6. Activación de WhatsApp (cuando haya credenciales)

1. Crear la app en [developers.facebook.com](https://developers.facebook.com) con producto **WhatsApp**.
2. Obtener *Token de acceso permanente* y *ID del número de teléfono* → configurar `WHATSAPP_TOKEN` y `WHATSAPP_PHONE_NUMBER_ID` como secretos.
3. Definir `WHATSAPP_VERIFY_TOKEN` (cadena libre, p. ej. generada con `openssl rand -hex 16`) y registrar el webhook en Meta con la URL `https://<proyecto>.supabase.co/functions/v1/sentinel-whatsapp` y el mismo token de verificación.
4. Configurar `WHATSAPP_APP_SECRET` para validar firmas.
5. **Aprobar plantillas** en Meta para: alerta, reporte diario, reporte semanal y bienvenida del asistente. Sin plantilla aprobada Meta no deja enviar mensajes iniciados por la empresa.
6. Registrar destinatarios en el panel agronómico **con consentimiento**.
7. Probar: `curl -X POST ".../sentinel-whatsapp?accion=reporte" -H "x-cron-secret: $CRON_SECRET" -H "content-type: application/json" -d '{"empresa_id":"...","tipo":"reporte_diario","periodo":"2026-12-08","resumen":{...}}'`.
8. Verificar que el estado de `sentinel_mensajes` cambia de `simulado` a `enviado`.

## 7. Troubleshooting

| Síntoma | Causa probable | Solución |
|---|---|---|
| «El esquema de Sentinel AI aún no está aplicado» | Faltan migraciones | Ejecutar V1 y V2 en el SQL Editor (§1) |
| `401 No autorizado` en el ingest | Token/`x-device-id` incorrectos | Regenerar la estación o corregir credenciales del dispositivo |
| `422 Medición inválida` | Valor fuera de rango | Revisar tabla §2 de `docs/sentinel-api-esp32.md` |
| Webhook de Meta no verifica | Token distinto | Igualar `WHATSAPP_VERIFY_TOKEN` en Meta y en el secreto |
| Los mensajes quedan en `simulado` | Faltan `WHATSAPP_TOKEN`/`PHONE_NUMBER_ID` | Completar secretos y plantillas (§6) |
| Cron sin efecto | `CRON_SECRET` incorrecto o función no desplegada | `select * from cron.job;` y probar el `curl` manual |
| No se ven los datos nuevos en el navegador | Service worker con caché | Desregistrar SW y borrar `workbox-precache*` |

## 8. Límites declarados

- Los umbrales son **provisionales** y deben ser aprobados por el agrónomo (ing. Benjamín Rey) antes de operar.
- Sin hardware real, el ciclo se valida con el simulador; la calibración de sensores queda pendiente.
- La precisión del sistema **no se publica** hasta tener 10 o más alertas validadas.
- La IA (interpretación en la pestaña «Alertas IA») es opcional, depende de un proveedor externo y su salida debe revisarse.
- Este despliegue no ejecuta migraciones automáticamente: siempre se aplican desde el SQL Editor tras revisión.
