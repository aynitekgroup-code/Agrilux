# Plan de mejora técnica de Agrilux

## 1. Portada y metadatos

| Campo | Valor |
|---|---|
| Documento | `PLAN_MEJORA_TECNICA_AGRILUX.md` |
| Ubicación | `docs/` (junto a los informes de modularización existentes) |
| Estado | **Propuesta para revisión del equipo.** Nada de lo que aquí figura como "propuesto" está aprobado. |
| Fecha de la observación | 2026-12-15 (fecha del último commit observado) |
| Rama observada | `pruebas-local-lindher` |
| Commit de referencia | `04a70b5` (`refactor(geofences): extraer clasificacion paso (fase 1C.7b)`) |
| Método | Lectura del repositorio, del historial Git y de la documentación. Las cifras de pruebas y de chunk provienen de auditorías previas de la serie 1C; no se ejecutaron `npm test` ni `npm run build` para este documento. |
| Alcance | Plan. No implementa cambios de código, configuración ni base de datos. |

**Convenciones de este documento**

- **[Comprobado]**: hecho verificado en el repositorio en la fecha indicada.
- **[Propuesta]**: recomendación sujeta a análisis y autorización. No es una decisión aprobada.
- **[No verificado]**: se menciona porque aparece en la documentación o en el pedido, pero no pude confirmarlo en el código.
- No se asignan fechas ni duraciones. Las estimaciones, cuando aparecen, son preliminares.

---

## 2. Resumen ejecutivo

Agrilux es una aplicación React 18 + Vite + Supabase con módulos de diagnóstico, ciclo de cultivo, parcela, mercado, gestión (AgroTrack/Hunter) y Sentinel AI. Funciona como web, PWA y app Android (Capacitor).

El repositorio tiene tres rasgos que condicionan el plan:

1. **Un refactor modular en curso y bien controlado.** Se creó la estructura `src/{app,features,entities,shared}` y se extrajeron 10 grupos de funciones puras con fases pequeñas, auditorías independientes y pruebas de equivalencia. La suite está en 410 pruebas y el chunk más grande no ha variado (920,28 KB). Falta lo más grande: el acceso a datos de visitas (1C.8), la capa de repositorio (2A) y la descomposición de `FleetMap.jsx` (3.366 líneas).
2. **Casi ninguna automatización de calidad.** No hay CI (`.github/workflows` no existe), ni ESLint, ni Prettier, ni configuración de TypeScript. Las pruebas usan el ejecutor nativo de Node (`node --test`), no Vitest. Todo el control de calidad hoy depende de ejecutar comandos a mano y de las auditorías.
3. **Superficie de seguridad y operación que necesita revisión sistemática.** El esquema de base de datos vive sobre todo en 76 scripts SQL sueltos (solo 3 migraciones versionadas). No pude verificar en este análisis la autorización por endpoint de las 12 funciones de `api/`.

**Propuesta central:** continuar el refactor desde donde está sin repetir fases, y en paralelo introducir una capa mínima de automatización (CI con `npm test` + `npm run build`, luego linter) antes de cualquier ampliación funcional importante. Seguridad, DevOps e IoT/IA se tratan después, cada uno con una puerta de avance explícita.

---

## 3. Situación actual de Agrilux

### 3.1 Estado de Git [Comprobado]

| Dato | Valor |
|---|---|
| Rama | `pruebas-local-lindher` |
| HEAD | `04a70b5772ec6fdcec5264540db226c73d64e2a2` |
| Árbol de trabajo | Una entrada: ` D cambios.md` (borrado sin commitear, ajeno a esta tarea) |
| Total de commits en la rama | 277 |
| Estado frente al remoto | **No determinado.** No se ejecutó `fetch`; la referencia `origin` local puede estar desactualizada. |

### 3.2 Stack verificado en `package.json` [Comprobado]

| Área | Estado |
|---|---|
| UI | React `^18.2`, `react-dom`, `react-router-dom ^6.26`, Tailwind `^3.4`, `lucide-react`, `recharts` |
| Build | Vite `^6.1`, `@vitejs/plugin-react`, `vite-plugin-pwa` + `workbox-window` |
| Mapas y geodatos | `leaflet`, `react-leaflet`, `shpjs`, `xlsx`, `jszip` |
| Backend como servicio | `@supabase/supabase-js ^2.112` |
| Móvil | Capacitor 8 (`core`, `android`, `camera`, `geolocation`, `speech-recognition`) |
| Otros | `firebase ^12` (uso no verificado), `dompurify`, `dotenv` |
| Lenguaje | JavaScript/JSX. `typescript ^7.0.2` figura en `devDependencies` pero **no existe `tsconfig` ni `jsconfig`**. Su uso real no está claro. |
| Pruebas | `node --test "tests/*.test.mjs"` (61 archivos en `tests/`). **No hay Vitest.** |
| Linter, formateador | **Ninguno** (no hay ESLint ni Prettier ni sus configuraciones) |
| CI/CD | **No existe `.github/workflows`**. El script `deploy` hace `git add -A && git commit && git push`, lo cual es riesgoso (ver sección 17, R6). |

### 3.3 Estructura y tamaño [Comprobado]

- 227 archivos `.js`/`.jsx` en `src/`. Hay 91 usos de carga diferida (`lazy(`).
- `vite.config.js` no define `manualChunks`.
- Archivos más grandes: `FleetMap.jsx` (3.366 líneas), `FleetGeofenceReports.jsx` (2.069), `Admin.jsx` (1.785), `DiagnosticoPage.jsx` (1.598), `MapaControles.jsx` (1.239), `scoringModel.js` (1.228).
- `src/lib` agrupa la infraestructura heredada (más de 90 archivos). La arquitectura nueva está en `src/features`, `src/entities` y `src/shared`.
- `src/app/` existe y está **vacío**.

### 3.4 Backend e infraestructura [Comprobado]

| Elemento | Estado |
|---|---|
| Funciones de Vercel | 12 archivos en `api/` (el límite del plan gratuito citado en notas anteriores es 12; no lo verifiqué contra Vercel) |
| Edge Functions de Supabase | 10 directorios en `supabase/functions` (`envivo`, `envivo-rapido`, `envivo-test`, `hunter-*`, `sentinel-ingest`, `sentinel-whatsapp`) con `deno.json` y `deno.lock` |
| Esquema SQL | 76 scripts en `scripts/` y 3 migraciones en `supabase/migrations` (solo Sentinel y partes de maquinaria) |
| RLS | 23 de los 76 scripts y migraciones mencionan "row level security". Es una cifra de búsqueda de texto, no una auditoría de políticas. |
| Secretos | `.env`, `.env.local` están ignorados por Git. `.env.example` solo contiene nombres. No hay `service_role` en `src/`. |
| Contexto empresarial | `empresa_miembros` se usa en `src/lib/empresaApi.js` y en páginas de empresa. `empresa_activa_id` aparece en el cliente. |
| Almacenamiento offline | IndexedDB en `src/lib/offlineStorage.js` |
| PWA | `vite-plugin-pwa` con caché de Workbox y `NetworkFirst` para `/api/*` |
| Proxy | `vercel.json` reenvía `/api/supabase-proxy/*` a un proyecto de Supabase. La URL del proyecto está en el archivo versionado (es pública, pero es un dato de infraestructura). |

