# Guía de despliegue de Agrilux

## Control documental

| Campo | Valor |
|---|---|
| Nombre del documento | Guía de despliegue de Agrilux |
| Código | AGX-OPS-001 |
| Versión | 1.0 |
| Estado | Borrador inicial |
| Fecha de elaboración | 2026-12-17 |
| Responsable | Por definir |
| Última actualización | 2026-12-17 |
| Documentos relacionados | [Plan de mejora técnica](../PLAN_MEJORA_TECNICA_AGRILUX.md) (sección 12) · [Arquitectura](../architecture/SYSTEM_ARCHITECTURE.md) · [Política de seguridad](../security/SECURITY_POLICY.md) · [Estrategia de pruebas](../development/TESTING_STRATEGY.md) · [Definition of Done](../development/DEFINITION_OF_DONE.md) |

**Convención de actualización.** Esta guía debe cambiar en el mismo commit que cualquier cambio de proceso de despliegue, de variables o de infraestructura. Los pasos marcados "Pendiente de verificación" se confirman con quien opera el despliegue y se actualizan.

**Alcance.** Documenta lo que el repositorio permite comprobar y lo que se propone. **No se verificaron los paneles de Vercel ni de Supabase, ni se ejecutó ningún despliegue** para este documento. Los comandos se citan de los scripts y de la documentación existentes. Este documento no modifica ninguna configuración.

---

## 1. Estado de la infraestructura

### 1.1 Qué existe (verificado en el repositorio)

| Componente | Evidencia | Detalle |
|---|---|---|
| Frontend web y PWA | `vite.config.js`, `vercel.json`, `package.json` | Compilado con `npm run build` hacia `dist/` |
| Vercel | `vercel.json`, directorio `.vercel/` (proyecto vinculado) | Sirve el frontend y las funciones de `api/` |
| Funciones de Vercel | 12 archivos en `api/` | Límite de 12 funciones del plan Hobby citado en `cleanup-api.bat` y en la documentación de Sentinel. **No verificado en Vercel.** |
| Supabase | `src/lib/supabase.js`, `supabase/` | Postgres, Auth, Edge Functions |
| Edge Functions | `supabase/functions/` (10 directorios) | Deno, con `deno.json` y `deno.lock` |
| Tareas programadas | `scripts/cron-*.sql`, `scripts/agrotrack-visitas-dia-cron-20261202.sql` | `pg_cron` más `net.http_post` con cabecera `x-cron-secret` |
| Android | `capacitor.config.json`, `android/`, `build-apk.bat`, `build-release.bat` | APK de sideload y paquete AAB |
| Agentes locales | `agentes/hunter`, `agentes/zonar` | Corren en una computadora, con tareas programadas de Windows (`.bat`, `.ps1`) |

### 1.2 Qué no existe o no está verificado

| Aspecto | Estado |
|---|---|
| CI/CD | **No existe** (no hay `.github/workflows`) |
| Entornos separados (desarrollo, pruebas, producción) | **No hay evidencia en el repositorio.** Pendiente de verificación |
| ¿El despliegue en Vercel es automático al hacer push? | **Pendiente de verificación** (el proyecto está vinculado a la rama remota `origin`, pero no hay confirmación del disparador) |
| Monitoreo, logs centralizados y alertas | No configurados en el repositorio |
| Política de respaldos de Supabase | Pendiente de verificación |
| Procedimiento de reversión (rollback) | No documentado |

---

## 2. Entornos

| Entorno | Estado | Notas |
|---|---|---|
| Desarrollo local | **Existe** | `npm run dev` (Vite). Variables en `.env`, `.env.local` (ignorados por Git). Apunta al proyecto de Supabase que indiquen esas variables. |
| Pruebas / vista previa | **No documentado** | Vercel puede generar despliegues de vista previa por rama; **no se verificó** que estén activos. |
| Producción | **Existe** | Un proyecto de Vercel y un proyecto de Supabase. Dominio de producción por defecto referenciado en `src/main.jsx` para la app nativa. |

**Riesgo.** Si no hay un proyecto de Supabase separado para pruebas, las pruebas de cambios de esquema o de RLS se harían sobre datos reales. **Propuesta** (no existe): crear un proyecto de Supabase para pruebas y vistas previas de Vercel que apunten a él.

---

## 3. Variables de entorno

Los **nombres** vienen de `.env.example`. **Nunca** se documentan ni se guardan valores en el repositorio. Hay otras dos plantillas versionadas (`env.example`, `env (3).example`) que duplican esta información; conviene consolidarlas (ver [seguridad](../security/SECURITY_POLICY.md), H6).

### 3.1 Frontend (públicas; terminan en el bundle)

