# Arquitectura del sistema Agrilux

## Control documental

| Campo | Valor |
|---|---|
| Nombre del documento | Arquitectura del sistema Agrilux |
| Código | AGX-ARQ-001 |
| Versión | 1.0 |
| Estado | Borrador inicial |
| Fecha de elaboración | 2026-12-17 |
| Responsable | Por definir |
| Última actualización | 2026-12-17 |
| Documentos relacionados | [Plan de mejora técnica](../PLAN_MEJORA_TECNICA_AGRILUX.md) · [Sistema de ADR](ADR/README.md) · [Estándares de codificación](../development/CODING_STANDARDS.md) · [Estrategia de pruebas](../development/TESTING_STRATEGY.md) · [Política de seguridad](../security/SECURITY_POLICY.md) · [Guía de despliegue](../operations/DEPLOYMENT_GUIDE.md) |
| Documento anterior | `docs/ARCHITECTURE.md` (descripción por módulos). **Ya no está en el árbol de trabajo** (se movió o eliminó durante la reorganización de `docs/`); sigue en `git` en el commit `04a70b5`. Ver sección 14 |

**Convención de actualización.** Los cambios menores (correcciones, datos) incrementan el segundo dígito (1.1). Los cambios de estructura o de decisiones incrementan el primero (2.0) y deben tener un [ADR](ADR/README.md) cuando sean decisiones de arquitectura. Cada cambio se anota en la sección 15. La fecha de "Última actualización" se cambia en el mismo commit.

**Este documento describe lo que existe en el repositorio.** Las referencias normativas (ISO/IEC/IEEE 42010 como guía para describir arquitectura) se usan como orientación. No implican conformidad formal.

---

## 1. Cómo leer los estados

| Estado | Significado en este documento |
|---|---|
| **Implementado y verificado** | Existe en el repositorio y lo comprobé leyendo código, configuración o pruebas. **No significa verificado en producción.** |
| **Implementado parcialmente** | Existe una parte; falta cobertura, migración o completitud. |
| **Prototipo o mock** | Funciona con datos simulados o de demostración. |
| **En desarrollo** | Hay trabajo activo (por ejemplo, fases de refactor en curso). |
| **Propuesto** | Solo está en planes. No existe en el código. |
| **Pendiente de verificación** | No pude comprobarlo con el repositorio. |

---

## 2. Visión general

Agrilux es una plataforma AgriTech para gestión agrícola de fundos y agroexportadoras en Perú. Se entrega como aplicación web, PWA y aplicación Android (Capacitor).

### 2.1 Capacidades por módulo

| Capacidad | Dónde está | Estado |
|---|---|---|
| Diagnóstico por IA (plagas, imágenes) | `src/modules/diagnostico`, `api/analizar-imagen.js` | Implementado y verificado (existencia). La calidad del diagnóstico no se evaluó. |
| Mi parcela, ciclo de cultivo | `src/modules/parcela`, `src/modules/ciclo`, `api/ciclo-recomendaciones.js`, `api/soil-nasa.js`, `api/weather.js`, `api/senamhi.js` | Implementado y verificado (existencia) |
| Mercado y comunidad | `src/modules/mercado`, `api/mercadolibre.js`, `api/tiendas.js`, `api/buscar-insumos.js` | Implementado y verificado (existencia) |
| Gestión empresarial | `src/modules/gestion`, `src/lib/empresaApi.js`, rutas `/gestion/*`, `/empresa/*` | Implementado y verificado (existencia) |
| AgroTrack (flota, vehículos, geocercas, visitas, reportes) | `src/components/gestion/fleet`, `src/lib/agrotrack*`, `src/features/agrotrack-*`, tablas `agrotrack_*` | Implementado; refactor en curso |
| Hunter (GPS en vivo, recorridos, reportes) | `supabase/functions/hunter-*`, `src/lib/hunter*`, `agentes/hunter` | Implementado parcialmente (la integración depende de un portal de terceros; el propio agente lo declara no oficial) |
| Zonar (reportes oficiales) | `agentes/zonar`, `src/lib/zonar*`, `supabase/functions/envivo*` | Implementado parcialmente (agente local, ver 9.1) |
| Sentinel AI (IoT + riesgos + WhatsApp) | `src/modules/sentinel`, `supabase/functions/sentinel-*`, `supabase/migrations/*sentinel*` | **Prototipo/MVP con datos simulados.** Ver sección 10 |
| Asistente de voz | `api/voice-assistant.js`, `src/components/VoiceAssistant.jsx` | Implementado y verificado (existencia) |
| Administración | `src/pages/admin/Admin.jsx`, ruta `/admin` | Implementado y verificado (existencia) |

