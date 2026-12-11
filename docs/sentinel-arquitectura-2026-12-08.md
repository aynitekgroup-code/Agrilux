# Agrilux Sentinel AI — Plan técnico (08/12/2026)

Producto: **Agrilux Sentinel AI** · Eslogan: *Anticipamos los riesgos antes de que se conviertan en pérdidas.*
Mercado inicial: empresas productoras de palta Hass en Perú. Colaboración: ing. Benjamín Rey.

## 1. Estado del repositorio (análisis)

| Capa | Qué existe hoy | Dónde |
|---|---|---|
| Frontend | React 18 + Vite + Tailwind, rutas en `src/App.jsx`, módulos en `src/modules` | `src/` |
| Backend | Vercel serverless `api/` (**12 funciones: tope del plan Hobby alcanzado**) | `api/` |
| Backend | Supabase Edge Functions (Deno): `sentinel-ingest`, Hunter, clima | `supabase/functions/` |
| Base de datos | Supabase Postgres + RLS multi-empresa (`onboarding_es_miembro`, `empresa_miembros.rol`) | `supabase/migrations/`, `scripts/` |
| Sentinel V1 | Tablas `sentinel_dispositivos/mediciones/alertas/observaciones`, ingest con token por dispositivo, motor de 4 umbrales, página con 4 pestañas, 5 pruebas | `202612050001_sentinel.sql`, `sentinel-ingest`, `src/lib/sentinel.js`, `src/modules/sentinel/SentinelPage.jsx` |
| IA | `/api/voice-assistant` con `modo: 'sentinel'` (OpenRouter → DeepSeek → GitHub) | `api/voice-assistant.js` |
| WhatsApp | Solo `api/notas-whatsapp.js` (Twilio, notas sueltas). **No hay Cloud API de Meta ni alertas** | `api/notas-whatsapp.js` |

### Dependencias y restricciones detectadas

1. **Tope de 12 funciones serverless en Vercel.** Todo lo nuevo de WhatsApp (webhook, envío, asistente, reportes) va en **una Edge Function de Supabase** (`sentinel-whatsapp`), no en `api/`.
2. **La migración Sentinel V1 no está aplicada** y el CLI de Supabase no tiene token. Se entrega SQL listo para el SQL Editor; **no se ejecuta automáticamente**.
3. **No hay credenciales de Meta WhatsApp.** Se implementa **modo simulación** con procedimiento de activación documentado; ningún token va al repositorio ni al navegador.
4. **RLS multi-empresa ya funciona** (`sentinel_acceso` excluye Pomalca). Se reutiliza sin tocar el resto de la plataforma.
5. **Roles existentes**: `administrador`, `ingeniero`, `supervisor`, `operario` en `empresa_miembros.rol`. Aprobación de reglas = `administrador` o `ingeniero`.
6. `pg_cron` ya se usa en el proyecto (`scripts/cron-*.sql`); se reutiliza para reportes y evaluación periódica.

## 2. Decisiones de arquitectura

- **Motor de riesgos compartido**: `supabase/functions/sentinel-whatsapp/riesgos.js` es la fuente única (8 riesgos, 4 niveles). Lo importa la Edge Function (cron) **y** el navegador (Vite), y lo prueban los tests. Evita duplicar la lógica agronómica en SQL y JS.
- **La evaluación sale del trigger SQL** (`sentinel_alertar_medicion` se retira en la migración V2) para que exista **un solo motor** con explicación, duración y nivel; se invoca desde el cron y bajo demanda desde la página.
- **WhatsApp en una sola Edge Function** con rutas: verificación del webhook, mensajes entrantes (asistente), envío de alertas y reportes. Deduplicación por `clave_duplicado` e historial en `sentinel_mensajes`.
- **Nada se ejecuta solo en el navegador**: el motor se evalúa al pedirlo; el cron solo corre si se configura (SQL aparte).
- **Nomenclatura**: `placa/área` no aplica aquí; se usa `fundo/sector` reales, nunca códigos internos. Un dato ausente es «—», no cero.
- **Sin promesas de precisión**: las reglas son umbrales provisionales por aprobar por el ing. Benjamín Rey; no diagnostican ni presentan probabilidades.

## 3. Fases

| Fase | Contenido | Estado |
|---|---|---|
| 1 | Análisis y este plan | ✅ |
| 2 | Migración V2 (columnas GPS/fundo/cultivo/intervalo, sensores foliares, tablas de reglas/destinatarios/mensajes/conversación), extensión de `sentinel-ingest`, **simulador IoT** | ✅ |
| 3 | Dashboard: vista general de fundos, mapa, semáforo de riesgos, conectividad, batería, filtros, exportación | ✅ |
| 4 | Motor de riesgos (8 riesgos × 4 niveles, duración, tendencias, explicación) + **panel agronómico** (reglas versionadas y aprobadas, validación/descarte, falsas alarmas, precisión) | ✅ |
| 5 | WhatsApp Cloud API: alertas, reportes diario/semanal, destinatarios con consentimiento, deduplicación, reintentos, historial, modo simulación | ✅ |
| 6 | Asistente conversacional por WhatsApp (consulta la base, distingue medido/estimado/recomendado, confirma/descarta alertas) | ✅ |
| 7 | Pruebas, `.env.example`, manual de instalación y despliegue, documentación | ✅ |

