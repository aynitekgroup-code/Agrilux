# Modularización de Agrilux: fases 1C.4 a 1C.7b — caracterización y extracción de lógica pura (2026-12-15)

Documento de seguimiento de las fases 1C.4 a 1C.7b de la modularización progresiva.

Estado funcional de referencia: rama `pruebas-local-lindher`; la implementación de 1C.7b queda pendiente de auditoría independiente.

---

## 1. Objetivo y propósito

La fase 1C.4 añade **tests de caracterización** a `src/lib/agrotrackVisitasDia.js`, el módulo auditado en las fases 1C.1 y 1C.3 que combina tres responsabilidades (helpers de tiempo, parser de etiqueta de unidad, lógica pura de visitas y acceso a datos) y no tenía cobertura para varios de sus símbolos públicos.

La fase 1C.5 extrae los tres helpers temporales independientes a `src/shared/lib/tiempoLima.js`, sin cambiar sus contratos ni el comportamiento del módulo de visitas.

Se identificaron como sin cobertura:

- `filtrarVisitasPorRango`
- `METRICAS`
- Casos de borde de `partesLima`, `duracionTexto`, `horasDecimal`, `codigoArea`, `clasificadorVisitas` y `segmentosPaso`

Reglas respetadas en ambas fases:

- **1C.4:** solo se tocaron `tests/visitasDia.test.mjs` y `tests/observacionesFlota.test.mjs`; no se modificó producción.
- **1C.5:** solo se tocaron los seis archivos autorizados para extraer los helpers y actualizar sus consumidores.
- Sin dependencias, configuración, Supabase, SQL, migraciones ni componentes fuera del alcance autorizado.
- No se modificaron `FleetMap.jsx`, `codigoArea`, `partesPeru` ni `textoDuracion`.

---

## 2. Cambios realizados

### 2.1 `tests/visitasDia.test.mjs`

**Imports:** se añaden `filtrarVisitasPorRango` y `METRICAS` a la lista de símbolos importados de `../src/lib/agrotrackVisitasDia.js`.

Nuevos tests:

| # | Test | Qué verifica |
|---|------|--------------|
| 1 | `partesLima conserva el cambio de año y rechaza texto inválido` | Año cambio (`2026-01-01T04:59:59Z` → `2025-12-31`) y entrada inválida devuelve vacíos. |
| 2 | `duracionTexto redondea, limita negativos y conserva su salida inválida actual` | `null`/`""` → `""`; `-1.5` → `00h:00m:00s`; `0.5` → `00h:00m:01s`; `"inválido"` → `NaNh:NaNm:NaNs`. |
| 3 | `horasDecimal convierte ceros y cadenas numéricas, sin normalizar texto inválido` | `null` → `0`; `"3599.9"` → `1`; `4800` → `1.33`; `"inválido"` → `NaN`. |
| 4 | `codigoArea conserva texto distinto a la placa y toma todo después de la primera barra` | `" BVO-945 "`, `" OTRA"` → `BVO-945`; `" A / B / C "`, `"A"` → `B / C`; `null` → `""`. |
| 5 | `filtrarVisitasPorRango incluye bordes y visitas abiertas, y excluye entradas inválidas` | **M12b**. Incluye visitas que terminan en el inicio, empiezan en el fin, están abiertas antes y dentro del rango; excluye abierta posterior al rango, entrada inválida y fuera del rango. Con inicio inválido devuelve todas las filas. |
| 6 | `METRICAS mantiene las cinco opciones y etiquetas visibles actuales` | Las 5 métricas con sus `id` y `label` inalterados. |
| 7 | `armarMatriz conserva columnas vacías y convierte métricas ausentes en cero` | Entrada `null` devuelve estructura vacía; geocerca vacía y métrica inexistente devuelven `0`. |
| 8 | `armarMatriz ordena por grupo o área y luego por placa` | Ordena por `(grupo || area || 'zzz')` y luego por `placa`. |
| 9 | `armarMatriz prioriza grupo sobre área al ordenar placas` | **M21b**. Una placa con `grupo` y `area` se ordena por grupo y conserva una sola fila con ambos metadatos. |
| 10 | `clasificadorVisitas normaliza placa, incluye extremos y exige de_paso booleano` | Placa con espacios se normaliza; extremos inclusivos; `de_paso` no booleano no se trata como paso. |
| 11 | `segmentosPaso no corta en el límite exacto y separa placas aunque mantengan la clase` | Hueco de 10 min no corta; cambio de placa sí corta aunque la clase sea igual. |