### 3.5 Archivos binarios y ajenos al código en el repositorio [Comprobado]

Están versionados un APK de 27 MB (`Agrilux-2026-11-30-1b9e961.apk`), otro de 13 MB (`public/agrilux.apk`), una presentación `.pptx` y una cotización `.docx`. Esto infla el historial y mezcla artefactos con el código. Ver sección 17, R5.

### 3.6 Línea base comprobada de calidad [Comprobado en auditorías previas de esta serie]

| Indicador | Valor | Fuente |
|---|---|---|
| `npm test` | 410/410 aprobadas (tras 1C.7b) | Auditoría independiente 1C.7b |
| `npm run build` | Correcto | Ídem |
| Chunk `AgroTrackPomalcaPage` | 920,28 KB (250,98 KB gzip) | Ídem |
| Cobertura, complejidad, duplicación, vulnerabilidades | **Sin medir** | No existen herramientas configuradas |

---

## 4. Estado real del refactor

### 4.1 Fases verificadas contra commits y archivos

| Fase | Contenido | Evidencia | Estado |
|---|---|---|---|
| 1A | Estructura `app/features/entities/shared` | Los directorios existen. `src/app/` está vacío. | Completada (estructura) |
| 1B.1 | `hunterReportesPuro.js` a `features/agrotrack-fleet/lib/` | Archivo presente, commit `12dd1b5` | Completada |
| 1B.2 | `hunterAuditoriaPuro.js` a `features/agrotrack-fleet/lib/` | Archivo presente, commit `27a4a37` | Completada |
| 1C.2 | `agrotrackReportesGeocercaHunterPuro.js` a `features/agrotrack-geofences/lib/` | Archivo presente, commit `8ebc1bf` | Completada |
| 1C.4 | Tests de caracterización de `agrotrackVisitasDia` | `tests/visitasDia.test.mjs`, commit `b90e01c` | Completada |
| 1C.5 | Helpers de tiempo a `shared/lib/tiempoLima.js` | Archivo presente, commit `db2dc6f` | Completada |
| 1C.6 | `codigoArea` a `entities/vehiculo/lib/` | Archivo presente, commit `a9a138a` | Completada |
| 1C.7a | `filtrarVisitasPorRango`, `METRICAS`, `armarMatriz` | `visitasRango.js`, `matrizGeocercas.js`, commit `9c14ac7` | Completada |
| 1C.7a.1 | `agrotrackDivisiones` a `entities/geocerca/lib/` | Archivo presente, commit `2ee389b` | Completada |
| 1C.7b | `clasificadorVisitas`, `segmentosPaso`, `CLASES_PASO` | `clasificacionPaso.js`, commit `04a70b5` | Completada y auditada de forma independiente. |

### 4.2 Pendiente o no verificable

| Elemento | Situación |
|---|---|
| `recortarVisitasConSql` y `PAGINA` | **Diferidos, no migrados.** La tabla de planificación original los ubicaba en 1C.7a, pero se dejaron en `src/lib/agrotrackVisitasDia.js` porque comparten la constante con la capa de datos. |
| 1C.8: acceso a datos de visitas | Pendiente. Requiere una estrategia de pruebas con Supabase y comprobación en navegador. Toca `FleetMap.jsx`. |
| Fase 2A: capa de repositorio | Pendiente. Descrita en documentación, sin código. |
| Fase 2B: caché de datos del servidor (TanStack Query) | Pendiente. La biblioteca no está en `package.json`. |
| Fase 3: descomposición de `FleetMap.jsx` | Pendiente. `FleetMap.jsx` aún no importa nada de `entities/` o `shared/`, solo de `features/` desde 1C.7b. |
| "Fase 2 de consolidación de funciones puras" | **No existe con ese nombre en la documentación.** Lo documentado como Fase 2 es 2A (repositorio) y 2B (caché). Este plan trata la consolidación de funciones puras como la continuación de la serie 1C, y lo señala para que el equipo confirme el nombre. |
| Verificación en navegador de la capa de visitas de paso | **No verificable por herramientas.** Sigue pendiente de comprobación manual. |
| Duplicados conocidos | `partesPeru` en `exportExcelReportes.js` (idéntico a `partesLima`), `normalizarPlaca`, `rangoDiaLima`, `DIA_SEGUNDOS`, conversiones UTC-5 manuales. `textoDuracion` **no** es equivalente a `duracionTexto`. |
| Reexportaciones muertas | Seis en `agrotrackReportesGeocercaHunter.js`, anteriores al refactor. |

### 4.3 Documentación con inconsistencias detectadas

- `docs/Modularizacion-2026-12-15-fase-1C4-tests.md` aún dice que 1C.7b está "pendiente de auditoría independiente". La fase ya se auditó y se commiteó (`04a70b5`).
- `docs/Modularizacion-2026-12-14-fases-1A-a-1C3.md` indica una línea base de 393 pruebas y 912,89 KB. Ya no coincide.
- `docs/Cambios-2026-12-12.md` cita "104/104" pruebas, cifra incorrecta.
- `docs/ARCHITECTURE.md` describe la estructura por `modules/` y no menciona `features/entities/shared`.

---

## 5. Objetivos de mejora

| ID | Objetivo | Medible por |
|---|---|---|
| O1 | Terminar la serie de refactor actual sin regresiones | Pruebas, build y diferencial por fase |
| O2 | Automatizar las comprobaciones que hoy son manuales | Un flujo de CI que corre en cada cambio |
| O3 | Definir y aplicar estándares de codificación | Linter configurado, con reglas justificadas |
| O4 | Reducir el riesgo de seguridad y de datos | Revisión documentada de RLS, API y secretos |
| O5 | Reproducibilidad del esquema y de los despliegues | Migraciones versionadas, entornos separados |
| O6 | Preparar la evolución de IoT e IA sin afectar módulos existentes | Contratos y límites definidos antes de construir |

---

## 6. Principios de ingeniería

