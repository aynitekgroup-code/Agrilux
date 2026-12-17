# Modularización progresiva de Agrilux: cambios realizados y plan (2026-12-14)

Documento de seguimiento de las fases 1A a 1C.3. Recoge el propósito de los cambios, lo ya hecho (con commits y validaciones), la auditoría de `agrotrackVisitasDia.js` y lo que sigue.

Estado de referencia: rama `pruebas-local-lindher`, commit `8ebc1bf`.
Al momento de redactar, `8ebc1bf` estaba solo en local (1 commit por delante de `origin/pruebas-local-lindher`, según la última copia local del remoto).

---

## 1. Objetivo y propósito

Agrilux creció rápido: `src/lib/` tiene más de 90 archivos, varios componentes superan las 1.500 líneas (`FleetMap.jsx`, `FleetGeofenceReports.jsx`) y hay llamadas directas a Supabase dentro de la UI. Sin ordenar, el código se vuelve difícil de mantener.

El propósito de estos cambios es **reorganizar el código por funcionalidad sin cambiar el comportamiento**, de forma gradual (patrón *Strangler Fig*: lo nuevo convive con lo antiguo, y cada paso se puede desplegar).

Reglas que se mantienen en todas las fases:

- Solo se mueven archivos y se actualizan sus imports. No se cambia lógica, nombres, parámetros ni valores de retorno.
- Se conserva JavaScript (`.js` / `.jsx`). No se convierte a TypeScript.
- Sin wrappers ni re-exportaciones nuevas.
- Sin dependencias nuevas, sin cambios en Supabase, SQL, RLS ni autenticación.
- Cada fase termina con `npm test` y `npm run build` correctos, y con `git diff --check` limpio.
- No se hace commit ni push sin autorización expresa.

### Estructura objetivo (creada en la Fase 1A)

```text
src/
├── app/                       providers, router, layouts
├── features/
│   ├── agrotrack-fleet/       ui, model, api, lib
│   ├── agrotrack-geofences/   ui, model, api, lib
│   ├── diagnostico-ia/
│   └── administracion/
├── entities/                  vehiculo, geocerca, usuario, empresa, fundo, lote
└── shared/                    api, lib, ui, config
```

`src/lib/`, `src/components/`, `src/modules/` y `src/pages/` siguen existiendo hasta que se migre cada pieza. Los directorios vacíos no los versiona Git, por eso la Fase 1A no tiene commit propio.

---

## 2. Cambios realizados hasta ahora

| Fase | Commit | Fecha | Cambio | Archivos tocados |
|---|---|---|---|---|
| 1A | (sin commit) | — | Estructura de directorios creada en paralelo. 0 archivos movidos | solo carpetas vacías |
| 1B.1 | `12dd1b5` | 11/12 | `hunterReportesPuro.js` pasa de `src/lib/` a `src/features/agrotrack-fleet/lib/` | `HunterReportesEquivalentes.jsx`, `tests/hunterReportesPuro.test.mjs` y el propio archivo (comentario de cabecera) |
| 1B.2 | `27a4a37` | 12/12 | `hunterAuditoriaPuro.js` pasa a `src/features/agrotrack-fleet/lib/`. El wrapper con Supabase `src/lib/hunterAuditoria.js` **se queda** y solo actualiza su import | `HunterAuditoriaEstados.jsx`, `hunterAuditoria.js`, `tests/hunterAuditoria.test.mjs` y el propio archivo |
| 1C.2 | `8ebc1bf` | 14/12 | `agrotrackReportesGeocercaHunterPuro.js` pasa a `src/features/agrotrack-geofences/lib/`. Su import de `agrotrackVisitasDia.js` ahora apunta a `../../../lib/agrotrackVisitasDia.js` | `src/lib/agrotrackReportesGeocercaHunter.js`, `tests/hunterReportesGeocerca.test.mjs` y el propio archivo |

Cada migración cambió exactamente una línea de import por archivo consumidor, más la línea 2 de comentario del archivo movido (la ruta que escribe en su cabecera). La lógica de los tres archivos movidos se verificó idéntica: el hash del contenido, ignorando esas líneas, coincide antes y después.

### Validaciones por fase

| Fase | `npm test` | `npm run build` | Chunk `AgroTrackPomalcaPage` |
|---|---|---|---|
| 1B.1 | 391 / 391 | correcto (9,95 s) | 908,86 KB |
| 1B.2 | 391 / 391 | correcto (10,02 s) | 911,85 KB |
| 1C.2 | 393 / 393 | correcto (18,90 s) | 912,89 KB |

La subida de 391 a 393 pruebas y de unos 4 KB en el chunk viene de los commits de `main` fusionados entre fases (Sentinel V2, Zonar, reportes de Hunter), no de las migraciones: mover un archivo no cambia su peso.

---

## 3. Reconciliación Git y otros sucesos del proceso