| Variable | Uso |
|---|---|
| `VITE_SUPABASE_URL` | URL del proyecto de Supabase |
| `VITE_SUPABASE_ANON_KEY` | Clave anónima de Supabase (pública por diseño; la protección real es RLS) |
| `VITE_API_BASE_URL` | Base de las llamadas `/api` en la app nativa |
| `VITE_GOOGLE_CLIENT_ID` | Inicio de sesión con Google |
| `VITE_MAPBOX_TOKEN` | Token público de mapas |

### 3.2 Servidor (secretas; solo en el panel de Vercel o en los secretos de Supabase)

| Grupo | Variables |
|---|---|
| Supabase | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY` |
| Administración | `ADMIN_KEY`, `CRON_SECRET` |
| IA | `OPENROUTER_API_KEY`, `DEEPSEEK_API_KEY`, `OPENAI_API_KEY`, `GITHUB_TOKEN` |
| Clima, suelo y mapas | `OPENWEATHER_API_KEY`, `NASA_EARTHDATA_KEY`, `GOOGLE_PLACES_API_KEY` |
| WhatsApp (Twilio) | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM` |
| WhatsApp (Meta, Sentinel) | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN` |
| Agentes e integraciones | `HUNTER_USER`, `HUNTER_PASSWORD`, `EMPRESA_ID` |
| Simulador de Sentinel | `SENTINEL_INGEST_URL`, `SENTINEL_DEVICE_ID`, `SENTINEL_DEVICE_TOKEN` |

**Reglas.**
1. Cada variable nueva se agrega a `.env.example` (sin valor) y a esta guía en el mismo cambio.
2. Una variable `VITE_*` nunca contiene un secreto.
3. Los secretos de producción y de pruebas son **distintos**.
4. Quién gestiona los secretos y cómo se rotan: **por definir**.

---

## 4. Proceso de build

```bash
npm ci               # instalación limpia desde package-lock.json
npm test             # node --test "tests/*.test.mjs"
npm run build        # vite build -> dist/
```

- La salida es `dist/` (ignorado por Git). Incluye el service worker (`sw.js`) y el manifiesto de la PWA.
- El build debe terminar sin errores. Antes de desplegar se ejecuta la verificación de la [Definition of Done](../development/DEFINITION_OF_DONE.md).
- Si el cambio altera la estructura de módulos, se compara la **suma de todos los chunks** con el build anterior.

---

## 5. Despliegue web (Vercel)

### 5.1 Configuración observada en `vercel.json`

- Reescrituras: `/api/supabase-proxy/*` hacia el proyecto de Supabase; alias de varias rutas `/api/...` hacia los archivos de `api/`; cualquier ruta que no sea `/api/` hacia `/index.html` (aplicación de una sola página).
- Cabeceras: `Cache-Control: no-cache, no-store, must-revalidate` para `/`, `/index.html`, `/sw.js` y `/registerSW.js`; el APK se sirve como descarga con su tipo MIME.

### 5.2 Procedimiento

**Pendiente de verificación:** si el despliegue ocurre al hacer push a una rama, o de forma manual con la CLI de Vercel. Lo que sí está en el repositorio:

- Un script `npm run deploy` que hace `npm run build && git add -A && git commit && git push`. **No se recomienda usarlo:** `git add -A` puede incluir archivos no deseados y el commit sale sin revisión. Su reemplazo está en la sección 12.
- `cleanup-api.bat` y `fix-deploy.ps1` eliminan endpoints redundantes para respetar el límite de 12 funciones. Contienen rutas locales de una máquina concreta.

**Procedimiento propuesto** (hasta confirmar el real):

1. Ejecutar la verificación de la sección 4 en la rama de trabajo.
2. Revisar el `git diff` y los archivos afectados.
3. Integrar a la rama principal con revisión.
4. Confirmar que el despliegue se generó y está en estado correcto en el panel de Vercel.
5. Ejecutar las verificaciones de la sección 9.

### 5.3 Funciones de `api/`

- Agregar un archivo nuevo a `api/` **puede superar el límite de funciones del plan**. Confirmar el límite vigente antes de crear uno.
- La lógica nueva de WhatsApp/Sentinel va en Edge Functions de Supabase (decisión documentada en el diseño de Sentinel).

---

## 6. Supabase

### 6.1 Edge Functions

Comandos documentados en el manual de Sentinel:

```bash
supabase functions deploy sentinel-ingest --no-verify-jwt
supabase functions deploy sentinel-whatsapp
```

- `sentinel-ingest` se despliega sin verificación de JWT porque autentica por token de dispositivo (ver [seguridad](../security/SECURITY_POLICY.md), sección 13).
- Los secretos de las funciones se configuran en Supabase, no en el repositorio.
- Estado de despliegue de cada función en producción: **pendiente de verificación** (la documentación de Sentinel del 2026-12-08 indicaba que el despliegue de las dos funciones estaba pendiente).
- Las funciones de Deno usan `supabase/functions/deno.json`. El código compartido con Node debe cargar en las dos plataformas (ver `docs/changes/Incidente-Deno-envivo-2026-12-15.md`).

### 6.2 Tareas programadas

- Se definen en `scripts/cron-*.sql` (`envivo` cada minuto, Hunter cada 2 minutos y recuperación diaria, Sentinel).
- Son scripts para ejecutar en el SQL Editor, con un valor real de `CRON_SECRET` que **no se escribe en el repositorio**.
- Si una función no existe, el cron falla sin dañar nada (según el comentario del script).
- Revisar en Supabase que los trabajos estén activos: **pendiente de verificación**.

### 6.3 Migraciones de base de datos

| Situación actual | Propuesta |
|---|---|
| Esquema repartido en 76 scripts de `scripts/` y 3 migraciones en `supabase/migrations/`, ejecutados a mano en el SQL Editor | Migraciones versionadas (`AAAAMMDDNNNN_descripcion.sql`) de forma gradual, sin reescribir el pasado |

**Procedimiento propuesto para cualquier cambio de esquema** (sujeto a análisis y autorización, nunca automático):

1. Redactar la migración. Hacerla **idempotente** cuando sea posible.
2. Documentar cómo revertirla, o declarar que no es reversible.
3. Revisar el impacto sobre RLS y el aislamiento entre empresas.
4. Probar primero en un entorno que no sea producción (cuando exista).
5. Respaldar antes de aplicar si hay riesgo de pérdida de datos.
6. Aplicar con autorización expresa y registrar quién, cuándo y qué.
7. Ejecutar verificaciones posteriores (`scripts/verificar-supabase.sql` sirve de referencia; su alcance no se revisó para este documento).

Restricciones del modelo de datos: ver [Política de seguridad](../security/SECURITY_POLICY.md), sección 1.

---

## 7. PWA

- `vite-plugin-pwa` con `registerType: 'autoUpdate'`. El service worker (`sw.js`) y `registerSW.js` se sirven sin caché (ver `vercel.json`).
- La caché de Workbox incluye los archivos estáticos, las fuentes (`CacheFirst`) y las rutas `/api/*` con `NetworkFirst` (10 s de espera, hasta 24 h).
- **Consideraciones al desplegar:**
  - Una versión nueva se instala en segundo plano. Quien tiene la app abierta puede seguir con la versión anterior hasta recargar.
  - Un cambio incompatible entre el frontend y las funciones de `api/` puede afectar a quienes tengan la versión anterior en caché. Los cambios de API deben ser compatibles hacia atrás durante la transición.
  - Verificar la actualización del service worker tras cada despliegue (sección 9).

---

## 8. Android (Capacitor)

### 8.1 Configuración observada

- `capacitor.config.json`: `appId: com.agrilux.app2`, `webDir: dist`, esquema `https`, permisos de cámara, voz (`es-PE`) y geolocalización.
- En modo nativo, `src/main.jsx` redirige las llamadas `/api/*` al dominio de producción (o a `VITE_API_BASE_URL`), porque el contenido se sirve localmente.

### 8.2 Procedimientos existentes (scripts de Windows)

| Script | Qué hace |
|---|---|
| `build-apk.bat` | `npm run build`, `npx cap sync android`, `gradlew.bat assembleRelease` (APK para instalación directa) |
| `build-release.bat` | `npm run build`, `npx cap sync android`, `gradlew.bat bundleRelease` (AAB para Play Store) |
| `npm run sync:win` | Compila y copia `dist/` a una ruta de otra carpeta de Windows (ruta local de una máquina concreta) |

**Observaciones.**
- La firma de la aplicación depende de un keystore. Los archivos `*.keystore`, `*.jks` y `keystore.properties` están ignorados por Git. Dónde se guardan y quién los custodia: **por definir**.
- El directorio `android/app/src/main/assets/public` es salida de build y está ignorado.
- Hay dos APK versionados en el repositorio (`Agrilux-2026-11-30-1b9e961.apk`, `public/agrilux.apk`). Cómo se actualiza `public/agrilux.apk` en cada versión: **pendiente de verificación**.
- Antes de distribuir una versión Android hay que probar en dispositivo real: permisos, cámara, voz, GPS y llamadas a la API.

---

## 9. Verificaciones posteriores al despliegue

Lista mínima propuesta (manual hoy):

- [ ] La página principal carga sin errores en la consola.
- [ ] El inicio de sesión funciona y se listan las empresas del usuario.
- [ ] Una pantalla de datos de empresa carga datos (por ejemplo, flota o gestión).
- [ ] Una función de `api/` responde (por ejemplo, clima).
- [ ] Si se cambió una Edge Function: su respuesta y, si aplica, su tarea programada.
- [ ] Si se tocó AgroTrack: el mapa y la capa de visitas se dibujan como antes (comprobación visual).
- [ ] Si se tocó la PWA: instalar o actualizar y confirmar la versión nueva.
- [ ] Si se cambió RLS o consultas: un usuario de otra empresa **no** ve datos ajenos (cuando exista un entorno para probarlo).
- [ ] Sin errores nuevos en los registros de Vercel y Supabase.

---

## 10. Monitoreo y registros

| Aspecto | Estado |
|---|---|
| Registros de Vercel y Supabase | Disponibles en sus paneles. Retención y acceso: pendiente de verificación |
| Registro de errores del frontend | No configurado |
| Alertas por fallo de tareas programadas, ingesta o despliegue | No configuradas |
| Métricas de uso y costos (IA, WhatsApp, funciones) | No registradas en el repositorio |

**Propuesta** (sin herramienta elegida): registro de errores del frontend y de funciones, alertas sobre tareas programadas fallidas y sobre la ingesta, y seguimiento mensual de costos por servicio. La herramienta se decide con un ADR.

---

## 11. Reversión (rollback) y recuperación

| Elemento | Procedimiento |
|---|---|
| Frontend y `api/` en Vercel | **Pendiente de verificación:** Vercel conserva despliegues anteriores que pueden promoverse de nuevo desde su panel. Confirmar disponibilidad y procedimiento. Alternativa por código: `git revert` del commit y nuevo despliegue |
| Edge Functions | Volver a desplegar la versión anterior desde Git |
| Base de datos | No hay reversión automática. Depende del plan de respaldo y de la migración inversa documentada (sección 6.3) |
| Android | Publicar la versión anterior. Los dispositivos que ya actualizaron requieren una versión nueva con un número mayor |
| PWA | Un despliegue anterior reemplaza el service worker; los clientes actualizan en la siguiente carga |

**Respaldos y recuperación.** Pendiente de verificación (ver [seguridad](../security/SECURITY_POLICY.md), sección 11). Hasta confirmarlo, ninguna migración con pérdida potencial de datos se aplica sin un respaldo propio y autorización.

---

## 12. Evolución hacia una infraestructura de nube más organizada

Hoja de ruta **propuesta**. No describe lo que existe. Se ejecuta por etapas, sin fechas, con puerta de avance. Corresponde a las etapas 2, 5, 6 y 8 del [plan de mejora](../PLAN_MEJORA_TECNICA_AGRILUX.md).

| Etapa | Objetivo | Entregable | Condición para avanzar |
|---|---|---|---|
| 1 | Confirmar el estado real | Inventario de Vercel (plan, límites, disparador del despliegue) y Supabase (plan, respaldos, RLS, funciones y cron activos) | Inventario revisado por el equipo |
| 2 | CI mínimo | GitHub Actions con `npm ci`, `npm test`, `npm run build`, `git diff --check` | CI estable en varios cambios consecutivos |
| 3 | Despliegue controlado | Despliegue a producción solo desde la rama principal tras CI verde; reemplazo de `npm run deploy` | Un despliegue completo con el nuevo flujo |
| 4 | Entornos separados | Proyecto de Supabase de pruebas y vistas previas de Vercel que lo usen; matriz de variables por entorno | Un cambio probado en pruebas antes de producción |
| 5 | Migraciones versionadas | Cambios de esquema en `supabase/migrations` con revisión | Una migración real aplicada por el nuevo flujo |
| 6 | Observabilidad | Registro de errores, alertas de cron e ingesta, seguimiento de costos | Alertas probadas |
| 7 | Respaldos y recuperación | Política documentada y restauración probada | Restauración exitosa documentada |
| 8 | Escalabilidad | Medir antes de optimizar: volumen de `agrotrack_posiciones`, tiempos de RPC, límites de plataforma | Informe de capacidad |

**Sobre cambiar de proveedor.** No se propone. Vercel y Supabase cubren las necesidades actuales. Una migración solo se justificaría con una necesidad medida (técnica, operativa o económica), por ejemplo un límite del plan que impida crecer.

---

## 13. Referencias orientativas

ISO/IEC 27001 (seguridad de la información), ISO 9001 (gestión de calidad) e ISO/IEC 25010 (fiabilidad y portabilidad del producto) se usan como orientación para organizar el despliegue, los respaldos y el registro de cambios. **Agrilux no está certificado ni evaluado formalmente bajo estas normas.**

## 14. Historial del documento

| Versión | Fecha | Cambios |
|---|---|---|
| 1.0 | 2026-12-17 | Primera versión. Separa lo verificado en el repositorio de lo pendiente de verificación y de lo propuesto |
