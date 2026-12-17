# Registro del estado de Agrilux al 2026-12-17

| Campo | Valor |
|---|---|
| Documento | Registro general de cambios y estado |
| Código | AGX-CHG-2026-12-17 |
| Versión | 1.0 |
| Fecha de corte | 2026-12-17 |
| Rama / último commit | `pruebas-local-lindher` / `04a70b5` |
| Responsable | Por definir |
| Documento relacionado | [Pendientes prioritarios](../operations/PENDIENTES_PRIORITARIOS_AGRILUX.md) |

> **Este registro describe el estado del árbol de trabajo en la fecha de corte. No significa que los cambios estén confirmados en Git.** Los documentos de `docs/` y el `README.md` que se mencionan como creados **no tienen commit** (ver sección 6).

**Cómo está construido.** Los datos salen de `git log`, `git status`, los archivos del repositorio, los informes de `docs/changes/` y una ejecución de `npm test` el 2026-12-17. Las auditorías independientes de cada fase se hicieron en la sesión de trabajo y **no existen como informes en el repositorio**; sus resultados aquí se citan como "auditoría de sesión". No se inventaron commits, resultados ni pruebas.

**Niveles de verificación usados**

| Nivel | Significado |
|---|---|
| **Implementado y verificado** | Hay commit, el código existe y se comprobó en el repositorio |
| **Implementado, pendiente de validación** | Existe en el árbol, falta una comprobación (por ejemplo, visual en navegador) |
| **Documentado, pendiente de implementación** | Descrito en un documento, sin código |
| **Propuesto** | Solo en planes |
| **Pendiente de investigación** | Se sospecha un problema, falta evidencia |
| **Estado desconocido** | No se pudo comprobar desde el repositorio |

---

## A. Evolución técnica del proyecto

### A.1 Arquitectura y tecnologías (verificadas en el repositorio)

| Área | Detalle |
|---|---|
| Frontend | React 18, React Router 6, Tailwind CSS 3, Vite 6, JavaScript/JSX |
| Mapas | Leaflet, react-leaflet |
| Backend de aplicación | 12 funciones de Vercel (`api/`) |
| Datos, auth y funciones | Supabase: PostgreSQL con RLS, Auth, 10 Edge Functions de Deno, `pg_cron` (scripts `cron-*.sql`) |
| Móvil | Capacitor 8 (Android) |
| PWA y offline | `vite-plugin-pwa` (Workbox), IndexedDB |
| Pruebas | `node --test` |
| No existen | ESLint, Prettier, Vitest, CI, `tsconfig` |

Detalle y diagramas: [`SYSTEM_ARCHITECTURE.md`](../architecture/SYSTEM_ARCHITECTURE.md).

### A.2 Organización del repositorio

`src/` conserva la organización heredada (`modules`, `components`, `pages`, `lib`) y suma la estructura nueva `features`, `entities` y `shared` (hoy solo con `lib/`). `src/app/` tiene los subdirectorios `router`, `layouts` y `providers`, **vacíos** y no versionados. Otros directorios: `api/`, `supabase/`, `scripts/` (76 scripts SQL y utilidades), `agentes/` (Hunter y Zonar, locales), `android/`, `tests/`, `docs/`.

### A.3 Evolución de la arquitectura

Modularización progresiva con el patrón *Strangler Fig*: lo nuevo convive con lo antiguo, y cada fase mueve lógica pura sin cambiar el comportamiento. Reglas aplicadas en todas las fases: solo mover archivos y actualizar imports; JavaScript (sin TypeScript); sin envoltorios ni reexportaciones; sin dependencias nuevas; sin cambios en Supabase, SQL, RLS ni autenticación; `FleetMap.jsx` solo con autorización expresa.

### A.4 Decisiones técnicas relevantes

Ninguna está registrada como [ADR](../architecture/ADR/README.md) todavía. Las que se aplican hoy:

| Decisión | Dónde consta |
|---|---|
| `codigoArea` va en `entities/vehiculo/lib` (no en `shared/lib` ni en `agrotrack-fleet`) | Commit `a9a138a`; informe 1C.4 a 1C.7b |
| `agrotrackDivisiones.js` va en `entities/geocerca/lib` | Commit `2ee389b` |
| Los helpers de tiempo (`partesLima`, `duracionTexto`, `horasDecimal`) van en `shared/lib/tiempoLima.js` | Commit `db2dc6f` |
| `recortarVisitasConSql` y `PAGINA` **no** se migraron (la constante se comparte con la capa de datos) | Informe 1C.4 a 1C.7b, secciones 8 a 11 |
| Conflicto de `MapaControles.jsx` (`ControlCapaPaso`): se conservó la versión local porque `FleetMap` envuelve los controles en un contenedor de columna | Informe 1A a 1C.3, sección 3 |
| Restricciones de modelo: sin `empresa_id` en `usuarios`; membresía por `empresa_miembros`; `empresa_activa_id` es contexto de interfaz | [`SECURITY_POLICY.md`](../security/SECURITY_POLICY.md) §1 |
| Lógica nueva de WhatsApp/Sentinel en Edge Functions, no en `api/` (tope de 12 funciones) | Documento de Sentinel, solo en Git (ver P2 de los pendientes) |

---

## B. Historial de refactorización

Todas las fases con commit están en `pruebas-local-lindher`. La referencia local `origin/pruebas-local-lindher` apunta a `04a70b5` (igual que HEAD), pero **no se ejecutó `fetch`**, así que no se confirma el estado real del remoto.