- **Merges de `main` en la rama de trabajo:** `676dbe4` (12/12) y `6fa811a` (14/12). En el primero hubo un conflicto en `src/components/gestion/fleet/MapaControles.jsx` (`ControlCapaPaso`). Se resolvió conservando la versión local: sin `absolute bottom-[…]`, porque `FleetMap.jsx` ya agrupa los controles flotantes en una columna flex. Se descartó el ajuste de `main` (`bottom-[104px]` a `bottom-[144px]`), que corregía el mismo solape con otro método. **Pendiente de comprobar visualmente en el navegador.**
- **Historial remoto reescrito:** el 12/12 a las 12:58 se publicó `676dbe4` en `origin/pruebas-local-lindher` con un push que no era fast-forward. Los commits remotos `3f60bc8` y `687594b` dejaron de ser alcanzables desde esa rama. Su contenido sigue en `6d48131` y `37dae66` (mismo `patch-id`). Quien haya clonado antes de esa hora puede ver divergencia.
- **Paquete residual:** `@electric-sql/pglite@0.6.2` quedó en `node_modules` como paquete "extraneous" tras una instalación del 08/12. No está en `package.json`, ni en los lockfiles, ni se importa en el código. No afecta al build ni a los tests. Se puede retirar con `npm prune` cuando se decida.
- **Actualización del remoto:** un `git fetch` desde la sesión de trabajo asistida falló por autenticación SSH (`Permission denied (publickey)`). El `fetch` y el `push` se hacen desde la terminal habitual del equipo.
- **Dato a corregir en otro documento:** `docs/Cambios-2026-12-12.md` indica "`npm test` (104/104)" para 1B.2. La medición de esas fechas fue 391 / 391. No se editó ese archivo.

---

## 4. Auditoría de dependencias (Fases 1C.1 y 1C.3)

Ambas fases fueron solo de lectura. Su objeto es `src/lib/agrotrackVisitasDia.js` (439 líneas, sin cambios desde el 07/12, hash `b4718efc…`), que combina tres responsabilidades y tiene 16 archivos importadores: 14 de producción y 2 tests. No se encontraron importadores en `api/`, `agentes/`, `supabase/`, `scripts/` ni `docs/`.

### 4.1 Clasificación de sus símbolos

| Bloque | Símbolos | Consumidores | Destino propuesto |
|---|---|---|---|
| Helpers de tiempo y formato | `partesLima`, `duracionTexto`, `horasDecimal` | `FleetTablaDiariaGeocercas`, `FleetGeofenceReports`, el módulo de 1C.2 y `recortarVisitasConSql` | `src/shared/lib/` |
| Parser de etiqueta de unidad | `codigoArea` | 10 archivos que solo importan este símbolo (`ReportesPage`, `FleetKilometrosDiarios`, `FleetReports`, `FleetEventsSummary`, `FleetUnitStatus`, `FleetSinReportar`, `FleetGeofenceStatus`, `exportExcel`, `exportExcelReportes`, `zonarVelocidades`), más 3 consumidores de geocercas y 1 test | `src/entities/vehiculo/lib/` (alternativa: `agrotrack-fleet/lib/`) |
| Lógica pura de visitas y geocercas | `METRICAS`, `armarMatriz`, `filtrarVisitasPorRango`, `recortarVisitasConSql`, `clasificadorVisitas`, `segmentosPaso` | `FleetTablaDiariaGeocercas`, `FleetGeofenceReports`, **`FleetMap.jsx`** | `src/features/agrotrack-geofences/lib/` |
| Acceso a datos (RPC y Supabase) | `pendientesVisitasDia`, `asegurarVisitasCalculadas`, `leerVisitasDia`, `leerVisitasPasoDia`, `leerTablaGeocercasDia`, `leerDivisionesGeocercas`, más internos (`cliente`, `rpc`, `paginado`, etc.) | `FleetTablaDiariaGeocercas`, `FleetGeofenceReports`, **`FleetMap.jsx`** | `src/features/agrotrack-geofences/api/` |

`codigoArea` interpreta etiquetas de Zonar con formato `placa/área`. Por eso se propone como dominio de flota y no como utilidad genérica de `shared/`.

### 4.2 Hallazgos relevantes

- No hay dependencias circulares. `rpcReportes.js` y `agrotrackDivisiones.js`, de los que depende, no importan nada.
- La única vía hacia Supabase es el `import('./supabase')` dinámico de la línea 25. Si el bloque de datos se mueve de carpeta, esa ruta debe actualizarse.
- `PAGINA = 1000` lo usan a la vez la lógica pura (`recortarVisitasConSql`, como tope de truncado) y el acceso a datos (`paginado`). Al separar las capas hay que decidir dónde vive esa constante para que no diverjan.
- No hay implementaciones duplicadas de los helpers. `formatearHMS`, `formatearDuracion` y `hoyLima` producen formatos o resultados distintos y no deben fusionarse con ellos.
- Otros 5 módulos llaman a la misma familia de RPC `agrotrack_visitas*` sin pasar por este archivo (`hunterVisitas.js`, `hunterGeocercasEstimadas.js`, `exportExcelReportes.js`, `agrotrackReportesGeocerca.js`, `agrotrackReportesGeocercaHunter.js`). Una capa `api/` futura podría reunirlos.

### 4.3 Cobertura de tests