---

## 3. Stack tecnológico verificado

Fuente: `package.json`, `vite.config.js`, `vercel.json`, `capacitor.config.json`, `supabase/functions/deno.json`.

| Capa | Tecnología | Nota |
|---|---|---|
| Interfaz | React 18, React Router 6, Tailwind CSS 3, lucide-react, recharts | |
| Mapas | Leaflet, react-leaflet | |
| Datos geoespaciales y archivos | shpjs, jszip, xlsx | |
| Build | Vite 6, `@vitejs/plugin-react` | JavaScript/JSX. No hay `tsconfig`. |
| PWA | `vite-plugin-pwa` con Workbox (`registerType: 'autoUpdate'`) | |
| Móvil | Capacitor 8 (`android`, `camera`, `geolocation`, `speech-recognition`) | `appId: com.agrilux.app2`, `webDir: dist` |
| Almacenamiento local | IndexedDB (`src/lib/offlineStorage.js`, base `agrilux-offline`) | |
| Base de datos y auth | Supabase (`@supabase/supabase-js` 2.x): Postgres, Auth, Edge Functions | |
| Backend de aplicación | Funciones serverless de Vercel (`api/*.js`) | 12 archivos |
| Edge Functions | Deno, en `supabase/functions` (10 directorios) | |
| Agentes locales | Node, en `agentes/hunter` y `agentes/zonar` | Corren en una computadora, no en la nube |
| Pruebas | `node --test` (`tests/*.test.mjs`, 61 archivos) | No hay Vitest |
| Calidad estática | **No hay ESLint, Prettier ni CI** | Ver [estándares](../development/CODING_STANDARDS.md) |

**Dependencias declaradas con uso no comprobado.**
- `firebase`: en `src/`, `api/` y `supabase/functions` no hay importaciones. Solo aparece en dos scripts de migración (`scripts/export-firebase-to-sql.js`, `scripts/migrate-firebase-to-supabase.js`). Parece un resto de una etapa anterior. **Pendiente de verificación** por el equipo.
- `typescript`: está en `devDependencies` sin `tsconfig`. **Pendiente de verificación.**

---

## 4. Arquitectura general

```mermaid
flowchart LR
  subgraph Cliente
    W[Web / PWA<br/>React + Vite]
    A[Android<br/>Capacitor WebView]
    IDB[(IndexedDB<br/>agrilux-offline)]
    SW[Service Worker<br/>Workbox]
  end

  subgraph Vercel
    API[Funciones api/*.js<br/>12 funciones]
    PX[Rewrite<br/>/api/supabase-proxy]
  end

  subgraph Supabase
    AUTH[Auth]
    DB[(Postgres + RLS)]
    EF[Edge Functions<br/>Deno]
    CRON[pg_cron<br/>scripts/cron-*.sql]
  end

  subgraph Externos
    IA[Proveedores de IA<br/>OpenRouter/DeepSeek/OpenAI/GitHub]
    CL[Clima y suelo<br/>OpenWeather, SENAMHI, NASA]
    ML[MercadoLibre, Google Places]
    TW[Twilio / WhatsApp]
    HU[Hunter 360]
    ZO[Zonar]
  end

  AG[Agentes locales<br/>agentes/hunter, agentes/zonar]

  W --> SW
  W --> IDB
  A --> IDB
  W -->|supabase-js| PX --> DB
  W --> AUTH
  A -->|/api/* al dominio de producción| API
  W --> API
  API --> IA
  API --> CL
  API --> ML
  API --> TW
  API --> DB
  EF --> DB
  CRON --> EF
  CRON --> DB
  EF --> HU
  AG --> ZO
  AG --> HU
  AG --> DB
```

**Lectura del diagrama (hechos verificados en código):**
- `src/lib/supabase.js` reescribe las URLs de `*.supabase.co` hacia `/api/supabase-proxy`, que `vercel.json` reenvía al proyecto de Supabase. El cliente además limita cada petición a 25 s.
- `src/main.jsx` redirige las llamadas `/api/*` hacia un dominio de producción cuando la app corre en modo nativo (Capacitor), con `VITE_API_BASE_URL` como alternativa configurable.
- Las funciones `hunter-*` y `envivo*` son Edge Functions de Deno. Hay scripts `cron-*.sql` para su programación.
- Los agentes de `agentes/` no son parte del despliegue en la nube. Corren en una computadora designada.