1. **Cambios pequeños, reversibles y verificados.** Una fase, un commit, una auditoría. Es la práctica que ha funcionado en la serie 1C.
2. **Sin cambio de comportamiento en refactor.** Se demuestra con pruebas diferenciales (código anterior contra nuevo, varias zonas horarias), no solo con la suite general.
3. **Estrangulamiento progresivo.** Se mueve lógica pura primero, luego acceso a datos, por último componentes. Sin reescrituras masivas.
4. **Sin envoltorios ni reexportaciones temporales** que dupliquen la superficie pública.
5. **El frontend no es una frontera de seguridad.** Toda autorización se decide en la base de datos (RLS) o en el servidor.
6. **Evidencia antes que afirmaciones.** No se declara una fase, una norma o una cobertura como cumplida sin una prueba que lo respalde.
7. **Mínimo de herramientas necesarias.** Cada herramienta nueva debe justificar qué problema concreto resuelve.

---

## 7. Metodología RUP + Scrum

### 7.1 Cómo se complementan

RUP ordena **qué se decide y cuándo se está listo para avanzar** (fases y puertas). Scrum ordena **cómo se trabaja cada ciclo corto** (backlog, sprint, revisión). RUP actúa como marco de gobierno de las etapas del roadmap (sección 15), y Scrum como el modo de ejecución de cada etapa.

| Fase RUP | Propósito en Agrilux | Prácticas Scrum asociadas | Puerta de salida (hito) |
|---|---|---|---|
| Inicio | Alcance, objetivos, riesgos y necesidades de la etapa | Refinamiento del Product Backlog | Alcance y riesgos aprobados por el responsable del producto |
| Elaboración | Requisitos, arquitectura, diseño y estrategia de pruebas | Sprints de diseño técnico y *spikes* | Arquitectura de la etapa descrita; riesgos principales mitigados o aceptados |
| Construcción | Desarrollo, integración y pruebas | Sprints con incrementos funcionales | Incremento integrado, con pruebas y build pasando |
| Transición | Validación, despliegue y entrega | Sprint Review, Retrospective, verificación en entorno de pruebas | Validación con usuarios clave y despliegue controlado |

### 7.2 Artefactos Scrum aplicados

| Artefacto o evento | Aplicación propuesta |
|---|---|
| Product Backlog | Un único listado priorizado. Cada ítem de refactor, deuda técnica, seguridad o funcionalidad tiene criterios de aceptación. |
| Sprint Planning | Se elige un conjunto de ítems que quepa en un incremento verificable. Las fases de refactor se planifican de una en una. |
| Sprint Backlog | Tareas técnicas del sprint, con su comprobación asociada. |
| Incremento | Código integrado, probado y desplegable. En refactor, un incremento es una fase completada y auditada. |
| Sprint Review | Demostración de lo entregado al responsable del producto. |
| Sprint Retrospective | Revisión de proceso: qué falló en pruebas, auditorías o integración. |

La duración del sprint y la cantidad de personas la define el equipo. Este documento no las fija.

### 7.3 Definition of Done (DoD)

Un cambio se acepta solo si cumple todo lo que le aplique:

| # | Criterio | Cómo se verifica |
|---|---|---|
| 1 | El alcance coincide con el solicitado, sin archivos ajenos | `git status` y `git diff --stat` revisados |
| 2 | `npm test` pasa completo | Salida del comando |
| 3 | `npm run build` termina sin errores | Salida del comando |
| 4 | `git diff --check` sin avisos | Salida del comando |
| 5 | Código nuevo o modificado tiene pruebas que fallarían si se rompe su comportamiento | Revisión y, para lógica crítica, prueba de mutación puntual |
| 6 | En refactor, equivalencia demostrada (cuerpo idéntico o prueba diferencial) | Hash del bloque o comparación contra `HEAD` anterior |
| 7 | Sin secretos, claves ni datos personales en el cambio | Revisión del diff |
| 8 | Cambios de esquema o RLS pasan por migración y revisión explícita | Archivo de migración en revisión |
| 9 | Revisión por una segunda persona o auditoría independiente | Registro de la revisión |
| 10 | Documentación afectada actualizada | Revisión del diff de `docs/` |
| 11 | Comprobación manual en navegador cuando el cambio afecta interfaz o mapa | Checklist firmado en la revisión |

---

## 8. Estándares de codificación

Basados en prácticas generales de ingeniería de software (Clean Code, convenciones de React y guías de seguridad en JavaScript). No pude acceder a los contenidos de estándares estudiados por el equipo, así que esta sección parte de prácticas de uso general y debe contrastarse con ellos.

### 8.1 Reglas

| Tema | Regla propuesta | Situación observada |
|---|---|---|
| Nomenclatura | Componentes en `PascalCase`, funciones y variables en `camelCase`, constantes en `MAYUSCULAS_CON_GUION_BAJO`, archivos de lógica pura en `camelCase.js`. Nombres en español de dominio, consistentes con el código existente. | Ya predomina; hay mezcla en `.js` y `.jsx` y en el uso de extensión en imports. |
| Funciones pequeñas | Una responsabilidad por función. Señal de alerta: más de unas pocas decenas de líneas o varios niveles de anidación. | `FleetMap.jsx` supera las 3.000 líneas; es el principal caso. |
| Componentes React | Separar presentación, estado y acceso a datos. Efectos con dependencias explícitas y limpieza. | `FleetMap.jsx` mezcla efectos de datos, estado y JSX en un solo archivo. |
| Separación de responsabilidades | La lógica pura va a `features/*/lib`, `entities/*/lib` o `shared/lib`. El acceso a datos va a una capa propia. | Aplicado en la serie 1C para lógica pura. |
| Código duplicado | Una sola fuente por regla de negocio. Antes de unificar, comprobar equivalencia real. | Duplicados conocidos en 4.2; `textoDuracion` no equivale a `duracionTexto`. |
| Errores y excepciones | No tragar errores en silencio. Informar al usuario o registrar, y distinguir errores esperados de inesperados. | Existen `catch` que devuelven valores por defecto con `console.warn`. Debe evaluarse caso a caso. |
| Validación de datos | Validar en el borde: formularios, respuestas de APIs, parámetros de funciones de servidor. | Las funciones puras ya normalizan entradas (placas, fechas). Falta revisión sistemática en `api/`. |
| Constantes | Sin valores mágicos: nombrar umbrales y plazos (ej. `10 * 60 * 1000`). | Mixto. Algunas constantes ya están nombradas (`PAGINA`, `MAX_PAGINAS`). |
| Comentarios | Explicar el porqué, no el qué. Cabecera de módulo con propósito y ruta. | Buena práctica ya extendida en el repositorio. |
| Complejidad | Medir complejidad ciclomática y cognitiva por función; fijar un umbral por consenso. | Hoy sin medición. |
| Código muerto | Eliminar exportaciones y ramas sin uso, con prueba previa de que no se usan. | Seis reexportaciones muertas conocidas; `'fuera'` en `CLASES_PASO` nunca se produce. |
| Revisión por pares | Todo cambio pasa por revisión antes de integrarse a la rama principal. | Sustituida hoy por auditorías independientes en la serie de refactor. |

### 8.2 Herramientas: qué hace cada una