| Fase | Objetivo | Qué se hizo | Archivos | Validaciones | Commit | Estado |
|---|---|---|---|---|---|---|
| **1A** | Crear la estructura destino | Directorios `app`, `features`, `entities`, `shared` creados en paralelo, sin mover archivos | Solo carpetas | Existen en disco | Sin commit propio (Git no versiona directorios vacíos) | Implementado y verificado (estructura). `src/app/` sigue vacío |
| **1B.1** | Mover helpers puros de Hunter | `hunterReportesPuro.js` a `features/agrotrack-fleet/lib/` | 3: el archivo movido, `HunterReportesEquivalentes.jsx`, `tests/hunterReportesPuro.test.mjs` | 391/391, build correcto (informe 1A a 1C.3) | `12dd1b5` (2026-12-11) | Implementado y verificado |
| **1B.2** | Ídem para auditoría | `hunterAuditoriaPuro.js` a `features/agrotrack-fleet/lib/`. Se mantiene el envoltorio con Supabase `src/lib/hunterAuditoria.js` | 5, incluido `docs/Cambios-2026-12-12.md` | 391/391, build correcto | `27a4a37` (2026-12-12) | Implementado y verificado |
| **1B.1.5 a 1B.1.6** | Reconciliar Git | Merge de `main` con un conflicto en `MapaControles.jsx` | Merge | Pruebas y build tras el merge (auditoría de sesión) | `676dbe4` (2026-12-12), después `6fa811a` (2026-12-14) | Implementado y verificado |
| **1C.1** | Auditar `agrotrackReportesGeocercaHunterPuro` y `agrotrackVisitasDia` | Mapa de dependencias y alternativas | Ninguno | No aplica | Sin commit | Auditoría; sin cambios de código |
| **1C.2** | Mover reportes Hunter por geocerca | `agrotrackReportesGeocercaHunterPuro.js` a `features/agrotrack-geofences/lib/`; el envoltorio `src/lib/agrotrackReportesGeocercaHunter.js` se conserva | 3 | 393/393, build correcto (chunk 912,89 KB) | `8ebc1bf` (2026-12-14) | Implementado y verificado |
| **1C.3** | Diseñar la separación de `agrotrackVisitasDia` | Clasificación de símbolos y plan de las fases 1C.4 a 1C.8 | Solo documentación | No aplica | `b130009` (documentación) | Plan; sin cambios de código |
| **1C.4** | Pruebas de caracterización | Pruebas nuevas para `agrotrackVisitasDia` (cobertura previa insuficiente) | `tests/visitasDia.test.mjs`, `tests/observacionesFlota.test.mjs` y el informe | 407/407, build correcto. Auditoría de sesión: 30 de 34 mutaciones detectadas en la primera revisión, las 4 restantes se atendieron después | `b90e01c` (2026-12-15) | Implementado y verificado |
| **1C.5** | Helpers de tiempo | `partesLima`, `duracionTexto`, `horasDecimal` a `src/shared/lib/tiempoLima.js` | 6 | 407/407. Auditoría de sesión: cuerpos idénticos, 12.141 comparaciones sin diferencias en 4 zonas horarias | `db2dc6f` (2026-12-15) | Implementado y verificado |
| **1C.6** | `codigoArea` | A `entities/vehiculo/lib/codigoArea.js` | 17 (13 consumidores de producción más pruebas) | 407/407. Auditoría de sesión: 3.576 comparaciones sin diferencias | `a9a138a` (2026-12-15) | Implementado y verificado |
| **1C.7a** | Lógica pura de visitas sin el mapa | `filtrarVisitasPorRango` a `visitasRango.js`; `METRICAS` y `armarMatriz` a `matrizGeocercas.js` | 6 | 407/407. Auditoría de sesión: 10.228 comparaciones sin diferencias | `9c14ac7` (2026-12-15) | Implementado y verificado |
| **1C.7a.1** | Mover divisiones | `agrotrackDivisiones.js` a `entities/geocerca/lib/` | 7 (1 movido, 6 con cambio de import) | 407/407; build correcto (chunk 920,28 KB) | `2ee389b` (2026-12-15) | Implementado y verificado |
| **1C.7b** | Clasificación y segmentos de paso | `clasificadorVisitas`, `segmentosPaso` y `CLASES_PASO` (privada) a `clasificacionPaso.js`. Cambia una línea de import en `FleetMap.jsx` | 5 | 410/410. Informe: 66 casos sin diferencias en 3 zonas horarias. Auditoría de sesión: bloque idéntico por hash y 64.282 comparaciones sin diferencias | `04a70b5` (2026-12-15) | Implementado y verificado. **La comprobación visual en navegador sigue pendiente** |
| **1C.8** | Acceso a datos de visitas (`leer*`) | — | — | — | — | **Documentado, pendiente de implementación.** Requiere estrategia de pruebas de Supabase y autorización para editar `FleetMap.jsx` |
| **2A** | Capa de repositorio para Supabase | — | — | — | — | Documentado, pendiente de implementación |
| **2B** | Caché de datos del servidor (TanStack Query) | — | — | — | — | Propuesto (la librería no está en `package.json`) |
| **3** | Descomposición de `FleetMap.jsx` | — | — | — | — | Propuesto |

**Notas**

- No se encontró una "Fase 2 de consolidación de funciones puras" con ese nombre. Lo documentado como Fase 2 es 2A y 2B.
- `recortarVisitasConSql` y `PAGINA` siguen en `src/lib/agrotrackVisitasDia.js` (diferidos).
- Los resultados "Informe" provienen de `docs/changes/Modularizacion-*.md`. Los de "auditoría de sesión" no tienen informe en el repositorio.

### B.1 Otros trabajos documentados

| Trabajo | Commit | Estado |
|---|---|---|
| Incidente Deno en la función `envivo`: se añadieron `supabase/functions/deno.json`, `deno.lock`, `.vscode/extensions.json` y tipos; informe `Incidente-Deno-envivo-2026-12-15.md` | `4e0277f` | Implementado y verificado. `deno check` y `deno lint` correctos según el informe |
| Ajuste de `tests/envivoPresupuesto.test.mjs` al mapa de importaciones de Deno | `bdbdca8` | Implementado y verificado |
| Archivo accidental `tatus` (salida de Git guardada como archivo): entró en `22789e5` y se eliminó en `f3c1068` | `22789e5`, `f3c1068` | **Resuelto** |
| Documentación de 1C.7a y 1C.7a.1 | `f3c1068` | Implementado |