---

## 5. Frontend

### 5.1 Organización real de `src/`

| Ruta | Contenido | Estado |
|---|---|---|
| `src/App.jsx`, `src/main.jsx` | Raíz, rutas, proveedores | Implementado |
| `src/modules/` | Módulos por capacidad: `diagnostico`, `parcela`, `ciclo`, `gestion`, `mercado`, `sentinel` | Implementado (organización heredada) |
| `src/components/` | Componentes compartidos y `gestion/fleet` (AgroTrack) | Implementado |
| `src/pages/` | Páginas públicas, registro, empresa, `admin/` | Implementado |
| `src/lib/` | Infraestructura y servicios heredados (más de 90 archivos): auth, Supabase, AgroTrack, Hunter, Zonar, Sentinel | Implementado. **Es el principal destino de la migración.** |
| `src/features/` | `agrotrack-fleet/lib`, `agrotrack-geofences/lib` | En desarrollo (solo `lib/`) |
| `src/entities/` | `geocerca/lib`, `vehiculo/lib` | En desarrollo (solo `lib/`) |
| `src/shared/` | `lib/tiempoLima.js` | En desarrollo |
| `src/app/` | Subdirectorios `router`, `layouts`, `providers`, **vacíos** | Propuesto (estructura creada, sin archivos) |
| `src/mocks/` | `agrotrackData.js` | Prototipo/mock |

### 5.2 Rutas

Definidas en `src/App.jsx`, con carga diferida (`lazy`) en las pantallas principales.

- **Públicas:** `/privacy`, `/descargar`, `/registro`, `/registro/*`, `/eliminar-cuenta`.
- **Con sesión:** `/diagnostico`, `/parcela`, `/ciclo`, `/gestion`, `/gestion/configuracion`, `/gestion/sensores-agricolas`, `/gestion/vehiculos-flota`, `/gestion/reportes`, `/gestion/finanzas`, `/sentinel`, `/empresa/miembros`, `/empresa/plan`, `/mercado`, `/ofertas`, `/voz`.
- **Administración:** `/admin`.
- Las reglas finales de acceso por ruta están **pendientes de verificación** (ver [Política de seguridad](../security/SECURITY_POLICY.md)).

### 5.3 Estado global

Dos proveedores en `src/lib/`: `AuthContext.jsx` (sesión, usuario, empresa activa) y `AgentContext.jsx` (agentes de IA). No hay biblioteca de caché de datos del servidor (TanStack Query es una propuesta de la Fase 2B, no existe).

---

## 6. Backend

### 6.1 Funciones de Vercel (`api/`)

Doce archivos. El límite de 12 funciones del plan **Hobby** está citado en `cleanup-api.bat` y en la documentación de Sentinel. No lo verifiqué contra el panel de Vercel.

| Archivo | Propósito (según su cabecera) |
|---|---|
| `alertas-preventivas.js` | Alertas preventivas; usa `ADMIN_KEY` |
| `analizar-imagen.js` | Diagnóstico de imágenes por IA |
| `buscar-insumos.js` | Búsqueda de insumos |
| `ciclo-recomendaciones.js` | Recomendaciones del ciclo de cultivo |
| `mercadolibre.js` | Productos y geocodificación (varios alias en `vercel.json`) |
| `notas-whatsapp.js` | Notas por Twilio/WhatsApp |
| `senamhi.js` | Clima SENAMHI |
| `sentinel.js` | Sentinel (usa tokens de usuario) |
| `soil-nasa.js` | Datos de suelo |
| `tiendas.js` | Tiendas |
| `voice-assistant.js` | Asistente de voz y modo Sentinel |
| `weather.js` | Clima |

La política de autenticación por endpoint está **pendiente de verificación** (ver seguridad).

### 6.2 Edge Functions (`supabase/functions`)