| Categoría | Función | Ejemplo | Situación en Agrilux |
|---|---|---|---|
| Formateador | Estilo uniforme (espacios, comillas, saltos de línea). No detecta errores. | Prettier | No configurado |
| Linter | Detecta errores y malas prácticas por reglas (variables sin usar, dependencias de hooks). | ESLint con `eslint-plugin-react` y `react-hooks` | No configurado |
| Analizador estático | Análisis más profundo: flujo de datos, vulnerabilidades, duplicación, complejidad. | `eslint-plugin-security`, `npm audit`, SonarQube/CodeQL, `jscpd` | No configurado |
| Pruebas | Verifican comportamiento en ejecución. | `node --test` (actual), Vitest | `node --test` en uso |
| Verificación de tipos (opcional) | Detecta errores de tipo sin migrar a TypeScript. | `tsc --noEmit` con `// @ts-check` y JSDoc | `typescript` instalado pero sin configuración |

### 8.3 Integración progresiva [Propuesta]

1. **Primero CI mínimo**: ejecutar `npm ci`, `npm test`, `npm run build` y `git diff --check` en cada pull request. No añade reglas nuevas, solo automatiza lo que ya se hace a mano.
2. **ESLint en modo informativo**: reglas esenciales (`no-unused-vars`, `react-hooks/rules-of-hooks`, `react-hooks/exhaustive-deps`). Primero que reporte sin bloquear, para medir el volumen de hallazgos reales. Luego bloquear solo sobre archivos nuevos o modificados.
3. **Prettier** únicamente sobre archivos nuevos o tocados, para no generar diffs masivos que oculten cambios de lógica y rompan la lectura de auditorías.
4. **`npm audit`** como paso informativo del CI.
5. **Vitest solo si hace falta.** El ejecutor de Node cubre hoy las pruebas de lógica pura. Vitest se justifica cuando se necesiten pruebas de componentes React (jsdom, Testing Library) o simulación de módulos más cómoda. No se propone migrar las 61 suites existentes por sí mismo.
6. **Medición de complejidad y duplicación** como línea base antes de fijar umbrales. No se imponen números sin datos.

### 8.4 MISRA y CERT

**MISRA C/C++** son guías para C y C++ en sistemas embebidos críticos. **No aplican** al código React/JavaScript de Agrilux y no se propone adoptarlas allí.

Podrían ser pertinentes solo si Agrilux desarrolla **firmware propio** para nodos IoT (por ejemplo ESP32 en C/C++). Hoy hay documentación (`docs/sentinel-api-esp32.md`) pero no código de firmware en el repositorio, así que MISRA queda como referencia condicionada a ese caso.

**CERT** ofrece estándares de codificación segura por lenguaje (C, C++, Java). **No existe un estándar CERT oficial para JavaScript**, por lo que no se propone "aplicar CERT" en bloque. Lo útil son sus principios, con reglas concretas del ecosistema JavaScript:

| Principio CERT | Aplicación en Agrilux |
|---|---|
| Validar toda entrada externa | Parámetros de `api/*.js`, cuerpos de webhooks, payload de `sentinel-ingest` |
| Manejar errores sin exponer detalles internos | Respuestas de error de funciones de servidor |
| Mínimo privilegio | Clave anónima en el frontend; `service_role` solo en servidor |
| Evitar interpretación dinámica de datos no confiables | Revisar usos de `dangerouslySetInnerHTML`, y confirmar el uso de `DOMPurify` |
| Gestión de dependencias | `npm audit`, versiones fijadas en `package-lock.json` |

Herramientas candidatas, a evaluar por utilidad real y no por listado: `eslint-plugin-security`, `npm audit`, análisis de secretos en CI.

---

## 9. Arquitectura y modularidad

### 9.1 Estado y dirección

La arquitectura de destino es Feature-Sliced Design adaptada: `app` (arranque y proveedores), `features` (capacidades), `entities` (conceptos de dominio), `shared` (utilidades). Regla de dependencia: **capas superiores pueden importar de inferiores; nunca al revés.**

Dependencias observadas hoy [Comprobado]:

- `features/agrotrack-geofences/lib` importa de `entities/` y `shared/`.
- `entities/` no importa de `features/`.
- No hay dependencias entre features.
- `FleetMap.jsx` y otros componentes importan lógica de `features/`.

### 9.2 Criterios de mejora

| Tema | Criterio propuesto |
|---|---|
| Modularidad | Cada módulo expone una API pública pequeña. Nada fuera de la capa importa archivos internos. |
| Reutilización de funciones puras | Mover a `shared/` solo lo que es genérico (tiempo, formato). Lo que expresa una regla de dominio va a `entities/` o `features/`. |
| Gestión de estado | Estado local en componentes; estado compartido en contextos ya existentes. Decidir sobre caché de servidor (2B) con datos de uso real. |
| Componentes y servicios | Componentes no llaman a Supabase directamente a largo plazo; usan un repositorio (2A). |
| Comunicación entre módulos | Por contratos explícitos (funciones puras, props). Sin importaciones cruzadas entre features. |
| Dependencias | Evitar ciclos. Se verifica con herramientas como `madge` o con búsqueda de imports en la auditoría. |
| Rendimiento | Medir la **suma de todos los chunks** y no solo uno. La redistribución entre chunks es normal tras extracciones. |
| Carga diferida | Ya se usa `lazy` (91 usos). Definir `manualChunks` solo con datos de medición del bundle. |
| Web, PWA, Android | Toda funcionalidad nueva debe comprobarse en navegador y en WebView de Android antes de producción. |
| Offline | Definir qué módulos son *offline-first* y cuáles solo toleran caída. IndexedDB ya existe (`offlineStorage.js`). |
| Mantenibilidad | Un archivo de componente no debería crecer sin control. Se propone un tope orientativo a definir por el equipo. |

### 9.3 Criterios para evitar regresiones durante la reorganización

1. Una sola fase por cambio, con alcance de archivos declarado antes de empezar.
2. Movimiento de archivos con `git mv`, para conservar historial.
3. Cuerpo de funciones idéntico cuando es solo traslado (comparación por hash del bloque).
4. Prueba diferencial contra el commit anterior en al menos tres zonas horarias (UTC, America/Lima, Asia/Tokyo) para lógica con fechas.
5. Pruebas de caracterización **antes** de mover lógica sin cobertura (como se hizo en 1C.4).
6. `npm test`, `npm run build` y `git diff --check` en cada fase.
7. Medir la suma de chunks antes y después.
8. Comprobación manual en navegador para cualquier fase que toque `FleetMap.jsx` o componentes visuales.
9. Sin envoltorios ni reexportaciones temporales.
10. Cambios en `FleetMap.jsx` solo con autorización expresa y limitados a líneas indicadas.

---

## 10. Calidad y pruebas

### 10.1 Estado