---

## C. Documentación V1 (creada en esta etapa)

**Ninguno de estos archivos tiene commit** (aparecen como no rastreados). Estado de revisión común: **borrador inicial 1.0, fecha 2026-12-17, responsable por definir**. Una auditoría de consistencia (2026-12-17) los revisó y encontró enlaces correctos entre ellos, y las observaciones que figuran en los pendientes.

| Documento | Ruta | Finalidad |
|---|---|---|
| Arquitectura del sistema | `docs/architecture/SYSTEM_ARCHITECTURE.md` | Arquitectura actual y objetivo, módulos, flujo de datos, estados |
| Sistema de ADR | `docs/architecture/ADR/README.md` | Cómo registrar decisiones. Sin ADR registrados todavía |
| Plantilla de ADR | `docs/architecture/ADR/ADR_TEMPLATE.md` | Plantilla reutilizable |
| Metodología de desarrollo | `docs/development/METODOLOGIA_DESARROLLO.md` | RUP como marco y Scrum como ejecución, sin afirmar implementación formal |
| Estándares de codificación | `docs/development/CODING_STANDARDS.md` | Reglas vigentes, recomendaciones y mejoras pendientes |
| Estrategia de pruebas | `docs/development/TESTING_STRATEGY.md` | Tipos de prueba y estado real |
| Definition of Done | `docs/development/DEFINITION_OF_DONE.md` | Criterios de aceptación |
| Política de seguridad | `docs/security/SECURITY_POLICY.md` | Seguridad, restricciones de datos y hallazgos |
| Guía de despliegue | `docs/operations/DEPLOYMENT_GUIDE.md` | Infraestructura, variables, despliegue y rollback |

**Documentos relacionados creados en la misma etapa** (fuera de las 9 V1):

| Documento | Estado |
|---|---|
| `docs/PLAN_MEJORA_TECNICA_AGRILUX.md` | Plan de mejora y roadmap. Sin control documental |
| `docs/ESTANDARES_CODIFICACION_AGRILUX.md` | Guía ampliada, superpuesta con `CODING_STANDARDS.md` (ver P4) |
| `README.md` (raíz) | Creado nuevo: el README raíz había sido borrado en el commit `60270f6` |
| Este registro y el documento de pendientes | Creados el 2026-12-17 |

---

## D. Estado técnico conocido

| Métrica | Valor | Fecha | Fuente |
|---|---|---|---|
| Pruebas automatizadas | 410 pruebas, 410 aprobadas, 0 fallidas | 2026-12-17 | Ejecución de `npm test` para este registro |
| Archivos de prueba | 61 | 2026-12-17 | `tests/*.test.mjs` |
| Funciones de Vercel (`api/`) | 12 archivos | 2026-12-17 | `api/*.js` |
| Edge Functions | 10 directorios | 2026-12-17 | `supabase/functions/` |
| Scripts SQL y migraciones | 76 scripts y 3 migraciones | 2026-12-17 | `scripts/`, `supabase/migrations/` |
| Archivos JS/JSX en `src/` | 227 | 2026-12-17 | `find src` |
| Chunk `AgroTrackPomalcaPage` | 920,28 KB (250,98 KB gzip) | 2026-12-15 | Informe 1C.7b y auditoría de sesión. **No se recompiló para este registro** |
| Componentes más grandes | `FleetMap.jsx` 3.366 líneas; `FleetGeofenceReports.jsx` 2.069; `Admin.jsx` 1.785; `DiagnosticoPage.jsx` 1.598 | 2026-12-17 | `wc -l` |
| Cobertura, complejidad, duplicación, vulnerabilidades (`npm audit`) | **Sin medir** | — | No hay herramientas |

Las cifras de pruebas y de tamaño cambian con cada commit; no deben tomarse como vigentes después de esta fecha.

### Estado de los módulos

