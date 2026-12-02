# Cambios 02/12/2026 — Visitas de paso (tránsito) sin tocar geocercas

**Estado:** desplegado en producción el 02/12/2026. No se modificó ninguna
geometría y no se borró ninguna visita: las de tránsito quedan marcadas
(`de_paso = true`) y los reportes las excluyen por defecto.

## 1. Por qué se cambia el cálculo y no el polígono

El 01/12/2026 se intentó recortar la franja de vía de 11 geocercas. Carlos lo
revisó en el mapa de Agrilux y lo rechazó con razón: la franja recortada era de
unos 100 m, no los ~20 m de una vía real, y **esa área es área que las máquinas
trabajan**. Las 11 geocercas se restauraron desde el respaldo (178/178
idénticas) y el script de recorte quedó marcado **NO EJECUTAR**
(`docs/Cambios-2026-12-01-geocercas.md`).

Su regla quedó como criterio de diseño:

> Los caminos son fijos (unos 20 m) y ya están definidos; los campos cambian.
> El ruido de visitas se corrige en el cálculo, no recortando el lote.

Por eso esta versión **no toca ni un vértice**. Lo que hace es medir cómo se
movió la unidad dentro del polígono y separar el trabajo del simple tránsito.

## 2. Criterio de «visita de paso»

Una visita se marca `de_paso` cuando se cumplen las dos condiciones:

1. **velocidad promedio ≥ 20 km/h** en las posiciones dentro del polígono, y
2. **≥ 70 % de la visita en movimiento** (tramos con velocidad > 5 km/h).

No se marca nada si la unidad no reportó velocidad (`de_paso = false`): falta
de dato no es evidencia de tránsito.

### Evidencia (16–20/11/2026, 14 541 visitas)

| Duración | Visitas | Vel. promedio | ≥ 20 km/h | % |
|---|---:|---:|---:|---:|
| < 1 min | 1 866 | 25,5 km/h | 815 | 43,7 % |
| 1–3 min | 7 249 | 39,0 km/h | 5 112 | 70,5 % |
| 3–10 min | 3 288 | 22,4 km/h | 1 260 | 38,3 % |
| > 10 min | 2 138 | 7,8 km/h | 102 | 4,8 % |

Las visitas largas de trabajo casi nunca promedian 20 km/h; las cortas de
carretera sí. La regla marca **7 114 visitas (48,9 %)** y solo **268 h de
2 859 (9,4 %)**: lo que se quita es tránsito, no labor.

## 3. Implementación

- `agrotrack_visitas_geocerca_calc` devuelve, por visita, `velocidad_promedio_kmh`,
  `velocidad_max_kmh`, `puntos_velocidad` y `de_paso`.
- `agrotrack_visitas_dia` guarda esas columnas. La fila **no se borra**.
- Lecturas que excluyen las de paso por defecto:
  - `agrotrack_visitas_dia_flota` (Visitas / Visitas por geocerca / Tabla diaria)
  - `agrotrack_tabla_geocercas_dia` (Tiempo en cada lote)
  - `agrotrack_lotes_desde_visitas` (Tiempo en cada lote, días completos)
  - `agrotrack_permanencias_lote_excel` (Excel de permanencias)
  - `agrotrack_visitas_rango_flota` (detalle con hora)
- Para auditar: `p_incluir_paso = true` en las dos primeras RPC, o
  `select * from agrotrack_v_horas_maquina_dia` (columnas `visitas_paso` y
  `horas_paso`).
- Script reproducible: `scripts/agrotrack-visitas-paso-20261202.sql`
  (idempotente; probado con `BEGIN … ROLLBACK` antes de aplicar).

## 4. Reversión

Sin pérdida de datos:

```sql
-- Volver a contar todo (las filas siguen ahí):
update public.agrotrack_visitas_dia set de_paso = false;
```

O, para volver al criterio anterior sin tocar la tabla, llamar a las RPC con
`p_incluir_paso => true`.

## 5. Resultados (noviembre, 1–30)

_(Se completan cuando termina el recálculo con la geometría original y la
clasificación nueva.)_

## 6. Dónde verlo en Agrilux

- **Mapa de flota → Localizador de unidades**: abajo a la izquierda, sobre la
  leyenda de geocercas, el botón **«Visitas de paso»** (rojo). Al activarlo se
  pintan los recorridos del día: **rojo** = tránsito que ya no cuenta como
  trabajo; **verde** = recorrido que sí es trabajo. El botón resume cuántas
  visitas del día son tránsito y cuántas horas de trabajo quedan.
- **Geocercas → Visitas (detalle)**: las filas marcadas de_paso salen con
  fondo rojo y un punto rojo junto al nombre de la geocerca, con la explicación
  al pie. Los resúmenes y el Excel siguen excluyéndolas.
- La capa es solo lectura (public.agrotrack_visitas_paso_dia, un día a la
  vez) y no altera el encuadre del mapa ni los estilos existentes.
- Aviso: el mapa de flota también se quedó sin unidades con
  «No se pudo leer el periodo: La consulta excedió 15 s» mientras se recalculan
  visitas. Se corrigió en `scripts/agrotrack-periodo-flota-rapido-20261202.sql`
  (periodo por índice, `registros` = 0 = sin dato) y con reintentos en
  `src/lib/supabase.js` para 524/544/503.

## 7. Pendientes que este cambio no resuelve

- **Distritos y oficinas** siguen contando como visitas (`Pomalca`, `Saña`,
  `Pucalá`, `Estaciones`, `Oficinas…`). Se resolverá excluyéndolos del conteo,
  no redibujándolos.
- **Callejón y Cholocal** siguen pendientes de revisión manual.
- Un vehículo que cruza un distrito grande a 40 km/h durante 20 min se marca
  como paso solo si cumple el 70 % en movimiento; si no, se mantiene.