### 2.2 `tests/observacionesFlota.test.mjs`

Nuevos tests:

| # | Test | Qué verifica |
|---|------|--------------|
| 1 | `recortarVisitasConSql rechaza rangos inválidos antes de consultar` | Rango fin antes que inicio se rechaza sin llamar a la consulta inyectada (`0` llamadas). |
| 2 | `recortarVisitasConSql rechaza un rango de duración cero antes de consultar` | Inicio igual a fin se rechaza sin llamar a la consulta (`0` llamadas). |
| 3 | `recortarVisitasConSql agrupa geocercas de la misma placa y conserva sus metadatos` | Una sola llamada con `placa` y `metadatos.size = 2`; filas devueltas con geocerca, unidad y `continua_dia_anterior` correctos. |

### 2.3 Resumen de archivos tocados

| Archivo | Tipo | Cambio |
|---|---|---|
| `tests/visitasDia.test.mjs` | prueba | 11 tests nuevos + 2 imports nuevos |
| `tests/observacionesFlota.test.mjs` | prueba | 3 tests nuevos |

Producción: **0 archivos modificados**.

---

## 3. Fase 1C.5: extracción de helpers de tiempo

### 3.1 Implementación

El commit `db2dc6f` crea `src/shared/lib/tiempoLima.js` con exportaciones nombradas de `partesLima`, `duracionTexto` y `horasDecimal`. Los tres cuerpos se copiaron literalmente desde `src/lib/agrotrackVisitasDia.js`; el nuevo módulo no importa dependencias.

`agrotrackVisitasDia.js` elimina las tres implementaciones y conserva solo el import de `partesLima` para `recortarVisitasConSql`. Se actualizaron los imports en estos consumidores:

| Archivo | Cambio |
|---|---|
| `src/features/agrotrack-geofences/lib/agrotrackReportesGeocercaHunterPuro.js` | `partesLima` desde `shared`; `codigoArea` permanece en `agrotrackVisitasDia.js`. |
| `src/components/gestion/fleet/FleetTablaDiariaGeocercas.jsx` | Los tres helpers desde `shared`; las funciones restantes permanecen en `agrotrackVisitasDia.js`. |
| `src/components/gestion/fleet/FleetGeofenceReports.jsx` | `partesLima` desde `shared`. |
| `tests/visitasDia.test.mjs` | Los tres helpers desde `shared`, sin cambiar aserciones. |

No quedaron exportaciones duplicadas ni consumidores que importen esos tres helpers desde `agrotrackVisitasDia.js`. El módulo compartido no importa otros módulos, por lo que no introduce ciclos.

### 3.2 Equivalencia mecánica

La comparación se hizo contra las implementaciones de `b90e01c`, obtenidas con Git sin modificar el repositorio:

| Función | Hash SHA-256 del cuerpo extraído |
|---|---|
| `partesLima` | `679582a91da3` |
| `duracionTexto` | `dc6897d64925` |
| `horasDecimal` | `cf39d8333808` |

Los cuerpos coinciden byte a byte. Además, 22 casos representativos coincidieron exactamente con la implementación anterior bajo `TZ=UTC` y `TZ=Asia/Tokyo`: ISO con zona, offset y sin zona, cambio de día/año, fecha inválida, `null`, `Date`, valores nulos, negativos, decimales, más de 24 horas y texto inválido.

---

## 4. Validaciones