**Estado del despliegue (08/12/2026)**

- ✅ Migraciones **V1** (`202612050001_sentinel.sql`) y **V2** (`202612080002_sentinel_v2.sql`) **aplicadas** en `rtznwwggggjcjfjzqsax` desde el SQL Editor y verificadas: 8 tablas `sentinel_*` con RLS activo, 3+3+1+2 políticas nuevas, bucket `sentinel-fotos` con sus 2 políticas, funciones `sentinel_acceso`, `sentinel_registrar`, `sentinel_puede_configurar` y `sentinel_empresa_de_telefono`, trigger V1 retirado (la evaluación ahora la hace el motor compartido).
- ⏳ Pendiente: desplegar las Edge Functions `sentinel-ingest` y `sentinel-whatsapp`, sus secretos, el cron opcional y las plantillas de Meta. Ver `docs/sentinel-manual-instalacion.md`.

### Archivos por fase

- Fase 2: `supabase/migrations/202612080002_sentinel_v2.sql`, `supabase/functions/sentinel-ingest/index.ts`, `scripts/sentinel-simulador.mjs`.
- Fase 3: `src/modules/sentinel/SentinelDashboard.jsx`, `src/lib/sentinelV2.js`.
- Fase 4: `supabase/functions/sentinel-whatsapp/riesgos.js`, `src/modules/sentinel/PanelAgronomico.jsx`.
- Fase 5: `supabase/functions/sentinel-whatsapp/mensajes.js` e `index.ts`.
- Fase 6: `supabase/functions/sentinel-whatsapp/asistente.js`.
- Fase 7: `.env.example`, `docs/sentinel-api-esp32.md`, `docs/sentinel-manual-instalacion.md`, `scripts/cron-sentinel.sql`, `tests/sentinel*.test.mjs` (383 pruebas en total).

## 4. Pruebas de aceptación (MVP)

1. Registrar empresa y fundo → ya existe (`empresas`, membresías).
2. Registrar dispositivo Sentinel → pestaña Dispositivos (`sentinel_registrar`).
3. Recibir datos simulados → `scripts/sentinel-simulador.mjs` + ingest con `origen: 'simulador'`.
4. Ver datos en el dashboard → pestañas Vista general / Monitoreo / Historial.
5. Detectar riesgo con regla configurada → motor `riesgos.js` + `sentinel_reglas`.
6. Generar alerta con explicación → `sentinel_alertas` con nivel, factores y acción.
7. Enviar notificación WhatsApp o simularla → Edge Function `sentinel-whatsapp` (modo simulación sin credenciales).
8. Validar o descartar la alerta desde la UI → `validacion` en `sentinel_alertas`.
9. Historial completo → `sentinel_alertas`, `sentinel_mensajes`, `sentinel_conversacion`.
10. Aislamiento entre empresas → RLS `sentinel_acceso` (sin Pomalca).

## 5. Límites declarados (no prometer más)

- Sin credenciales de Meta el envío es **simulación**; la activación real requiere configurar secretos y aprobar plantillas en Meta.
- Las migraciones, Edge Functions, RLS y cron **no se han desplegado** desde esta implementación (CLI sin token); se aplican por panel/SQL Editor siguiendo el manual.
- Sin hardware real: el simulador cubre el ciclo completo; la calibración de sensores foliares y de suelo queda pendiente.
- La precisión del sistema se mide después de operar con datos reales; hoy **no se publica ningún porcentaje**.
- IA (interpretaciones) opcional y sujeta a disponibilidad del proveedor; su salida debe revisarse.

## 6. Archivos clave

- `supabase/migrations/202612080002_sentinel_v2.sql` — esquema V2 (no ejecutar sin aplicar V1 antes).
- `supabase/functions/sentinel-whatsapp/` — `riesgos.js`, `mensajes.js`, `asistente.js`, `index.ts`.
- `scripts/sentinel-simulador.mjs` — simulador IoT (marcado `origen: simulador`).
- `scripts/cron-sentinel.sql` — cron de evaluación + reportes (opcional).
- `src/modules/sentinel/` — página y componentes del dashboard/panel.
- `tests/sentinelRiesgos.test.mjs`, `tests/sentinelWhatsapp.test.mjs` — pruebas del motor, mensajes y asistente.