| Módulo | Estado | Observación |
|---|---|---|
| Gestión | Implementado | Existe el código; sin evaluación funcional en este registro |
| AgroTrack | Implementado; refactor en curso | `FleetMap.jsx` aún sin descomponer |
| Hunter | Parcial | Depende de un portal de terceros; el agente local declara que su descarga no es oficial |
| Zonar | Parcial | Agente local, fuera del despliegue en la nube |
| Diagnóstico IA | Implementado | Calidad del diagnóstico no evaluada |
| Sentinel AI | **Prototipo** | Datos simulados; sin hardware real ni firmware en el repositorio |
| Sensores agrícolas | En desarrollo / planificado | La ruta `/gestion/sensores-agricolas` abre el mismo componente que AgroTrack |

Estado de producción (Vercel, Supabase, RLS desplegado, respaldos, cron activos): **estado desconocido**; no se verificó.

---

## E. Estado de Git (2026-12-17)

| Dato | Valor |
|---|---|
| Rama | `pruebas-local-lindher` |
| Último commit | `04a70b5` (2026-12-15) "refactor(geofences): extraer clasificacion paso (fase 1C.7b)" |
| Staging (`git diff --cached`) | Vacío |
| Referencia remota local | `origin/pruebas-local-lindher` = `04a70b5`. Sin `fetch`; no se confirma el remoto |

### Archivos eliminados del árbol (30, sin commit)

- **18 reubicados** (aparecen como borrados en su ruta anterior y existen en otra): 8 en `docs/Auditcs/` (incluye el PDF) y 10 en `docs/changes/`.
- **12 ausentes del árbol** (solo existen en el historial de Git, ver P2): `cambios.md` (raíz), `docs/README.md`, `docs/ARCHITECTURE.md`, `docs/PRESENTACION_AGRILUX.md`, `docs/arquitectura-agrilux.html`, `docs/sentinel-ai-mvp.md`, `docs/sentinel-api-esp32.md`, `docs/sentinel-arquitectura-2026-12-08.md`, `docs/sentinel-manual-instalacion.md`, `docs/tdr-pomalca-geocercas-auditoria.md`, `docs/zonar-cobertura-balance.md`, `docs/zonar-horas-estado.md`.

### Archivos y carpetas no rastreados (9 entradas)

`README.md`, `docs/Auditcs/`, `docs/ESTANDARES_CODIFICACION_AGRILUX.md`, `docs/PLAN_MEJORA_TECNICA_AGRILUX.md`, `docs/architecture/`, `docs/changes/`, `docs/development/`, `docs/operations/`, `docs/security/`.

### Estado de la reorganización documental

**En curso y sin confirmar.** Las rutas nuevas (`docs/changes/`, `docs/Auditcs/`, `docs/architecture/`, etc.) existen en disco pero no en Git. Con la excepción de los dos documentos de esta tarea, no se tocó nada de `src/`, `api/`, `supabase/` ni configuración durante la elaboración de la documentación V1.

**Riesgos de Git a tener presentes:** un `git add -A` (que es lo que hace `npm run deploy`) registraría en un mismo commit las 30 eliminaciones y los archivos nuevos. Ver P2 y P12 de los pendientes.

---

## F. Enlaces

- Asuntos abiertos y su seguimiento: [`PENDIENTES_PRIORITARIOS_AGRILUX.md`](../operations/PENDIENTES_PRIORITARIOS_AGRILUX.md).
- Informes históricos de fases: [`Modularizacion-2026-12-14-fases-1A-a-1C3.md`](Modularizacion-2026-12-14-fases-1A-a-1C3.md), [`Modularizacion-2026-12-15-fase-1C4-tests.md`](Modularizacion-2026-12-15-fase-1C4-tests.md).
- Plan general: [`PLAN_MEJORA_TECNICA_AGRILUX.md`](../PLAN_MEJORA_TECNICA_AGRILUX.md).

## G. Historial del documento

| Versión | Fecha | Cambios |
|---|---|---|
| 1.0 | 2026-12-17 | Primer registro. Los informes históricos no se modificaron |