| Comando | Resultado |
|---------|-----------|
| 1C.4 — `npm test` | **407 / 407** aprobados, 0 fallidos |
| 1C.4 — `npm run build` | correcto (vite v6.4.5, 2611 módulos, build en ~13 s) |
| 1C.5 — `npm test` | **407 / 407** aprobados, 0 fallidos |
| 1C.5 — `npm run build` | correcto (vite v6.4.5, 2612 módulos, build en 11,57 s) |
| 1C.6 — `npm test` | **407 / 407** aprobados, 0 fallidos |
| 1C.6 — `npm run build` | correcto (vite v6.4.5, 2613 módulos, build en 11,46 s) |
| 1C.7a — `npm test` | **407 / 407** aprobados, 0 fallidos |
| 1C.7a — `npm run build` | correcto |
| 1C.7a.1 — pruebas específicas | `divisiones` 3/3, `visitasDia` 20/20, `observacionesFlota` 20/20 y `hunterReportesGeocerca` 10/10 aprobados |
| 1C.7a.1 — `npm test` | **407 / 407** aprobados, 0 fallidos |
| 1C.7a.1 — `npm run build` | correcto; chunk `AgroTrackPomalcaPage` en 920,28 KB, sin variación atribuible a la migración |
| 1C.7b — `tests/visitasDia.test.mjs` | **23 / 23** aprobados |
| 1C.7b — `npm test` | **410 / 410** aprobados, 0 fallidos |
| 1C.7b — `npm run build` | correcto; chunk `AgroTrackPomalcaPage` en 920,28 KB (250,98 KB gzip), sin variación |
| 1C.7b — comparación diferencial | 66 casos deterministas, 0 diferencias bajo `TZ=UTC`, `TZ=America/Lima` y `TZ=Asia/Tokyo` |
| `deno check supabase/functions/envivo/index.ts` | correcto |
| `deno lint supabase/functions/envivo/index.ts` | correcto |
| `git diff --check` | sin advertencias de whitespace en todas las fases |

La línea base quedó en 407 pruebas hasta 1C.7a.1. La fase 1C.7b añade tres caracterizaciones y eleva la suite a 410 pruebas. El chunk `AgroTrackPomalcaPage` se mantiene en 920,28 KB; no se atribuyen cambios de rendimiento o tamaño a las extracciones sin una medición específica.

---

## 5. Detalle de M12b y M21b

**M12b** (`filtrarVisitasPorRango incluye bordes y visitas abiertas...`):

- `abierta` (entrada `08:00`, salida `null`) → incluida (abierta antes del rango).
- `abierta-dentro` (entrada `09:30`, salida `null`) → incluida (abierta dentro del rango).
- `abierta-despues` (entrada `10:00:01`, salida `null`) → excluida (entrada posterior al fin).
- `termina-en-inicio` y `empieza-en-fin` → incluidas (bordes inclusivos).
- `invalida` → excluida (entrada no parseable).
- `fuera` → excluida (sale antes del inicio).

**M21b** (`armarMatriz prioriza grupo sobre área al ordenar placas`):

- `GRUPO-ZETA` (`grupo: Zeta`, `area: Alfa`) y `GRUPO-BETA` (`grupo: Beta`, `area: Omega`).
- Resultado esperado: `GRUPO-BETA` primero, luego `GRUPO-ZETA`. Cada placa genera una fila con su grupo y área respetados.

---

## 6. Fase 1C.6: extracción de `codigoArea`

### 6.1 Implementación

El commit `a9a138a` está commiteado. La fase 1C.6 extrae `codigoArea` de `src/lib/agrotrackVisitasDia.js` a `src/entities/vehiculo/lib/codigoArea.js` sin cambiar su comportamiento.

- El cuerpo se copió literalmente (comentario, firma, parámetros, lógica de retorno).
- Se eliminó la definición del módulo original en `agrotrackVisitasDia.js` sin crear reexportación ni wrapper.
- Se actualizaron los 13 consumidores de producción y el test para importar desde `entities/vehiculo/lib/codigoArea.js`.

### 6.2 Equivalencia mecánica

Referencia obtenida con `git show HEAD:src/lib/agrotrackVisitasDia.js` en `/tmp/opencode/agrotrackVisitasDia.1C6-original.js`.
- Comentario, firma y cuerpo: idénticos byte a byte.
- SHA-256 del cuerpo: `c8ec24b53537b8d41a71eeebf71c968d70e6e825ef3032faff464230680088d4`.
- Prueba diferencial: 146 casos (bordes de Kiro + 128 generados con semilla fija) pasaron bajo `TZ=UTC`.

### 6.3 Archivos de 1C.6