61 archivos de prueba con `node:test`. Cubren casi toda lógica pura de Hunter, AgroTrack, Zonar y Sentinel. **No hay pruebas de componentes React, de autenticación, de RLS, de Supabase real, de modo sin conexión, visuales ni de rendimiento.** No hay medición de cobertura.

### 10.2 Estrategia por tipo

| Tipo | Objetivo | Herramienta candidata | Estado |
|---|---|---|---|
| Unitarias | Funciones puras y utilidades | `node --test` | En uso |
| Integración | Módulos que combinan varias piezas, con datos simulados | `node --test` con simulación del cliente | Parcial. Existe una estrategia verificada para simular Supabase (hook de resolución `module.register`) que no está implementada. Es requisito de 1C.8. |
| Componentes | Renderizado e interacción | Vitest + Testing Library + jsdom | No existe. Se propone solo si el equipo adopta pruebas de UI |
| Regresión | Que un cambio no altere lo ya correcto | Suite completa + pruebas diferenciales de refactor | En uso |
| Autenticación y autorización | Que un usuario solo vea datos de sus empresas | Pruebas contra una base de pruebas con RLS activo | No existe |
| Integración con Supabase | RPC, políticas, funciones SQL | Proyecto Supabase de pruebas o base local | No existe |
| Sin conexión | Cola y sincronización de `offlineStorage` | Simulación de IndexedDB + comprobación manual en Android | No existe |
| Validación visual | Mapas, capas, leyendas | Checklist manual, luego capturas comparables si se justifica | Manual |
| Rendimiento | Tamaño de bundle y tiempos de carga | Suma de chunks del build, Lighthouse | Solo tamaño de chunk, informal |
| Despliegue | Que la versión publicada funciona | Humo post-despliegue (carga de la app, login, un reporte) | No existe |

### 10.3 Qué se ejecuta y cuándo

| Momento | Comprobaciones |
|---|---|
| Antes de aceptar un cambio | `npm test`, `npm run build`, `git diff --check`, revisión de alcance, equivalencia si es refactor |
| Antes de fusionar a la rama principal | Lo anterior, en CI limpio (`npm ci`), más lint si ya está bloqueante |
| Antes de producción | Lo anterior más: humo en entorno de pruebas, comprobación manual en navegador y Android de los flujos tocados, revisión de migraciones y RLS si hubo cambios de datos, y plan de reversión |

### 10.4 Reglas sobre métricas

No se declara una cobertura ni un resultado sin haberlo medido. Los 410 resultados actuales son resultados de ejecución, no cobertura.

---

## 11. Seguridad y datos

### 11.1 Restricciones arquitectónicas que se respetan

- **No se agrega `empresa_id` a la tabla `usuarios`.** El contexto empresarial se resuelve mediante `empresa_miembros`.
- **`empresa_activa_id` es un contexto de interfaz.** No sustituye la autorización del backend.
- **No se modifican los tipos de `user_id` ni las relaciones existentes** sin autorización y análisis explícitos.
- **No se exponen claves de servicio ni secretos en el frontend.**

Cualquier cambio de esquema que aparezca en este documento es una **propuesta sujeta a análisis y migración controlada.**

### 11.2 Criterios por tema

| Tema | Criterio propuesto | Observación del repositorio |
|---|---|---|
| Supabase Auth | La identidad la resuelve Supabase. El backend valida el token en cada llamada sensible. | Funciones de `api/` reciben tokens de usuario en algunos casos (`sentinel.js`). No verifiqué cada endpoint. |
| RLS | Toda tabla con datos de empresa tiene RLS habilitado, con políticas basadas en `empresa_miembros`. Inventario de tablas con y sin RLS. | Solo 23 de 76 scripts mencionan RLS. **Requiere inventario real contra la base**, no solo lectura de scripts. |
| Protección de APIs | Cada función de `api/` debe declarar si es pública, autenticada o administrativa, y aplicarlo. Limitar abuso en endpoints que llaman a servicios de IA de pago. | `alertas-preventivas.js` usa `ADMIN_KEY`. Las demás no revisadas en detalle. Varias envían encabezados CORS `Access-Control-Allow-Headers`. Revisar origen permitido. |
| Secretos | Solo en variables de entorno del servidor (Vercel, Supabase). Rotación ante sospecha de exposición. | `.env*` ignorados; `.env.example` sin valores. Ver sección 11.3 para archivos binarios. |
| Validación | Validar esquema y límites de tamaño en cada endpoint y función de borde. | Por revisar en `api/` y `supabase/functions`. |
| Autorización por empresa | Toda consulta de datos de empresa se filtra en base de datos por membresía, no por parámetros del cliente. | A verificar en RPC y funciones SQL. |
| Información empresarial | Acceso mínimo por rol. Revisión periódica de miembros. | Existen `EmpresaMiembros.jsx` y `empresaApi.js`. |
| Registros y auditoría | Registrar acciones sensibles (cambios de rol, borrado, exportaciones) con usuario, empresa y fecha. | No evaluado. Existe `agrotrack-hunter-auditoria.sql` y un módulo de auditoría de flota; no equivale a auditoría de seguridad. |
| Respaldos y recuperación | Respaldos programados de la base, prueba de restauración documentada. | **No verificado.** Depende del plan de Supabase y de la configuración externa. |
| Datos personales | Inventariar qué datos personales se guardan (usuarios, ubicación de conductores), con base legal, retención y borrado. | Hay páginas `PrivacyPolicy.jsx` y `EliminarCuenta.jsx`. El alcance legal aplicable debe validarlo un responsable legal. |

### 11.3 Hallazgos de higiene del repositorio

- Dos APK (27 MB y 13 MB) y documentos comerciales están versionados. Mezclan artefactos de distribución con el código.
- El script `deploy` en `package.json` hace `git add -A`, que puede incluir archivos no deseados.
- `typescript` está instalado sin configuración.
- El esquema depende de scripts SQL manuales; la reproducibilidad del entorno es baja.

Todo cambio sobre estos puntos requiere autorización y no se ejecuta en este documento.

---

## 12. Infraestructura y nube

### 12.1 Estado

Supabase (base, auth, Edge Functions, `pg_cron` según scripts) y Vercel (frontend y 12 funciones). No hay entornos documentados separados, ni CI/CD, ni monitoreo declarado en el repositorio.

### 12.2 Propuesta progresiva

