# Agrilux

Plataforma AgriTech para la gestión agrícola de fundos y agroexportadoras. Se entrega como aplicación web, PWA y aplicación Android.

> **Estado:** en desarrollo activo. El repositorio combina módulos en uso, módulos parciales y prototipos, y atraviesa una reorganización progresiva hacia una arquitectura modular. Cada módulo lleva su estado en la sección [Módulos del sistema](#3-módulos-del-sistema). Esta documentación describe lo que existe en el repositorio, no lo que está en producción.

## Contenido

1. [Presentación](#1-presentación)
2. [Objetivos del proyecto](#2-objetivos-del-proyecto)
3. [Módulos del sistema](#3-módulos-del-sistema)
4. [Stack tecnológico](#4-stack-tecnológico)
5. [Arquitectura del proyecto](#5-arquitectura-del-proyecto)
6. [Requisitos previos](#6-requisitos-previos)
7. [Instalación y ejecución](#7-instalación-y-ejecución)
8. [Configuración de entorno](#8-configuración-de-entorno)
9. [Documentación técnica](#9-documentación-técnica)
10. [Flujo de trabajo y contribución](#10-flujo-de-trabajo-y-contribución)
11. [Estado y evolución del proyecto](#11-estado-y-evolución-del-proyecto)
12. [Licencia y contacto](#12-licencia-y-contacto)

---

## 1. Presentación

**Agrilux** reúne en una sola aplicación herramientas para gestionar cultivos, personal, flotas y maquinaria agrícola, con apoyo de inteligencia artificial y una línea de trabajo en sensores e IoT.

| | |
|---|---|
| **Problema** | La información de campo (labores, vehículos, ubicaciones, diagnósticos, clima) suele estar dispersa en hojas de cálculo, portales de terceros y mensajes. Eso dificulta decidir a tiempo y rendir cuentas. |
| **Propuesta de valor** | Concentrar esa información por empresa, con reportes y herramientas de apoyo a la decisión, accesibles desde navegador, como PWA instalable o como aplicación Android. |
| **Público objetivo** | Fundos, agroexportadoras y personas que gestionan operaciones agrícolas (administración, ingeniería, supervisión y operación de campo). |
| **Enfoque** | Agricultura inteligente, gestión del cultivo y, de forma progresiva, IoT. |

Agrilux se organiza por **empresas** y **membresías**: cada persona usuaria pertenece a una o más empresas con un rol (`administrador`, `ingeniero`, `supervisor` u `operario`).

---

## 2. Objetivos del proyecto

| Objetivo | Situación |
|---|---|
| Digitalizar la gestión agrícola (fundos, lotes, labores, tareas, gastos) | Implementado (ver Gestión) |
| Monitorear flotas y maquinaria con **AgroTrack** | Implementado; en reorganización interna |
| Generar análisis y reportes de GPS con **Hunter** | Implementado parcialmente (depende de un portal de terceros) |
| Diagnóstico agrícola asistido por IA | Implementado (la calidad del diagnóstico no está evaluada en este repositorio) |
| Integrar sensores e IoT de forma progresiva | **Prototipo** con datos simulados (Sentinel AI) |
| Soluciones inteligentes para fundos y agroexportadoras | Línea de desarrollo continua |

Las capacidades marcadas como prototipo no deben interpretarse como funcionalidades en operación.

---

## 3. Módulos del sistema

Estados: **implementado**, **parcial**, **prototipo**, **en desarrollo**, **planificado**. "Implementado" significa que el código existe y se verificó en el repositorio; no certifica su comportamiento en producción.

| Módulo | Propósito | Estado | Dónde |
|---|---|---|---|
| **Gestión** | Fundos, lotes, campañas, labores, tareas, gastos, miembros y plan de la empresa | Implementado | `src/modules/gestion`, `src/pages/Empresa*.jsx`, `src/lib/empresaApi.js` |
| **AgroTrack** | Seguimiento de flota y vehículos, geocercas, visitas a lotes, reportes y mapa | Implementado; refactor en curso | `src/components/gestion/fleet`, `src/lib/agrotrack*`, `src/features/agrotrack-*` |
| **Hunter** | Posiciones GPS en vivo, recorridos y reportes a partir de un portal de terceros (Hunter 360) | Parcial. La integración usa respuestas no oficiales del portal y puede cambiar | `supabase/functions/hunter-*`, `src/lib/hunter*`, `agentes/hunter` |
| **Diagnóstico IA** | Análisis de fotos de cultivos y recomendaciones con proveedores de IA | Implementado | `src/modules/diagnostico`, `api/analizar-imagen.js` |
| **Sentinel AI** | Ingesta de mediciones de dispositivos, motor de riesgos, panel agronómico y alertas por WhatsApp | **Prototipo.** Los datos son simulados; no hay hardware real conectado ni firmware en el repositorio | `src/modules/sentinel`, `supabase/functions/sentinel-*`, `supabase/migrations/*sentinel*` |
| **Sensores agrícolas** | Telemetría de sensores de campo | **En desarrollo / planificado.** Existe la ruta `/gestion/sensores-agricolas`, pero hoy abre la misma pantalla que AgroTrack. El alcance real queda **pendiente de verificación**; la base de sensores está en Sentinel (simulada) | `src/App.jsx` |

Otras capacidades presentes: parcela y ciclo de cultivo, mercado y tiendas, asistente de voz, clima y suelo, panel de administración.

> Zonar (reportes oficiales de flota) funciona mediante un agente local en `agentes/zonar` y no forma parte del despliegue en la nube.

---

## 4. Stack tecnológico

Solo tecnologías verificadas en el repositorio (`package.json`, configuraciones y código).

| Área | Tecnologías |
|---|---|
| **Frontend** | React 18, React Router 6, Tailwind CSS 3, lucide-react, recharts |
| **Mapas y datos geoespaciales** | Leaflet, react-leaflet, shpjs, jszip, xlsx |
| **Build** | Vite 6, `@vitejs/plugin-react`. Lenguaje: JavaScript/JSX (no hay `tsconfig`) |
| **Backend y API** | Funciones serverless de Vercel (`api/`, 12 archivos) y Edge Functions de Supabase en Deno (`supabase/functions`) |
| **Base de datos** | Supabase (PostgreSQL) con RLS; esquema en `scripts/` y `supabase/migrations/` |
| **Autenticación** | Supabase Auth; membresías por `empresa_miembros` |
| **Infraestructura** | Vercel (frontend y `api/`), Supabase (datos, auth, funciones, `pg_cron`) |
| **Aplicación móvil** | Capacitor 8 para Android (`@capacitor/android`, cámara, geolocalización, reconocimiento de voz) |
| **PWA y offline** | `vite-plugin-pwa` con Workbox; IndexedDB (`src/lib/offlineStorage.js`) |
| **IA y servicios externos** | Proveedores de IA, clima, suelo y mapas, consumidos desde `api/` (claves en el servidor) |
| **Pruebas** | `node --test` (`tests/*.test.mjs`) |
| **Calidad estática y CI** | **No hay ESLint, Prettier ni CI configurados** |

Dependencias declaradas con uso **pendiente de verificación**: `firebase` (solo aparece en scripts de migración) y `typescript` (sin configuración).

---

## 5. Arquitectura del proyecto

Agrilux es una aplicación de una sola página que habla con Supabase (a través de un proxy de Vercel) y con funciones serverless. La estructura de carpetas está cambiando de forma gradual hacia una organización modular inspirada en **Feature-Sliced Design (FSD)**.

```text
Agrilux/
├── src/                  Aplicación web (React)
│   ├── modules/          Módulos por capacidad (organización heredada)
│   ├── components/       Componentes compartidos y de AgroTrack (components/gestion/fleet)
│   ├── pages/            Páginas públicas, registro, empresa y administración
│   ├── lib/              Infraestructura y servicios heredados (auth, Supabase, AgroTrack, Hunter, Zonar, Sentinel)
│   ├── features/         Arquitectura nueva: capacidades (hoy solo lib/)
│   ├── entities/         Arquitectura nueva: conceptos de dominio (hoy solo lib/)
│   ├── shared/           Arquitectura nueva: utilidades genéricas (hoy solo lib/)
│   └── app/              Reservado para router, proveedores y layouts (hoy vacío)
├── api/                  Funciones serverless de Vercel (12)
├── supabase/             Edge Functions (Deno) y migraciones
├── scripts/              Scripts SQL del esquema y utilidades
├── agentes/              Agentes locales (Hunter, Zonar); corren en una computadora, no en la nube
├── android/              Proyecto Android de Capacitor
├── tests/                Pruebas con node:test
├── public/               Recursos estáticos de la PWA
└── docs/                 Documentación técnica (ver sección 9)
```

**Reorganización en curso.** Las funciones puras se están moviendo de `src/lib` a `features`, `entities` y `shared` por fases pequeñas, con pruebas y comparación contra el código anterior. La regla de dependencias es que una capa solo importa de las inferiores. `src/lib` sigue concentrando la mayor parte de la infraestructura, y `src/app` aún no tiene contenido.

Descripción completa, diagramas y estado por componente: [`docs/architecture/SYSTEM_ARCHITECTURE.md`](docs/architecture/SYSTEM_ARCHITECTURE.md).

---

## 6. Requisitos previos

| Requisito | Detalle |
|---|---|
| **Git** | Para clonar y trabajar con ramas |
| **Node.js** | `package.json` no declara `engines`. Vite 6 requiere Node 18, 20 o 22 o superior; `@capacitor/cli` 8 requiere **Node 22 o superior**. Con Node 22 o posterior se cubren ambos. El proyecto se ha usado con Node 24 |
| **npm** | Incluido con Node. Se usa `package-lock.json` |
| **Cuenta/proyecto de Supabase** | Para que la aplicación funcione contra datos reales (ver sección 8). La forma de obtener acceso a un entorno de desarrollo está **por definir** |
| **Android (opcional)** | Android Studio y JDK compatibles con el proyecto en `android/`. Las versiones exactas no están documentadas en el repositorio: **pendiente de verificación** |
| **Windows (opcional)** | Los scripts `build-apk.bat` y `build-release.bat` están escritos para Windows |
| **Deno (opcional)** | Solo para trabajar en Edge Functions. Se recomienda la extensión `denoland.vscode-deno` (ver `.vscode/extensions.json`) |

---

## 7. Instalación y ejecución

Comandos verificados contra `package.json`.

```bash
# 1. Clonar (la URL del repositorio no está registrada en este documento)
git clone <URL-DEL-REPOSITORIO>
cd Agrilux

# 2. Instalar dependencias
npm install            # o `npm ci` para una instalación exacta desde package-lock.json

# 3. Configurar variables de entorno (ver sección 8)
cp .env.example .env

# 4. Entorno de desarrollo (Vite)
npm run dev

# 5. Pruebas
npm test               # node --test "tests/*.test.mjs"

# 6. Build de producción
npm run build          # genera dist/
npm run preview        # sirve el build localmente
```

**Notas verificadas**

- `npm run dev` ejecuta solo Vite. En desarrollo, Vite reenvía `/api/supabase-proxy` hacia Supabase; **las demás rutas `/api/*` (funciones de `api/`) no se sirven con `npm run dev`**. Cómo ejecutarlas en local (por ejemplo con la CLI de Vercel, que no es dependencia del proyecto) está **pendiente de documentar**.
- Antes de entregar un cambio, la verificación mínima es `npm test`, `npm run build` y `git diff --check`.
- `npm run deploy` existe en `package.json`, pero hace `git add -A`, commit y push sin revisión. **No se recomienda.**
- Otros scripts: `npm run generate-android-icons`, `npm run clean-api` (Windows) y `npm run sync:win` (usa una ruta local de una máquina concreta).

### Android (opcional)

Los scripts de Windows del repositorio hacen: `npm run build`, `npx cap sync android` y Gradle (`assembleRelease` para un APK de instalación directa, `bundleRelease` para un AAB de Play Store).

```bat
build-apk.bat        :: APK (sideload)
build-release.bat    :: AAB (Play Store)
```

La firma depende de un keystore que no está en el repositorio. Detalle en [`docs/operations/DEPLOYMENT_GUIDE.md`](docs/operations/DEPLOYMENT_GUIDE.md).

---

## 8. Configuración de entorno

Existe una plantilla **`.env.example`** en la raíz (sin secretos). Las variables reales van en `.env` o `.env.local`, que Git ignora. **Nunca** se suben valores reales ni credenciales al repositorio.

| Dónde se configura | Variables (solo nombres) |
|---|---|
| **Frontend** (`.env`; públicas, quedan en el bundle) | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_BASE_URL`, `VITE_GOOGLE_CLIENT_ID`, `VITE_MAPBOX_TOKEN` |
| **Servidor** (panel de Vercel y secretos de Supabase) | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`, `ADMIN_KEY`, `CRON_SECRET` |
| **IA** | `OPENROUTER_API_KEY`, `DEEPSEEK_API_KEY`, `OPENAI_API_KEY`, `GITHUB_TOKEN` |
| **Clima, suelo y mapas** | `OPENWEATHER_API_KEY`, `NASA_EARTHDATA_KEY`, `GOOGLE_PLACES_API_KEY` |
| **WhatsApp** | `TWILIO_*`, `WHATSAPP_*` |
| **Agentes e integraciones** | `HUNTER_USER`, `HUNTER_PASSWORD`, `EMPRESA_ID`, `SENTINEL_*` |

- Para desarrollo del frontend bastan las variables `VITE_*`. El resto corresponde a funciones del servidor y a integraciones opcionales.
- Las variables `VITE_*` son públicas: nunca contienen secretos. La clave `SUPABASE_SERVICE_ROLE_KEY` nunca va al frontend.
- El repositorio contiene otras dos plantillas, `env.example` y `env (3).example`, que duplican esta información. La plantilla de referencia es `.env.example`.
- La lista completa, con los grupos y la política de secretos: [`docs/operations/DEPLOYMENT_GUIDE.md`](docs/operations/DEPLOYMENT_GUIDE.md) (sección 3) y [`docs/security/SECURITY_POLICY.md`](docs/security/SECURITY_POLICY.md) (sección 5).

---

## 9. Documentación técnica

Toda la documentación está en [`docs/`](docs/). Es una primera línea base (V1, borrador inicial).

### Arquitectura

| Documento | Contenido |
|---|---|
| [`SYSTEM_ARCHITECTURE.md`](docs/architecture/SYSTEM_ARCHITECTURE.md) | Arquitectura actual, módulos, flujo de datos y evolución hacia FSD |
| [`ADR/README.md`](docs/architecture/ADR/README.md) | Cómo se registran las decisiones de arquitectura |
| [`ADR/ADR_TEMPLATE.md`](docs/architecture/ADR/ADR_TEMPLATE.md) | Plantilla de ADR |

### Desarrollo

| Documento | Contenido |
|---|---|
| [`METODOLOGIA_DESARROLLO.md`](docs/development/METODOLOGIA_DESARROLLO.md) | Forma de trabajo por fases, auditorías y revisión |
| [`CODING_STANDARDS.md`](docs/development/CODING_STANDARDS.md) | Estándares de codificación (vigentes, recomendados y pendientes) |
| [`TESTING_STRATEGY.md`](docs/development/TESTING_STRATEGY.md) | Estrategia y herramientas de pruebas |
| [`DEFINITION_OF_DONE.md`](docs/development/DEFINITION_OF_DONE.md) | Criterios para dar una tarea por terminada |

### Seguridad

| Documento | Contenido |
|---|---|
| [`SECURITY_POLICY.md`](docs/security/SECURITY_POLICY.md) | Autenticación, autorización, RLS, secretos, APIs y hallazgos abiertos |

### Operaciones

| Documento | Contenido |
|---|---|
| [`DEPLOYMENT_GUIDE.md`](docs/operations/DEPLOYMENT_GUIDE.md) | Infraestructura, variables, despliegue, Android, migraciones y rollback |

### Planificación

| Documento | Contenido |
|---|---|
| [`PLAN_MEJORA_TECNICA_AGRILUX.md`](docs/PLAN_MEJORA_TECNICA_AGRILUX.md) | Plan de mejora técnica y roadmap por etapas |
| [`ESTANDARES_CODIFICACION_AGRILUX.md`](docs/ESTANDARES_CODIFICACION_AGRILUX.md) | Guía ampliada de estándares (borrador previo; prevalece `CODING_STANDARDS.md`) |

### Auditorías

Los informes de auditoría y análisis de requisitos de clientes se guardan en [`docs/Auditcs/`](docs/Auditcs/). El nombre de la carpeta se escribe así hoy; **se previó `docs/audits/` y esa ruta no existe** (ver sección 11).

### Historial de cambios

Los informes de implementación, cambios, incidentes y fases del refactor se guardan en [`docs/changes/`](docs/changes/). Los nombres llevan la fecha, por ejemplo [`Modularizacion-2026-12-15-fase-1C4-tests.md`](docs/changes/Modularizacion-2026-12-15-fase-1C4-tests.md).

### Otros

[`docs/README.md`](docs/README.md) es el README histórico del proyecto. Describe APIs, estrategia y stack de una etapa anterior, y **contiene información desactualizada** (por ejemplo, menciona Firebase en el stack). Se conserva como referencia.

---

## 10. Flujo de trabajo y contribución

El desarrollo avanza por **fases pequeñas, verificables y reversibles**. Detalle en [`METODOLOGIA_DESARROLLO.md`](docs/development/METODOLOGIA_DESARROLLO.md).

1. **Auditoría previa (solo lectura):** estado del código, dependencias, pruebas y riesgos.
2. **Autorización del alcance:** qué archivos se tocan y cuáles no.
3. **Implementación incremental:** un propósito por cambio. Sin refactors ajenos.
4. **Auditoría posterior independiente:** comprueba alcance, equivalencia, pruebas y build.
5. **Commit:** uno por fase, con mensaje `tipo(ámbito): descripción (fase X)`.
6. **Documentación:** los cambios relevantes se registran en `docs/changes/`.

**Reglas esenciales**

- Verificación mínima antes de entregar: `npm test`, `npm run build` y `git diff --check`. Criterios completos en [`DEFINITION_OF_DONE.md`](docs/development/DEFINITION_OF_DONE.md).
- Estándares de código: [`CODING_STANDARDS.md`](docs/development/CODING_STANDARDS.md). Estrategia de pruebas: [`TESTING_STRATEGY.md`](docs/development/TESTING_STRATEGY.md).
- Decisiones de arquitectura difíciles de revertir se registran como ADR ([`docs/architecture/ADR/`](docs/architecture/ADR/README.md)).
- Se trabaja en una rama propia y no se reescribe el historial publicado sin acuerdo del equipo.
- No se modifican sin autorización expresa: Supabase, SQL, políticas RLS, autenticación, dependencias ni `src/components/gestion/fleet/FleetMap.jsx`.
- Restricciones del modelo de datos: no se agrega `empresa_id` a `usuarios`, la membresía se gestiona con `empresa_miembros`, y `empresa_activa_id` es contexto de interfaz, no autorización. Ver [`SECURITY_POLICY.md`](docs/security/SECURITY_POLICY.md).
- Nunca se suben secretos, `.env` ni credenciales.

---

## 11. Estado y evolución del proyecto

**Arquitectura actual.** Aplicación React con módulos heredados en `src/modules`, `src/components` y `src/lib`, y una estructura nueva (`features`, `entities`, `shared`) que ya aloja lógica pura de AgroTrack y Hunter. Comparación entre la arquitectura actual y la objetivo: [`SYSTEM_ARCHITECTURE.md`](docs/architecture/SYSTEM_ARCHITECTURE.md), sección 12.

**Refactorización en curso.** Serie de fases 1B y 1C: extracción de funciones puras con pruebas y verificación independiente. Pendientes, según el estado del repositorio: el acceso a datos de visitas (1C.8), una capa de repositorio para Supabase (2A), una caché de datos del servidor (2B) y la descomposición del componente `FleetMap.jsx` (3). El detalle por fase está en `docs/changes/`, no en este archivo.

**Mejoras técnicas previstas** (propuestas, no decisiones aprobadas): integración continua, linter y formateador, inventario de RLS y de seguridad de las funciones de `api/`, entornos separados, migraciones versionadas, respaldos probados y monitoreo. Roadmap en [`PLAN_MEJORA_TECNICA_AGRILUX.md`](docs/PLAN_MEJORA_TECNICA_AGRILUX.md).

**Evolución de módulos e integraciones.** Sentinel AI y los sensores agrícolas pasarán de simulación a datos reales solo cuando exista hardware y un contrato de ingesta validado. La integración con Hunter depende de un servicio de terceros.

Las métricas del proyecto (pruebas, tamaño de paquetes, cobertura) no se publican aquí porque cambian con cada cambio. Se registran en los informes de `docs/changes/`.

### Pendientes de documentación

- La carpeta de auditorías se llama `docs/Auditcs/` (con una errata) y no `docs/audits/`.
- Cómo ejecutar las funciones de `api/` en local.
- Versiones exactas de Android Studio, JDK y Gradle.
- Fuente de la URL del repositorio y proceso de acceso a un entorno de desarrollo.

---

## 12. Licencia y contacto

- **Licencia:** el repositorio no contiene un archivo `LICENSE` ni declara licencia en `package.json` (`private: true`). La licencia está **pendiente de definición**.
- **Contacto:** por definir. Este documento no incluye datos de contacto porque no constan en el repositorio.