| Función | Propósito (según su código) | Estado |
|---|---|---|
| `envivo`, `envivo-rapido` | Posiciones en vivo | Implementado; `envivo` tuvo un incidente de configuración Deno (ver `docs/changes/Incidente-Deno-envivo-2026-12-15.md`) |
| `envivo-test` | Pruebas de `envivo` | Implementado |
| `hunter-envivo`, `hunter-muestreo`, `hunter-recorrido`, `hunter-recupera-dia`, `hunter-sincra-dia` | Estado vivo, muestreo cada ~2 min, recorridos, recuperación y sincronización diaria de Hunter | Implementado; dependencia de un servicio de terceros |
| `sentinel-ingest` | Ingesta de mediciones de dispositivos; marca los datos del simulador | Prototipo/MVP |
| `sentinel-whatsapp` | Alertas, reportes y asistente por WhatsApp (modo simulación sin credenciales de Meta) | Prototipo/MVP |

### 6.3 Base de datos

- Esquema definido en `scripts/` (76 archivos `.sql`) y `supabase/migrations/` (3 migraciones: Sentinel V1, partes de maquinaria, Sentinel V2).
- Tablas más usadas por el frontend (por frecuencia de `.from()`): `usuarios`, `agrotrack_hunter_areas`, `agrotrack_hunter_estado_vivo`, `tiendas_comunidad`, `sentinel_alertas`, `historial_clinico`, `empresa_miembros`, `empresas`, `agrotrack_vehiculos`, `agrotrack_posiciones`, `parcelas`.
- El estado real de la base (tablas, RLS, funciones) **no se pudo verificar** desde el repositorio. Ver [Política de seguridad](../security/SECURITY_POLICY.md).

---

## 7. Autenticación y contexto empresarial

Implementado en `src/lib/AuthContext.jsx` y `src/lib/empresaApi.js`.

- **Identidad:** Supabase Auth (`signInWithPassword`, `onAuthStateChange`). El perfil vive en la tabla `usuarios`. El usuario tiene `rol` (valores vistos en código: `agricultor`, `admin`) y `status` (`aprobado`).
- **Membresía empresarial:** tabla `empresa_miembros`. Los roles de empresa en `empresaApi.js` son `administrador`, `ingeniero`, `supervisor` y `operario`.
- **Empresa activa:** `empresa_activa_id` es un **estado de interfaz** del cliente. Se guarda en `localStorage` bajo `agrilux_empresa_activa:<userId>`. Al cambiarla, el cliente valida la membresía llamando a `cambiarEmpresaActiva`. **No es un mecanismo de autorización.** La autorización debe resolverla la base de datos (RLS) y el backend.
- **Restricciones de modelo** que este documento da como vigentes: no se añade `empresa_id` a `usuarios`; el contexto empresarial va por `empresa_miembros`; no se cambian los tipos de `user_id` ni las relaciones sin análisis y autorización.

---

## 8. PWA, Capacitor e IndexedDB

| Aspecto | Hecho verificado | Estado |
|---|---|---|
| PWA | Manifiesto y service worker generados por `vite-plugin-pwa`; caché de fuentes (`CacheFirst`) y de `/api/*` (`NetworkFirst`, 10 s) | Implementado y verificado (configuración) |
| Offline | `offlineStorage.js` define la base `agrilux-offline` con almacenes en IndexedDB, incluida caché de clima | Implementado parcialmente. **El alcance real del modo sin conexión no está probado.** |
| Android | `capacitor.config.json` con permisos de cámara, voz y geolocalización; scripts `build-apk.bat` (APK de sideload) y `build-release.bat` (AAB para Play Store) | Implementado y verificado (configuración) |
| Redirección de API en nativo | `src/main.jsx` | Implementado y verificado |
| Descarga del APK | `public/agrilux.apk` y cabeceras en `vercel.json` | Implementado |

---

## 9. IoT, GPS y sensores

### 9.1 GPS y flota

- **Hunter:** flujo en la nube (Edge Functions `hunter-*` y tablas `agrotrack_hunter_*`) más un agente local de diagnóstico (`agentes/hunter`). El README del agente declara que el recorrido es una respuesta **no oficial** de un portal, sujeta a cambios, y que el agente "no es todavía una sincronización automática".
- **Zonar:** agente local (`agentes/zonar`) que descarga reportes y los ingresa a Agrilux, programado en una computadora con tareas de Windows. Las credenciales se guardan en esa computadora, no en el repositorio.
- **Posiciones:** tabla `agrotrack_posiciones`, cálculo de visitas a geocercas con funciones SQL y `pg_cron`.