| Aspecto | Propuesta | Justificación |
|---|---|---|
| Entornos | Separar desarrollo, pruebas y producción: proyectos Supabase distintos y despliegues de vista previa en Vercel. | Evita probar cambios de esquema contra datos reales. |
| Despliegue controlado | Despliegue a producción solo desde la rama principal, tras CI verde. Reemplazar el script `deploy` actual. | El script actual hace `add -A`, commit y push sin revisión. |
| CI/CD | GitHub Actions: instalación limpia, pruebas, build, `npm audit`. Después, despliegue de vista previa. | Automatiza lo manual. No requiere migrar de proveedor. |
| Variables y secretos | Una matriz de variables por entorno, documentada y sin valores. Secretos solo en el panel del proveedor. | `.env.example` ya sirve de base. |
| Versionamiento | Versionado semántico de la app. Etiquetas Git por versión desplegada. Registro de cambios. `package.json` está en `1.0.0`. | Permite trazar qué versión corre en cada entorno. |
| Migraciones de base | Pasar de scripts sueltos a migraciones versionadas en `supabase/migrations`, de forma gradual y sin reescribir el pasado. | Reproducibilidad del esquema. Propuesta sujeta a análisis. |
| Monitoreo, logs y alertas | Registro de errores del frontend y de funciones. Alertas sobre fallos de tareas programadas y de ingesta. | No hay evidencia actual en el repositorio. |
| Respaldos y recuperación | Verificar la política de respaldos de Supabase y probar una restauración. | No verificado. |
| Escalabilidad | Medir antes de optimizar: volumen de `agrotrack_posiciones`, tiempos de RPC, límites de funciones. | Las notas internas ya reportan límites de 8 s y 1.000 filas por respuesta. |
| Costos | Registrar costo mensual por servicio y por llamada a IA. | Sin datos en el repositorio. |

**Sobre cambiar de proveedor:** no se propone. Supabase y Vercel cubren las necesidades actuales. Una migración solo se justificaría con una necesidad técnica, operativa o económica medida (por ejemplo, un límite de funciones que impida crecer). El límite de 12 funciones citado en notas anteriores debe confirmarse con el plan vigente de Vercel antes de decidir.

---

## 13. IoT e inteligencia artificial

### 13.1 Clasificación de componentes

| Componente | Estado | Evidencia |
|---|---|---|
| Posiciones GPS de flota (Zonar, Hunter) | **Existente** en producción según documentación y código | Edge Functions `envivo`, `hunter-*`; tablas `agrotrack_*` |
| Reportes y geocercas | **Existente** | Módulos `FleetMap`, `FleetGeofenceReports`, scripts SQL |
| Diagnóstico por IA (imagen) | **Existente** | `api/analizar-imagen.js`, `DiagnosticoPage.jsx` |
| Asistente de voz | **Existente** | `api/voice-assistant.js` |
| Sentinel AI: esquema, ingesta, asistente WhatsApp, reglas | **Prototipo/MVP implementado** | `supabase/migrations/…sentinel*.sql`, `sentinel-ingest`, `sentinel-whatsapp`, `src/modules/sentinel` |
| Sensores agrícolas físicos | **No existen en el repositorio.** El plan de Sentinel declara "sin hardware real" | `docs/sentinel-arquitectura-2026-12-08.md` sección 5 |
| Datos de sensores | **Simulados** (`origen: 'simulador'`) | `scripts/sentinel-simulador.mjs` |
| Calibración de sensores foliares y de suelo | **Futuro** | Documento de Sentinel |
| Firmware propio de nodos | **Futuro, no iniciado** | Solo documentación `sentinel-api-esp32.md` |
| Modelos propios de IA | **Futuro** | No hay evidencia |

### 13.2 Criterios de arquitectura

1. **Frontera de ingesta única.** Todo dispositivo entra por una API autenticada de ingesta con validación de esquema, límite de tamaño y limitación de ritmo. Nunca escribe directo en tablas.
2. **Autenticación por dispositivo.** Cada dispositivo tiene credencial propia y revocable, asociada a una empresa mediante la estructura de membresía existente.
3. **Datos crudos separados de datos derivados.** Se conserva el origen (real o simulado) y la versión de la regla o modelo que produjo una alerta.
4. **Procesamiento desacoplado.** Reglas y alertas corren en tareas programadas o funciones, no en el cliente.
5. **Contratos estables.** Los módulos existentes (AgroTrack, Hunter) no dependen de Sentinel ni al revés. Se comunican por tablas o APIs documentadas.
6. **IA con supervisión humana.** Los diagnósticos y recomendaciones se presentan con su limitación y no sustituyen la decisión de un agrónomo. Registrar prompt, modelo y versión para trazabilidad.
7. **WhatsApp como canal, no como lógica.** La lógica de alertas vive en el servidor; el canal es intercambiable. Revisar términos del proveedor y consentimiento de los destinatarios.
8. **Límites de costo.** Cuota por empresa y registro de consumo de IA.
9. **Simulado vs real siempre visible.** Ninguna interfaz ni mensaje debe presentar datos simulados como reales.

---

## 14. Normas y referencias

| Referencia | De qué trata | Pertinencia para Agrilux | Cómo orienta el desarrollo |
|---|---|---|---|
| ISO 9001 | Sistema de gestión de calidad | Media. Aplica a la organización, no al código. | Procesos documentados, control de cambios y mejora continua |
| ISO/IEC 27001 | Sistema de gestión de seguridad de la información | Alta si hay clientes empresariales que lo exijan | Inventario de activos, gestión de riesgos, control de accesos, registros |
| ISO/IEC 25010 | Modelo de calidad del producto de software | Alta como lista de verificación técnica | Características: adecuación funcional, rendimiento, compatibilidad, usabilidad, fiabilidad, seguridad, mantenibilidad, portabilidad. Se usa para elegir indicadores de la sección 16. |
| ISO/IEC/IEEE 42010 | Descripción de arquitectura | Media-alta | Documentar interesados, vistas y decisiones de arquitectura. `ARCHITECTURE.md` se puede alinear con este marco. |
| ISO/IEC 42001 | Sistema de gestión de IA | Baja hoy, creciente con Sentinel | Gobierno de IA: riesgos, transparencia y supervisión humana |
| RUP y Scrum | Metodologías | Adoptadas como marco en este plan | Sección 7 |
| Codificación segura en JavaScript | Prácticas | Alta | Sección 8.4 |

**Tres niveles que no deben confundirse:**

1. **Adoptar buenas prácticas:** usar lo que una norma recomienda sin formalizarlo. Es lo que propone este plan.
2. **Implementar un sistema de gestión:** establecer procesos, roles, registros y revisiones por la dirección, de forma sostenida.
3. **Obtener una certificación:** una auditoría de un organismo acreditado.

**Agrilux no tiene hoy evidencia de ninguna certificación ni de auditoría bajo estas normas, y este documento no afirma que las cumpla.** Cualquier camino hacia certificación sería una decisión de negocio posterior, con alcance y costo propios.

---

## 15. Roadmap de implementación

Las etapas siguen el orden pedido, con un ajuste: **la automatización mínima (CI) se adelanta** para que todo el trabajo posterior se apoye en ella. Sin fechas ni duraciones. Cada etapa avanza solo cuando se cumplen sus condiciones.

### Resumen