| Archivo | Cambio |
|---|---|
| `src/entities/vehiculo/lib/codigoArea.js` | Nuevo archivo, función `codigoArea` extraída |
| `src/lib/agrotrackVisitasDia.js` | Eliminada definición de `codigoArea` |
| `src/modules/gestion/ReportesPage.jsx` | Import desde `entities/vehiculo/lib/codigoArea` |
| `src/features/agrotrack-geofences/lib/agrotrackReportesGeocercaHunterPuro.js` | Import desde `entities/vehiculo/lib/codigoArea` |
| `src/components/gestion/fleet/FleetKilometrosDiarios.jsx` | Import desde `entities/vehiculo/lib/codigoArea` |
| `src/components/gestion/fleet/FleetReports.jsx` | Import desde `entities/vehiculo/lib/codigoArea` |
| `src/components/gestion/fleet/FleetEventsSummary.jsx` | Import desde `entities/vehiculo/lib/codigoArea` |
| `src/components/gestion/fleet/FleetUnitStatus.jsx` | Import desde `entities/vehiculo/lib/codigoArea` |
| `src/components/gestion/fleet/FleetSinReportar.jsx` | Import desde `entities/vehiculo/lib/codigoArea` |
| `src/components/gestion/fleet/FleetGeofenceStatus.jsx` | Import desde `entities/vehiculo/lib/codigoArea` |
| `src/components/gestion/fleet/FleetTablaDiariaGeocercas.jsx` | Import desde `entities/vehiculo/lib/codigoArea` |
| `src/components/gestion/fleet/FleetGeofenceReports.jsx` | Import desde `entities/vehiculo/lib/codigoArea` |
| `src/lib/exportExcel.js` | Import desde `entities/vehiculo/lib/codigoArea` |
| `src/lib/exportExcelReportes.js` | Import desde `entities/vehiculo/lib/codigoArea` |
| `src/lib/zonarVelocidades.js` | Import desde `entities/vehiculo/lib/codigoArea` |
| `tests/visitasDia.test.mjs` | Import desde `entities/vehiculo/lib/codigoArea` |

---

## 7. Corrección de tests Envivo (compatibilidad Deno)

### 7.1 Problema

El simulador de `tests/envivoPresupuesto.test.mjs` solo aceptaba imports que comenzaban con `npm:`. La función Edge `supabase/functions/envivo/index.ts` importa `@supabase/supabase-js` (alias válido resuelto por `supabase/functions/deno.json` a `npm:@supabase/supabase-js@2`). El test fallaba al rechazar el import antes de ejecutar el handler.

### 7.2 Solución

Modificado únicamente `tests/envivoPresupuesto.test.mjs`:
- Lee el import map de `supabase/functions/deno.json` y valida que `@supabase/supabase-js` → `npm:@supabase/supabase-js@2`.
- El mock acepta solo el alias `@supabase/supabase-js` o su destino exacto; otros imports siguen fallando explícitamente.
- No se modificó producción, `deno.json` ni `deno.lock`.

---

## 8. Fase 1C.7a: extracción de rango y matriz de geocercas

El commit `9c14ac7` extrae lógica pura de `src/lib/agrotrackVisitasDia.js` hacia `src/features/agrotrack-geofences/lib/` sin alterar los contratos públicos:

| Archivo | Cambio |
|---|---|
| `src/features/agrotrack-geofences/lib/visitasRango.js` | Nuevo módulo con `filtrarVisitasPorRango`. |
| `src/features/agrotrack-geofences/lib/matrizGeocercas.js` | Nuevo módulo con `METRICAS` y `armarMatriz`. |
| `src/lib/agrotrackVisitasDia.js` | Elimina las implementaciones extraídas y conserva las responsabilidades de consulta y recorte SQL. |
| `src/components/gestion/fleet/FleetTablaDiariaGeocercas.jsx` | Importa la lógica de rango y matriz desde el feature. |
| `src/components/gestion/fleet/FleetGeofenceReports.jsx` | Importa la matriz desde el feature. |
| `tests/visitasDia.test.mjs` | Importa los símbolos extraídos desde sus nuevos módulos. |

La extracción conservó los cuerpos funcionales y no introdujo dependencias entre features. El commit modificó seis archivos, con 94 inserciones y 94 eliminaciones.

---

## 9. Fase 1C.7a.1: `agrotrackDivisiones` en la entidad geocerca

El commit `2ee389b` mueve `src/lib/agrotrackDivisiones.js` a `src/entities/geocerca/lib/agrotrackDivisiones.js` mediante un renombrado reconocido por Git. El único cambio dentro del módulo es el comentario de cabecera con su nueva ruta; se preservan los cinco exports:

- `DIVISIONES_RESALTADAS`
- `normalizarDivision`
- `nombreDivision`
- `agruparPorDivision`
- `aplanarGrupos`