### 9.2 Sensores agrícolas (Sentinel)

- No hay hardware real conectado según la propia documentación de Sentinel. Los datos de prueba vienen de `scripts/sentinel-simulador.mjs` y se marcan con `origen: 'simulador'`.
- El firmware de dispositivos **no está en el repositorio**. Solo hay documentación de la API para un ESP32.

---

## 10. Relación entre módulos

```mermaid
flowchart TB
  subgraph Plataforma
    AUTH[Auth y empresa<br/>AuthContext + empresa_miembros]
  end
  GES[Gestión<br/>fundos, lotes, tareas, finanzas]
  DIA[Diagnóstico IA]
  PAR[Parcela y ciclo]
  AT[AgroTrack<br/>flota, geocercas, visitas]
  HU[Hunter<br/>fuente GPS]
  ZO[Zonar<br/>fuente de reportes]
  SE[Sentinel AI<br/>IoT + riesgos + WhatsApp]

  AUTH --> GES
  AUTH --> AT
  AUTH --> SE
  HU --> AT
  ZO --> AT
  GES --- PAR
  DIA --- PAR
  SE -. datos simulados .-> GES
```

- **AgroTrack** consume datos de Hunter y Zonar. Hunter y Zonar son **fuentes**; AgroTrack es la **vista y el reporte**.
- **Gestión** agrupa fundos, lotes, tareas y finanzas por empresa. AgroTrack se presenta dentro de `/gestion/*`.
- **Diagnóstico IA** y **Parcela/Ciclo** se apoyan en las funciones de `api/` y en las tablas de usuario.
- **Sentinel** es un módulo separado en `/sentinel`. Su relación con los demás es por empresa y por fundo. No debe depender de AgroTrack ni al revés.
- Sentinel y su integración con WhatsApp están en estado de prototipo. La línea punteada indica una relación por datos simulados, no integrada con sensores reales.

---

## 11. Flujo general de datos

```mermaid
sequenceDiagram
  participant U as Persona usuaria
  participant C as Cliente (web/PWA/Android)
  participant V as Vercel (api + proxy)
  participant S as Supabase (Auth, DB, RLS)
  participant X as Servicio externo

  U->>C: Inicia sesión
  C->>S: Auth (a través del proxy)
  S-->>C: Sesión
  C->>S: Carga empresas (empresa_miembros)
  C->>C: Define empresa activa (estado de interfaz)
  U->>C: Consulta de datos
  C->>S: Consulta con token de sesión
  S-->>C: Filas permitidas por RLS
  U->>C: Pide un diagnóstico o clima
  C->>V: POST /api/...
  V->>X: Llama al proveedor con clave de servidor
  X-->>V: Respuesta
  V-->>C: Respuesta procesada
```

Reglas de datos que se cumplen hoy [Comprobado]:
- Las claves de proveedores (IA, clima) se leen de variables de entorno en `api/`, no del frontend.
- El frontend solo usa `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` para Supabase. No hay `service_role` en `src/`.

---

## 12. Arquitectura actual frente a arquitectura objetivo

### 12.1 Estructura objetivo (Feature-Sliced Design adaptada)

```mermaid
flowchart TB
  APP[app<br/>router, providers, layouts] --> FEAT[features<br/>capacidades]
  FEAT --> ENT[entities<br/>conceptos de dominio]
  ENT --> SH[shared<br/>utilidades genéricas]
  FEAT --> SH
```

Regla: una capa solo importa de las **inferiores**. Un `feature` no importa de otro `feature`; `entities` no importa de `features`.

### 12.2 Estado de la migración

La serie de refactor se verificó contra commits y archivos. No toca el comportamiento: cada fase se acepta con pruebas y comparación contra el código anterior (ver [Metodología](../development/METODOLOGIA_DESARROLLO.md)).