| Etapa | Nombre | Depende de |
|---|---|---|
| 0 | Línea base y higiene documental | Nada |
| 1 | Consolidación del refactor actual | 0 |
| 2 | Automatización de calidad y pruebas (CI mínimo) | 0 (puede ir en paralelo con 1) |
| 3 | Estándares de codificación | 2 |
| 4 | Consolidación de funciones puras y modularidad | 1, 3 |
| 5 | Seguridad y robustecimiento de backend | 2 |
| 6 | Infraestructura y DevOps | 2, 5 |
| 7 | Evolución de IoT e IA | 5, 6 |
| 8 | Preparación para producción y escalabilidad | 5, 6, parte de 7 |

### Etapa 0: Línea base y higiene documental

- **Objetivo:** partir de datos verdaderos.
- **Alcance:** documentación y mediciones; sin código.
- **Actividades:** corregir las inconsistencias de la sección 4.3; registrar línea base (410 pruebas, chunk, suma de chunks); decidir qué hacer con `cambios.md` borrado, el paquete residual `@electric-sql/pglite` (si sigue en `node_modules`) y los binarios versionados.
- **Dependencias:** ninguna.
- **Riesgos:** bajo.
- **Entregables:** documentos actualizados; registro de línea base.
- **Aceptación:** los documentos coinciden con el estado del repositorio.
- **Evidencias:** diff de `docs/`, salida de `npm test` y `npm run build`.
- **Para avanzar:** línea base aprobada.

### Etapa 1: Consolidación del refactor actual

- **Objetivo:** cerrar la serie 1C sin reiniciar nada.
- **Alcance:** 1C.8 (acceso a datos de visitas) y decisión sobre `recortarVisitasConSql` y `PAGINA`.
- **Actividades:** implementar la estrategia de simulación de Supabase para pruebas; caracterizar la capa de datos; migrar a `features/agrotrack-geofences/api/`; actualizar `FleetMap.jsx`, `FleetGeofenceReports.jsx` y `FleetTablaDiariaGeocercas.jsx` por importación mecánica.
- **Dependencias:** autorización expresa para editar `FleetMap.jsx`; comprobación manual en navegador.
- **Riesgos:** medio (toca datos y componentes grandes).
- **Entregables:** módulo de datos migrado con pruebas; documento de fase.
- **Aceptación:** `npm test`, `npm run build` y `git diff --check` verdes; equivalencia demostrada; suma de chunks comparada; comprobación manual hecha.
- **Evidencias:** auditoría independiente, informe de equivalencia.
- **Para avanzar:** fase auditada y commiteada.

### Etapa 2: Automatización de calidad y pruebas

- **Objetivo:** que las comprobaciones se ejecuten solas.
- **Alcance:** flujo de GitHub Actions con `npm ci`, `npm test`, `npm run build`, `git diff --check`, `npm audit` informativo.
- **Actividades:** definir el flujo; verificar que funciona en limpio (sin `node_modules` previo); decidir protección de rama.
- **Dependencias:** acceso al repositorio de GitHub.
- **Riesgos:** bajo. Puede revelar dependencias que solo funcionan en el entorno local (ejemplo previo: el mapeo de Deno que rompió una prueba en `4e0277f`).
- **Entregables:** archivo de flujo, insignia de estado opcional.
- **Aceptación:** el flujo pasa en una rama de prueba y falla ante una prueba rota.
- **Evidencias:** ejecuciones registradas.
- **Para avanzar:** CI estable durante varios cambios consecutivos.

### Etapa 3: Estándares de codificación

- **Objetivo:** reglas explícitas y verificables.
- **Alcance:** ESLint informativo, luego bloqueante en archivos nuevos o tocados; Prettier en archivos tocados; documento breve de convenciones.
- **Actividades:** configurar; medir cantidad de hallazgos; priorizar reglas con riesgo real (hooks, variables sin usar); decidir umbrales de complejidad con datos.
- **Dependencias:** Etapa 2.
- **Riesgos:** medio-bajo. Un linter activado de golpe sobre todo el código generaría ruido y diffs masivos.
- **Entregables:** configuración, guía de estilo.
- **Aceptación:** el linter corre en CI y los nuevos cambios no añaden hallazgos.
- **Evidencias:** informe de hallazgos inicial y posterior.
- **Para avanzar:** línea base de hallazgos registrada.

### Etapa 4: Consolidación de funciones puras y modularidad

- **Objetivo:** completar la modularización más allá de la serie 1C.
- **Alcance:** capa de repositorio (2A) para Hunter; evaluación de caché de servidor (2B); eliminación de duplicados verificados; reexportaciones muertas; descomposición de `FleetMap.jsx` (Fase 3).
- **Actividades:** cada duplicado se trata como fase propia con prueba diferencial. La Fase 3 requiere bandera de función y plan de reversión.
- **Dependencias:** Etapas 1 y 3.
- **Riesgos:** **alto en la Fase 3**; medio en el resto.
- **Entregables:** módulos migrados, documentos de fase.
- **Aceptación:** igual que la Etapa 1, más comprobación visual del mapa.
- **Evidencias:** auditorías independientes por fase.
- **Para avanzar:** cada subfase auditada.

### Etapa 5: Seguridad y robustecimiento de backend

- **Objetivo:** conocer y cerrar brechas de autorización y exposición.
- **Alcance:** inventario de RLS, revisión de los 12 endpoints de `api/` y de las Edge Functions, secretos, CORS, límites de abuso.
- **Actividades:** inventario de tablas y políticas contra la base real; matriz endpoint/autenticación/rol; revisión de entradas; revisión de respaldos.
- **Dependencias:** Etapa 2; acceso de lectura a la base.
- **Riesgos:** medio. Algunos hallazgos exigirán cambios de esquema, que se tratan como propuestas con migración y revisión.
- **Entregables:** informe de seguridad, lista priorizada de correcciones.
- **Aceptación:** matriz completa, hallazgos críticos con plan o corregidos.
- **Evidencias:** consultas del inventario, pruebas de acceso con usuarios de distintas empresas.
- **Para avanzar:** hallazgos críticos resueltos o aceptados formalmente.

### Etapa 6: Infraestructura y DevOps

- **Objetivo:** entornos separados y despliegues controlados.
- **Alcance:** entornos, despliegues desde rama principal, migraciones versionadas, monitoreo básico.
- **Actividades:** crear entorno de pruebas; reemplazar el script `deploy`; definir matriz de variables; configurar registro de errores y alertas.
- **Dependencias:** Etapas 2 y 5.
- **Riesgos:** medio. Costos adicionales por entornos.
- **Entregables:** guía de despliegue, variables documentadas.
- **Aceptación:** un cambio recorre pruebas, vista previa y producción sin pasos manuales no documentados.
- **Evidencias:** registros de despliegue.
- **Para avanzar:** un despliegue completo ejecutado con el nuevo flujo.