Se actualizaron los seis consumidores autorizados:

| Archivo | Nueva dependencia |
|---|---|
| `src/features/agrotrack-geofences/lib/matrizGeocercas.js` | `entities/geocerca/lib/agrotrackDivisiones.js` |
| `src/components/gestion/fleet/FleetGeofenceReports.jsx` | `entities/geocerca/lib/agrotrackDivisiones` |
| `src/lib/agrotrackVisitasDia.js` | `entities/geocerca/lib/agrotrackDivisiones.js` |
| `src/lib/exportExcel.js` | `entities/geocerca/lib/agrotrackDivisiones` |
| `src/lib/exportExcelReportes.js` | `entities/geocerca/lib/agrotrackDivisiones` |
| `tests/divisiones.test.mjs` | `src/entities/geocerca/lib/agrotrackDivisiones.js` |

La auditoría independiente confirmó la equivalencia funcional, la ausencia de referencias a la ruta antigua, la ausencia de ciclos y un `git diff --check` limpio. El commit contiene siete archivos: el renombrado y seis actualizaciones de imports.

---

## 10. Fase 1C.7b: extracción de clasificación y segmentos de paso

La fase mueve `clasificadorVisitas` y `segmentosPaso` de `src/lib/agrotrackVisitasDia.js` a `src/features/agrotrack-geofences/lib/clasificacionPaso.js`. El nuevo módulo conserva `CLASES_PASO` como constante privada, con las clases `paso`, `trabajo` y `fuera`.

| Archivo | Cambio |
|---|---|
| `src/features/agrotrack-geofences/lib/clasificacionPaso.js` | Nuevo módulo con las dos funciones y su constante privada. |
| `src/lib/agrotrackVisitasDia.js` | Elimina únicamente la constante y las dos implementaciones extraídas; conserva lecturas, recorte SQL, `PAGINA` y `MAX_PAGINAS`. |
| `src/components/gestion/fleet/FleetMap.jsx` | Mantiene `leerVisitasPasoDia` desde `agrotrackVisitasDia`; importa solo las dos funciones extraídas desde el feature. |
| `tests/visitasDia.test.mjs` | Cambia el origen del import y añade tres pruebas de caracterización. |

Los cuerpos de constante y funciones se conservaron byte a byte respecto a `HEAD` antes de la extracción (SHA-256 `720f3f772008f37328730e7bb32f757e9e8c6273d7c768182543193bf7ed10a2`). No hay reexports, wrappers ni dependencias entre features.

Las pruebas añadidas cubren:

- Arreglo vacío de puntos.
- Punto sin clase entre dos puntos de la misma clase, que cierra el segmento y deja al punto como referencia temporal.
- `corteMs` personalizado, conservando que solo un hueco estrictamente mayor al límite inicia otro segmento.

La comparación diferencial ejecutó 16 consultas de clasificación y 6 escenarios de segmentación por cada zona horaria: `UTC`, `America/Lima` y `Asia/Tokyo`. Los 66 resultados coincidieron exactamente con la implementación de `HEAD` y no se encontraron diferencias.

---

## 11. Lo que sigue (fases 1C.7 en adelante)

Según el plan de `docs/Modularizacion-2026-12-14-fases-1A-a-1C3.md`:

| Fase | Objetivo | Depende de |
|------|----------|------------|
| 1C.7a | Extraer `METRICAS`, `armarMatriz` y `filtrarVisitasPorRango` | Completada en `9c14ac7` |
| 1C.7a.1 | Mover `agrotrackDivisiones` a la entidad geocerca | Completada en `2ee389b` |
| 1C.7b | Mover `clasificadorVisitas` y `segmentosPaso` | Implementada; pendiente de auditoría independiente |
| 1C.8 | Acceso a datos (los 6 accesos + internos) | 1C.7a/b y autorización expresa |

Cada fase requiere autorización expresa y termina con `npm test`, `npm run build` y `git diff --check`.

---

## 12. Pendientes abiertos

- Ejecutar la auditoría independiente de 1C.7b y comprobar en el navegador la capa de pasos del mapa junto con la tabla diaria y los reportes de geocercas.
- Publicar los commits de 1C.4 a 1C.7b y la corrección Envivo en `origin/pruebas-local-lindher` cuando el equipo lo autorice.