| Fase | Contenido | Evidencia | Estado |
|---|---|---|---|
| 1A | Directorios `app/features/entities/shared` | Existen | Implementado y verificado. `app/` sigue vacío |
| 1B.1, 1B.2 | Helpers puros de Hunter a `features/agrotrack-fleet/lib` | Commits `12dd1b5`, `27a4a37` | Implementado y verificado |
| 1C.2 | Reportes Hunter por geocerca a `features/agrotrack-geofences/lib` | Commit `8ebc1bf` | Implementado y verificado |
| 1C.4 | Pruebas de caracterización de visitas | Commit `b90e01c` | Implementado y verificado |
| 1C.5 | Helpers de tiempo a `shared/lib` | Commit `db2dc6f` | Implementado y verificado |
| 1C.6 | `codigoArea` a `entities/vehiculo/lib` | Commit `a9a138a` | Implementado y verificado |
| 1C.7a, 1C.7a.1 | Rango y matriz de visitas; divisiones a `entities/geocerca/lib` | Commits `9c14ac7`, `2ee389b` | Implementado y verificado |
| 1C.7b | Clasificación y segmentos de paso | Commit `04a70b5` | Implementado y verificado |
| 1C.8 | Acceso a datos de visitas a `features/…/api` | Sin archivos | **Propuesto (pendiente)** |
| Diferidos | `recortarVisitasConSql` y `PAGINA` siguen en `src/lib/agrotrackVisitasDia.js` | Archivo actual | Pendiente de decisión |
| 2A | Capa de repositorio para Supabase | Sin archivos | **Propuesto (pendiente)** |
| 2B | Caché de servidor (TanStack Query) | No está en `package.json` | **Propuesto (pendiente)** |
| 3 | Descomposición de `FleetMap.jsx` (3.366 líneas) | Archivo sin dividir | **Propuesto (pendiente)** |

La documentación del proyecto menciona "Fase 2" como 2A y 2B. No encontré una "Fase 2 de consolidación de funciones puras" con ese nombre. La consolidación de funciones puras avanza hoy dentro de la serie 1C.

### 12.3 Comparación

| Aspecto | Actual (verificado) | Objetivo (propuesto) |
|---|---|---|
| Lógica pura | Parte en `features/entities/shared`, mucha aún en `src/lib` | Todo lo puro fuera de `src/lib` |
| Acceso a datos | Disperso en `src/lib` y componentes | Capa propia por feature (1C.8) y repositorio (2A) |
| Componentes grandes | `FleetMap.jsx` 3.366 líneas, `FleetGeofenceReports.jsx` 2.069 | Descompuestos (Fase 3) |
| `src/app` | Vacío | Router, proveedores y layouts |
| Caché de servidor | No existe | Evaluar TanStack Query (2B) |
| Calidad automática | No existe | CI, linter, formateador (plan de mejora) |

---

## 13. Decisiones y restricciones vigentes

Estas restricciones vienen de decisiones previas del equipo y de la serie de refactor. **No están registradas aún como ADR.** Se propone formalizarlas en [ADR](ADR/README.md) cuando el equipo lo decida.

1. No se añade `empresa_id` a `usuarios`; el contexto empresarial va por `empresa_miembros`.
2. `empresa_activa_id` es un estado de interfaz.
3. No se cambian tipos de `user_id` ni relaciones sin análisis y autorización.
4. No hay claves de servicio en el frontend.
5. Las fases de refactor no cambian comportamiento, no dejan envoltorios y no modifican `FleetMap.jsx` sin autorización expresa.
6. El código nuevo de WhatsApp/Sentinel va en Edge Functions de Supabase, no en `api/`, por el tope de 12 funciones de Vercel (según la documentación de Sentinel).

---

## 14. Documentación relacionada y estado

- La descripción de módulos de `docs/ARCHITECTURE.md` corresponde a la organización por `modules/`. **No menciona** `features/entities/shared` ni la carpeta `app/`. Durante la elaboración de este documento el archivo ya no estaba en el árbol de trabajo (aparecía como borrado y una copia intermedia en `docs/Arquitecture/` también desapareció). Su ubicación final está **pendiente de verificación**; el contenido se conserva en `git` (commit `04a70b5`). Este documento lo complementa sin sustituirlo.
- Los informes de fases (`Modularizacion-*.md`), incidentes y cambios están ahora en `docs/changes/`. Contienen el historial detallado.
- Los documentos de Sentinel (`sentinel-*.md`) no estaban en el árbol de trabajo al elaborar este documento (aparecían como borrados). Su ubicación final está **pendiente de verificación**; las citas a su contenido se basan en la versión del commit `04a70b5`.
- `docs/README.md` indica "Firebase" en el stack. El código no lo usa (ver sección 3).

---

## 15. Historial del documento

| Versión | Fecha | Cambios |
|---|---|---|
| 1.0 | 2026-12-17 | Primera línea base, derivada del repositorio en el commit `04a70b5` |
