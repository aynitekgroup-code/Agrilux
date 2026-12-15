# Modularización de Agrilux: fase 1C.4 — tests de caracterización (2026-12-15)

Documento de seguimiento de la fase 1C.4 de la modularización progresiva.

Estado de referencia: rama `pruebas-local-lindher`, commit `b130009` (`doc modularizacion`).
Rama adelantada 2 commits respecto a `origin/pruebas-local-lindher`.

---

## 1. Objetivo y propósito

La fase 1C.4 consiste en añadir **tests de caracterización** a `src/lib/agrotrackVisitasDia.js`, el módulo auditado en las fases 1C.1 y 1C.3 que combina tres responsabilidades (helpers de tiempo, parser de etiqueta de unidad, lógica pura de visitas y acceso a datos) y no tenía cobertura para varios de sus símbolos públicos.

Se identificaron como sin cobertura:

- `filtrarVisitasPorRango`
- `METRICAS`
- Casos de borde de `partesLima`, `duracionTexto`, `horasDecimal`, `codigoArea`, `clasificadorVisitas` y `segmentosPaso`

Reglas respetadas en esta fase:

- **Solo se tocaron archivos de pruebas**: `tests/visitasDia.test.mjs` y `tests/observacionesFlota.test.mjs`.
- **Sin modificar producción**, dependencias, configuración, Supabase, SQL, migraciones ni componentes.
- Sin commit ni push durante la fase; se requiere autorización expresa para publicar.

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

## 3. Validaciones

| Comando | Resultado |
|---------|-----------|
| `npm test` | **407 / 407** aprobados, 0 fallidos |
| `npm run build` | correcto (vite v6.4.5, 2611 módulos, build en ~13 s) |
| `git diff --check` | sin advertencias de whitespace |
| Archivos distintos | solo `tests/visitasDia.test.mjs` y `tests/observacionesFlota.test.mjs` |

El total de pruebas subió de 406 a 407 (+1 neto tras añadir 16 tests nuevos y ajustar el esperado de M12b/M21b sin eliminar ninguno previo).

---

## 4. Detalle de M12b y M21b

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

## 5. Lo que sigue (fases 1C.5 en adelante)

Según el plan de `docs/Modularizacion-2026-12-14-fases-1A-a-1C3.md`:

| Fase | Objetivo | Depende de |
|------|----------|------------|
| 1C.5 | Mover `partesLima`, `duracionTexto`, `horasDecimal` a `src/shared/lib/` | 1C.4 |
| 1C.6 | Mover `codigoArea` a su destino (`entities/vehiculo/lib/` o `agrotrack-fleet/lib/`) | 1C.5 (opcional) |
| 1C.7a | Mover lógica pura sin el mapa (`METRICAS`, `armarMatriz`, `filtrarVisitasPorRango`, `recortarVisitasConSql`, `PAGINA`) | 1C.4 |
| 1C.7b | Mover lógica pura del mapa (`clasificadorVisitas`, `segmentosPaso`) | 1C.7a y permiso para tocar `FleetMap.jsx` |
| 1C.8 | Acceso a datos (los 6 accesos + internos) | 1C.7a/b |

Cada fase requiere autorización expresa y termina con `npm test`, `npm run build` y `git diff --check`.

---

## 6. Pendientes abiertos de esta fase

- Publicar el commit de esta fase en el remoto (`origin/pruebas-local-lindher`) cuando el equipo lo autorice.
- Mantener actualizada la línea base de pruebas (ahora 407).