### Etapa 7: Evolución de IoT e IA

- **Objetivo:** pasar de simulación a datos reales sin afectar lo existente.
- **Alcance:** contratos de ingesta, autenticación por dispositivo, primer piloto con hardware real, gobierno básico de IA.
- **Actividades:** definir el contrato; piloto acotado con un dispositivo; calibración; medir costos de IA y WhatsApp.
- **Dependencias:** Etapas 5 y 6; disponibilidad de hardware; decisión de negocio.
- **Riesgos:** alto (hardware, calibración, costos, consentimientos).
- **Entregables:** especificación de ingesta, resultados del piloto.
- **Aceptación:** datos reales fluyen por la ingesta sin alterar AgroTrack ni Hunter; datos simulados se distinguen siempre.
- **Evidencias:** registros del piloto.
- **Para avanzar:** piloto evaluado.

### Etapa 8: Preparación para producción y escalabilidad

- **Objetivo:** operar con confianza a mayor escala.
- **Alcance:** pruebas de carga y rendimiento, plan de recuperación probado, revisión de costos, evaluación de límites de Vercel y Supabase.
- **Actividades:** medir antes de decidir; probar restauración; revisar `manualChunks` con datos.
- **Dependencias:** Etapas 5, 6 y parte de 7.
- **Riesgos:** medio.
- **Entregables:** informe de capacidad, plan de recuperación probado.
- **Aceptación:** objetivos de la sección 16 con medición real.
- **Evidencias:** resultados de pruebas de carga y restauración.
- **Para avanzar:** criterios globales (sección 18) cumplidos.

---

## 16. Indicadores de seguimiento

### 16.1 Línea base comprobada y objetivos

| Indicador | Línea base comprobada | Objetivo propuesto |
|---|---|---|
| Estabilidad de pruebas | 410/410 aprobadas (auditoría 1C.7b) | 100 % de la suite aprobada en cada cambio, medido por CI |
| Éxito de compilación | `npm run build` correcto en las auditorías de la serie | 100 % en CI |
| Defectos y regresiones | **Sin registro sistemático** | Registrar incidencias por fase; objetivo: cero regresiones atribuibles a refactor |
| Complejidad | **Sin medir** | Medir primero; fijar umbral por consenso |
| Duplicación | **Sin medir** (duplicados conocidos listados en 4.2) | Medir primero; bajar duplicados conocidos |
| Cobertura de pruebas | **Sin medir** | Medir primero; no fijar porcentaje sin base |
| Vulnerabilidades | **Sin medir** (`npm audit` no ejecutado para este documento) | Cero críticas y altas sin plan |
| Rendimiento | Chunk `AgroTrackPomalcaPage` 920,28 KB (250,98 KB gzip). Suma total de chunks **no registrada como línea base** | Registrar suma total; no empeorar en refactor |
| Errores en producción | **Sin herramienta de registro** | Contar y clasificar tras Etapa 6 |
| Fiabilidad de despliegues | **Sin registro** | Despliegues exitosos frente a revertidos, tras Etapa 6 |
| Tamaño de archivos críticos | `FleetMap.jsx` 3.366 líneas | Reducción sostenida en la Fase 3 |

---

## 17. Riesgos y dependencias

| # | Riesgo | Nivel | Mitigación propuesta |
|---|---|---|---|
| R1 | Regresión visual o funcional al tocar `FleetMap.jsx` | Alto | Cambios mínimos, bandera de función, comprobación manual |
| R2 | Falta de CI: errores detectados tarde o solo en local | Medio | Etapa 2 |
| R3 | Autorización incompleta en `api/` o RLS | Alto (no medido) | Etapa 5, inventario con evidencia |
| R4 | Esquema no reproducible (scripts sueltos) | Medio | Migraciones versionadas, de forma gradual |
| R5 | Binarios y archivos comerciales en el repositorio | Medio | Decisión del equipo sobre almacenamiento externo; reescribir historial es destructivo y requiere autorización |
| R6 | Script `deploy` con `git add -A` | Medio | Sustituirlo por flujo con revisión |
| R7 | Historial remoto reescrito el 2026-12-12 | Medio | Comunicar al equipo; no repetir sin acuerdo |
| R8 | Documentación desfasada que induce a error | Bajo-Medio | Etapa 0 |
| R9 | Dependencia de un solo operador del conocimiento de la plataforma | Medio | Documentación y revisión por pares |
| R10 | Costos de IA y WhatsApp sin control | Medio | Cuotas y registro de consumo |
| R11 | Datos simulados confundidos con reales en Sentinel | Medio | Etiquetado obligatorio |
| R12 | Límites de Vercel (funciones) y Supabase (8 s, 1.000 filas) | Medio | Medir; paginar; evaluar plan antes de migrar |
| R13 | Linter activado de golpe genera ruido y diffs enormes | Medio | Introducción gradual |
| R14 | Datos personales de ubicación sin política de retención | Medio | Inventario y revisión legal |

---

## 18. Criterios de aceptación globales

El plan se considera cumplido cuando, con evidencia verificable:

1. La serie de refactor planificada está completada y cada fase tiene auditoría independiente.
2. Un flujo de CI ejecuta pruebas, build y comprobaciones en cada cambio.
3. Existen estándares escritos y un linter integrado, con línea base de hallazgos.
4. Hay un inventario de RLS y una matriz de autenticación de endpoints, con hallazgos críticos resueltos.
5. Existen entornos separados y un flujo de despliegue documentado.
6. El esquema de base de datos es reproducible a partir de migraciones versionadas.
7. Hay monitoreo y registros mínimos, y una restauración de respaldo fue probada.
8. La ingesta de dispositivos tiene contrato, autenticación por dispositivo y distinción visible de datos simulados.
9. Los indicadores de la sección 16 tienen medición real.
10. Ninguna afirmación de cumplimiento normativo o certificación se hace sin auditoría que la respalde.

---

## 19. Control de versiones del documento

| Versión | Fecha | Autor | Cambios |
|---|---|---|---|
| 0.1 | 2026-12-15 | Kiro (asistente) | Primer borrador a partir de la lectura del repositorio en el commit `04a70b5`. Pendiente de revisión por el equipo. |

### Limitaciones de este borrador

- No se ejecutó `fetch`; el estado del remoto no se determinó.
- No se auditaron en profundidad las 12 funciones de `api/`, las Edge Functions ni las políticas RLS en la base real.
- No se ejecutó `npm audit`, ni se midió cobertura, complejidad o duplicación.
- No se verificó el uso de `firebase` ni de `typescript`.
- No se revisó el directorio `agentes/` ni el código de `android/`.
- No se accedió a los contenidos de estándares de codificación estudiados por el equipo.
- No se verificó el plan vigente de Vercel ni de Supabase.
- Las cifras de pruebas y de chunk provienen de las auditorías previas de la serie 1C.
