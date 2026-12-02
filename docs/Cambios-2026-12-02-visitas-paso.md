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
- La RPC de la capa roja (`agrotrack_visitas_paso_dia`) exige ser miembro de
  la empresa (`onboarding_es_miembro`), igual que el resto de las RPC de flota:
  un usuario de otra empresa recibe 0 filas.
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

**Estado 02/12/2026 (madrugada):** los días 01–12 ya están clasificados con
el motor nuevo (alrededor de 45 % de sus visitas marcadas como paso). Los días
13–30 todavía tienen `de_paso = false`: el recálculo quedó **en pausa** durante
el alivio de la base (§7) y se reanuda con el mismo `pg_cron`.

Cómo se recalcula, y por qué así: un día completo tarda 35–90 s y el canal
HTTP del Management API se corta a ~100 s (error 524 de Cloudflare), así que
la corrida hecha por HTTP quedó a medias y encima chocó contra los propios
bloqueos de la tabla (`lock_timeout` en el DELETE). La tarea quedó programada
**dentro de la base** con `pg_cron` (`recalc-noviembre-paso`, cada 10 minutos
en el minuto 5 —para no chocar con el cron de visitas, que corre en el minuto
0—, **un día por corrida**): elige el día pendiente más antiguo, lo recalcula con
`agrotrack_visitas_dia_calcular_interno` y se desagenda sola cuando no queda
ninguno. Los SELECT de los usuarios no esperan por los DELETE (MVCC), así que
la pantalla sigue respondiendo.

Por qué 13–30 se quedaron atrás: el motor **viejo** ya había escrito su marca
de «día calculado» (`agrotrack_visitas_dia_estado`, 00:10–00:41 del 02/12), y
la agenda nueva los tomaba como hechos y los saltaba. La marca de corte del job
quedó en `08:15` (posterior a esas filas y anterior a su primera corrida), así
que ahora sí entran. No fue un problema de argumentos: `p_placa` tiene
`DEFAULT NULL`, por lo que la llamada de dos argumentos siempre fue válida.

Para ver el avance:

```sql
select dia, count(*) as visitas, count(*) filter (where de_paso) as paso
  from agrotrack_visitas_dia
 where empresa_id = '9ab3a922-…' and dia between '2026-11-01' and '2026-11-30'
 group by dia order by dia;
select status, start_time, end_time from cron.job_run_details
 order by start_time desc limit 5;
```

_(Los totales del mes se completan al terminar el recálculo.)_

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
- Aviso 2: «No se pudo cargar los grupos de unidades: AbortError: signal is
  aborted without reason» venía de reintentar con la misma señal AbortSignal ya
  abortada. Corregido en `src/lib/supabase.js` (cada reintento crea un
  AbortController nuevo) y desplegado: basta **recargar** la app (el service
  worker `autoUpdate` entrega el bundle nuevo en la siguiente visita) para que
  desaparezca.

## 7. Alivio de la base (02/12/2026, mañana)

La app llegó a tardar 20–28 s y PostgREST devolvía `503 PGRST002` («no puede
leer el esquema») de forma intermitente. No era falta de conexiones
(`max_connections = 60`, solo 13–16 en uso): la cola estaba en el pooler.

### Causa medida

Con `pg_stat_statements`, las dos consultas que se comían el CPU eran:

| Consulta | Tiempo | Llamadas |
|---|---:|---:|
| `agrotrack_estado_vivo_flota` | 9,6–9,7 s de media (tope 19,8 s) | 67–70 |
| `agrotrack_visitas_dia_cron` (día completo) | 120–125 s, con timeout | cada 10 min |

El resto (WAL de realtime, inserts de `cron.job_run_details`, `net.http_post`)
es carga de fondo: no explica la espera.

### Qué se hizo

1. Se apagó el `envivo` **pesado** que corría cada minuto (historial + visitas)
   y `agrotrack-visitas-dia` (recalculaba el día completo cada 10 min). En su
   lugar quedó `envivo-rapido` cada minuto, que solo toma la foto de Zonar.
2. Se reescribió `agrotrack_visitas_dia_cron` para procesar **solo lo
   pendiente**, placa por placa, con presupuesto de 100 s y candado por
   empresa (`scripts/agrotrack-visitas-dia-cron-20261202.sql`).
3. Se subió el `default_pool_size` del pooler (modo *transaction*) a 30.
4. Se reinició el proyecto: PostgREST se había quedado sin poder leer el
   esquema (PGRST002) aunque la base ya respondía.

### Después

| Medición | Antes | Después |
|---|---:|---:|
| SQL `select 1` | 15,5 s / error 544 | 0,8–1,2 s |
| REST `/rest/v1/` | error / 503 | 0,3–0,9 s |
| `agrotrack_estado_vivo_flota` (PostgREST) | 9,7 s de media, tope 19,8 s | **77 ms de media**, tope 0,6 s (59 llamadas) |
| `usuarios` (33 filas) | 27 s / 503 | 0,46 s |
| `agrotrack_periodo_flota` | timeout 45 s | 0,2–1,0 s |
| Conexiones | 13 de 60 (cola en pooler) | 13 de 60, sin cola |

### Cadencias vigentes

`envivo-rapido` cada minuto (ligero, sin historial); `envivo` cada 15 min;
`hunter-muestreo` y `hunter-envivo` cada 10 min; visitas cada 10 min (solo
pendientes); `hunter-recupera-dia` a las 11:30. Todas se pueden devolver a su
cadencia anterior con `cron.schedule` (el SQL de reversión está al final de
`alivio2.mjs` y en los comentarios del script del cron).

> El recálculo de noviembre 13–30 quedó en pausa mientras se confirmaba la
> estabilidad; se reanuda con el mismo `pg_cron` cuando la base siga estable.

## 8. Pendientes que este cambio no resuelve

- **Distritos y oficinas** siguen contando como visitas (`Pomalca`, `Saña`,
  `Pucalá`, `Estaciones`, `Oficinas…`). Se resolverá excluyéndolos del conteo,
  no redibujándolos.
- **Callejón y Cholocal** siguen pendientes de revisión manual.
- Un vehículo que cruza un distrito grande a 40 km/h durante 20 min se marca
  como paso solo si cumple el 70 % en movimiento; si no, se mantiene.