| Función | Test existente | Estado |
|---|---|---|
| `partesLima`, `duracionTexto`, `horasDecimal`, `codigoArea` | `tests/visitasDia.test.mjs` | Cubiertas; faltan casos de borde |
| `armarMatriz`, `clasificadorVisitas`, `segmentosPaso` | `tests/visitasDia.test.mjs` | Cubiertas |
| `recortarVisitasConSql` | `tests/observacionesFlota.test.mjs` (con `consultar` inyectado) | Cubierta |
| `filtrarVisitasPorRango`, `METRICAS` | Ninguno | **Sin cobertura** |
| Los 6 accesos a datos | Ninguno | **Sin cobertura**. Hoy no se puede inyectar un cliente falso sin tocar código o usar el modo de simulación de módulos de Node |

No se calcularon porcentajes de cobertura, porque no se ejecutó ninguna herramienta que los mida.

### 4.4 Riesgos

| Tipo | Riesgo |
|---|---|
| Comprobado | `FleetMap.jsx` importa 3 símbolos del módulo: mover `clasificadorVisitas`, `segmentosPaso` o `leerVisitasPasoDia` obliga a editar su import |
| Comprobado | `FleetTablaDiariaGeocercas.jsx` importa 11 símbolos y quedaría con imports de 3 o 4 orígenes |
| Comprobado | La política de no-wrappers exige cambiar todos los importadores de cada símbolo en el mismo paso |
| Potencial | Ruta del `import('./supabase')` dinámico al mover el bloque de datos |
| Requiere prueba en navegador | Reporte de geocercas, tabla diaria, capa de visitas de paso y exportaciones Excel |

---

## 5. Lo que se seguirá haciendo

Orden recomendado (cada paso exige autorización expresa y termina con `npm test`, `npm run build` y `git diff --check`):

| Fase | Objetivo | Qué se mueve | Archivos afectados | Depende de |
|---|---|---|---|---|
| **1C.4** | Tests de caracterización | Nada (solo tests nuevos) para `filtrarVisitasPorRango`, `METRICAS` y bordes de los helpers | `tests/` | Autorización para crear tests |
| **1C.5** | Helpers de tiempo a `shared/lib/` | `partesLima`, `duracionTexto`, `horasDecimal` | Nuevo archivo en `shared/lib/`, `agrotrackVisitasDia.js`, módulo de 1C.2, `FleetTablaDiariaGeocercas`, `FleetGeofenceReports`, `tests/visitasDia.test.mjs` | 1C.4 |
| **1C.6** | `codigoArea` a su destino | `codigoArea` | 13 importadores de producción y 1 test | 1C.5 (opcional) |
| **1C.7a** | Lógica pura sin el mapa | `METRICAS`, `armarMatriz`, `filtrarVisitasPorRango`, `recortarVisitasConSql`, `PAGINA` | `agrotrackVisitasDia.js`, `FleetTablaDiariaGeocercas`, `FleetGeofenceReports`, 2 tests | 1C.4 |
| **1C.7b** | Lógica pura del mapa | `clasificadorVisitas`, `segmentosPaso` | `FleetMap.jsx` (1 línea) y un test | 1C.7a y permiso para tocar `FleetMap.jsx` |
| **1C.8** | Acceso a datos | Los 6 accesos más los internos. El archivo original queda vacío y se elimina | `FleetTablaDiariaGeocercas`, `FleetGeofenceReports`, `FleetMap.jsx` | 1C.7a/b y decisión sobre cómo probar el acceso a datos |

Más adelante, fuera de la serie 1C, y según el plan de migración aprobado:

- **Fase 2A:** capa de repositorio que abstraiga las llamadas a Supabase de `HunterEstadoVivo.jsx` y `HunterReportesEquivalentes.jsx`.
- **Fase 2B:** caché de datos del servidor (TanStack Query).
- **Fase 3:** descomposición de `FleetMap.jsx` con una bandera de función. Es la de mayor riesgo y solo después de completar las anteriores.

### Decisiones pendientes del equipo

1. Destino de `codigoArea`: `entities/vehiculo/lib/` (recomendado) o `agrotrack-fleet/lib/`.
2. Autorizar tests nuevos (1C.4) y elegir cómo probar el acceso a datos: modo de simulación de módulos de Node (cambia el script `npm test`), inyección de cliente (toca código) o sin test.
3. Autorizar la edición de 1 línea en `FleetMap.jsx` en 1C.7b y en 1C.8.
4. Dónde vive `PAGINA`: exportada desde `lib/` e importada por `api/` (recomendado) o duplicada.
5. Publicar el commit `8ebc1bf` (push) antes de seguir.
6. Nombres definitivos de los archivos nuevos (por ejemplo `tiempoLima.js`).

### Pendientes abiertos

- Comprobar en el navegador que el botón de visitas de paso no se superpone con la leyenda de geocercas (resolución del conflicto de `MapaControles.jsx`).
- Retirar el paquete residual `@electric-sql/pglite` con `npm prune` cuando el equipo lo decida.
- Avisar al equipo de la reescritura del historial remoto del 12/12.
- Actualizar la línea base en la documentación: hoy es 393 pruebas y un chunk de 912,89 KB.
