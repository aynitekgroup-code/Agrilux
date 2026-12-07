# Geocercas Hunter 360: paridad funcional y cobertura medida

**Fecha:** 06/12/2026. **Alcance:** proyecto Supabase `rtznwwggggjcjfjzqsax`
(producción `https://www.vitalfarmbright.store`). No se modificaron datos,
RLS ni la migración Sentinel.

## 1. RPC desplegadas en producción

Se ejecutó completo `scripts/agrotrack-hunter-geocercas-reportes.sql`. Las
cuatro funciones leen únicamente `agrotrack_hunter_posiciones` y
`agrotrack_geocercas_subdiv`; no escriben ni descargan del portal Hunter.

| RPC | Filas de prueba (05/12) | Tiempo aproximado |
|---|---:|---:|
| `agrotrack_hunter_eventos_geocerca_flota` | 96 grupos | < 1 s |
| `agrotrack_hunter_lotes_flota` | 96 lotes | 1,4 s |
| `agrotrack_hunter_visitas_geocerca_flota` | 872 visitas | 4,9 s |
| `agrotrack_hunter_periodo` | 1 fila | < 1 s |

La prueba se hizo con un usuario administrador real de Pomalca
(`onboarding_es_miembro` válido) y el día cerrado 05/12/2026 en hora Perú.

## 2. Verificación en la interfaz

Ruta: **Geocercas → Entradas y salidas → proveedor Hunter 360 → Calcular
reporte**. La consulta no se ejecuta hasta pulsar el botón; cambiar de módulo
vuelve a pedir confirmación.

Resultados del 05/12/2026:

- **Entradas y salidas:** 1.171 entradas, 1.118 salidas, 54 unidades. La
  consulta SQL directa devolvió exactamente los mismos tres totales.
- **Tiempo en cada lote:** 79 lotes con actividad; 1.406 h 28 min dentro de
  geocercas. El total coincide con el de visitas.
- **Visitas por geocerca:** 872 visitas; 1.406 h 28 min; 26 h 57 min en
  apagado, 319 h 45 min en ralentí, 76 h 38 min viajando y **983 h 08 min sin
  reporte** (69,9 % del tiempo dentro de geocerca).
- **Catálogo de geocercas y rutas:** renderiza el mismo esquema modular que
  Zonar para ambos proveedores.
- **Detalle por unidad:** al elegirlo solo aparece el aviso «La consulta a
  Hunter se ejecuta únicamente al solicitarla» y el botón «Calcular reporte».
  No se consulta el portal hasta pulsarlo.

Corrección aplicada durante la verificación: en la tabla dinámica de lotes,
las divisiones y los totales mostraban `0.0 km` y `0 puntos` cuando Hunter no
los informa. Ahora muestran **«Sin dato»** y **«—»**, igual que las filas
individuales. No se inventan kilómetros ni puntos.

## 3. Cobertura oficial Hunter (auditoría por unidad)

Consulta de solo lectura sobre `agrotrack_hunter_posiciones`,
`agrotrack_hunter_reportes` y `agrotrack_hunter_estado_vivo`:

| Día | Sin resumen guardado | Resumen y puntos | Duración cero |
|---|---:|---:|---:|
| 04/12/2026 | 60 de 80 | 16 | 4 |
| 05/12/2026 | **80 de 80** | 0 | 0 |

El 05/12 existen 10.539 posiciones de 68 equipos, pero **ningún resumen
oficial**. Por eso los reportes de geocercas se calculan con posiciones y no
con el cierre del proveedor. El 04/12 solo 20 unidades tienen resumen.

Tras la prueba de recuperación del 06/12, el 04/12 pasó a **25 unidades con
resumen** (5 recuperadas, 10.503 posiciones guardadas y 0 fallos). El 05/12
sigue en 0 porque no se ejecutó su recuperación manual.

## 4. Eventos resumidos (Stop / Idle / Drive) de Hunter

El resumen original de Hunter trae `detenido`, `ralenti`, `movimiento` y
`total`. La equivalencia que se muestra es:

- **Stop** = `detenido − ralentí`
- **Idle** = `ralentí`
- **Drive** = `movimiento`

No es una estimación por posiciones: son campos del resumen guardado. Antes de
mostrar la fila se comprueba que `detenido + movimiento = total` (±2 s); si no
cuadra o falta un campo, la fila muestra «—» en lugar de repartir el tiempo.

Verificado en producción (build `AgroTrackPomalcaPage-BMlcSpkh.js`) con el día
cerrado **04/12/2026**: 20 filas, 16 con métricas y 4 con duración cero
mostradas como «—». Ejemplo: `BYQ-745` → Stop 13:37:19, Idle 06:57:43,
Drive 03:24:57, Total 23:59:59.

## 5. Comparación oficial Hunter vs cálculo por posiciones

Para el mismo 04/12 se calculó Stop/Idle/Drive desde
`agrotrack_hunter_posiciones` (apagado = ignición falsa; ralentí = encendida y
≤ 5 km/h; viaje = encendida y > 5 km/h; tramos > 600 s descartados) y se
comparó unidad por unidad con el resumen oficial de Hunter:

| Métrica | Resultado |
|---|---|
| Unidades comparables | 16 |
| Cobertura de posiciones | mín. 2,5 % · prom. 47,8 % · máx. 89,8 % del día |
| Stop dentro del 5 % | **0 de 16** |
| Idle dentro del 5 % | 6 de 16 |
| Drive dentro del 5 % | 1 de 16 |
| Stop con diferencia > 50 % | **16 de 16** |

Ejemplo: `A9U-906` tiene Stop oficial 69.043 s y calculado 473 s; `BTW-786`
tiene Drive oficial 15.742 s y calculado 13.201 s. La diferencia se explica
principalmente por las posiciones ausentes (huecos > 10 min), no por el orden
de los estados. Con esta cobertura **no se puede afirmar paridad ni prometer
un margen del 5 %**.

Estas cifras corresponden a las 16 unidades que tenían resumen y puntos antes
de recuperar el 06/12. Con la RPC de auditoría y las 5 unidades recuperadas,
el mismo 04/12 deja **21 comparables** y los resultados empeoran, no mejoran
(ver §8): 0 de 21 con diferencia agregada ≤ 5 % y 21 de 21 con algún estado
por encima del 50 %.

## 6. Hunter y Zonar no comparten unidades

`agrotrack_hunter_estado_vivo` tiene 80 unidades y `zonar_eventos_oficiales`
41 placas (días 02–05/12); la intersección de identificadores es **0**. Por eso
no existe una comparación Hunter contra Zonar máquina por máquina: la
comparación verificable es, dentro de cada proveedor, **cierre oficial vs
cálculo propio**. Cualquier tabla que enfrente ambos proveedores por placa
estaría inventando una correspondencia que los datos no tienen.

## 7. Qué falta para declarar paridad

1. Completar la recuperación de los días ya pasados (el 05/12 sigue sin
   resumen) y verificar los primeros días del cron nuevo, que ya apunta a
   `hunter-recupera-dia` con 20 lotes de 5 unidades entre 11:30 y 11:49 UTC
   (ver `docs/pomalca-despliegue-pendiente.md`).
2. Elevar la cobertura de posiciones antes de comparar estados: el 05/12 hubo
   2.615 intervalos de más de 10 min (46 %).
3. Comparar el resumen Hunter con una exportación privada del portal,
   incluyendo un día con más de 1.000 puntos.
4. Repetir la comparación oficial vs calculado en varios días cerrados y
   publicar el margen medido, no uno supuesto.

## 8. Auditoría Hunter en la interfaz

Nuevo reporte **Hunter 360 → Auditoría de cálculo GPS vs Hunter**, con la misma
estructura que la auditoría de Zonar. Se apoya en
`scripts/agrotrack-hunter-auditoria.sql`, ejecutado en producción el 06/12/2026:

- `agrotrack_hunter_hms(texto)` convierte `"20h 35m 2s"` a segundos.
- `agrotrack_hunter_auditoria_flota(empresa, día, equipo)` devuelve, por
  unidad: oficial (Stop = detenido − ralentí), calculado por posiciones,
  cobertura, huecos y dos banderas (`tiene_resumen`, `resumen_valido`).

Solo lee `agrotrack_hunter_posiciones`, `agrotrack_hunter_reportes` y
`agrotrack_hunter_estado_vivo`; no inicia sesión en el portal. El cálculo se
ejecuta únicamente al pulsar **«Calcular reporte»**.

Pruebas reales (hora Perú):

| Día | Unidades | Resumen guardado | Resumen válido | Con tramos ≤10 min | Cobertura promedio* |
|---|---:|---:|---:|---:|---:|
| 04/12/2026 | 80 | 25 | 21 (4 de duración cero) | 66 | 51,2 % |
| 05/12/2026 | 80 | 0 | 0 | 66 | 23,4 % |

\* Promedio sobre las unidades con al menos dos puntos. El 05/12 tiene 10.539
posiciones de 68 equipos y ningún resumen oficial.

Resultado del 04/12 en las 21 unidades comparables: **0 con diferencia
agregada del día ≤ 5 %**, **21 con algún estado por encima del 50 %**;
Stop dentro del 5 % en 0, Idle en 6 y Drive en 0. La brecha sigue siendo la
cobertura, no la fórmula: los huecos de más de 10 min no se reparten.
Una unidad sin ningún tramo de 10 min o menos muestra «—» en la columna
calculada, nunca `00:00:00`, porque no hubo intervalo que acreditar. La
cobertura promedio de la tabla se calcula sobre las unidades con al menos dos
puntos, no sobre las 80.

## 9. Límites que deben mostrarse al usuario

- Una geocerca se asigna por prioridad lote > oficina > distrito; si dos
  polígonos se solapan, el reporte no muestra ambos.
- Los tramos de más de 600 s se cortan; un hueco no se interpola.
- Las visitas que cruzan medianoche no se fusionan.
- Hunter no informa km, puntos ni velocidad máxima en el pivote de lotes.
- «Sin salida confirmada» significa que no se observó el cruce de salida antes
  del corte, no que la unidad siguiera dentro.
- La cobertura de posiciones del 05/12 tiene huecos: 2.615 intervalos de más
  de 10 min (46 %), promedio 1.010 s y máximo 12.531 s. Esa falta de señal se
  muestra como «Sin reporte», nunca como trabajo.
- **Status de maquinaria** no es un cálculo: lee la última posición ya
  guardada en `agrotrack_hunter_estado_vivo` (tabla pequeña) y se refresca sola
  cada minuto sin consultar el portal. Los reportes que sí calculan (eventos,
  actividad, kilómetros, geocercas, detalle y auditoría) esperan a
  «Calcular reporte».
- La auditoría Hunter no compara contra Zonar: no existe mapeo entre
  `equipo_id` y placa. Su comparación es, dentro de Hunter, resumen oficial
  frente a cálculo propio.

## 10. Paridad de controles en actividad Hunter

Al 06/12/2026 el reporte **Actividad · Hunter 360** replica los controles del
reporte de Zonar:

- filtro por unidad o grupo (grupos de `agrotrack_hunter_grupos`, solo lectura);
- búsqueda por unidad o área;
- orden por cualquier columna (texto ascendente; números descendente al
  cambiar de columna, con los vacíos siempre al final);
- totales al pie sobre todas las filas filtradas, no solo las 15 visibles;
- vista inicial de 15 filas con «Ver más»;
- hora de generación y aviso de que solo se consulta al solicitarlo;
- línea de cobertura: cuántas unidades del padrón tienen al menos un resumen y
  cuántas no. En un día cerrado, las que no tienen resumen se listan con la
  etiqueta **Sin resumen** y métricas «—»; no se omiten ni se muestran como
  cero.

Los valores siguen siendo el resumen original de Hunter. La columna «Horas
prendido» usa las horas decimales de Hunter con punto decimal (TDR Pomalca);
«Hora de viaje» y «Ralentí» se muestran en hh:mm:ss. Los totales suman solo
celdas con dato: un «—» no se convierte en 0.

También se corrigió el export de la **Auditoría Hunter**: `exportarTablaExcel`
exige el mapeo de columnas y la llamada no lo enviaba, por lo que el botón
«Descargar Excel» fallaba. Ahora `exportarTablaExcel` deriva las columnas de la
primera fila si no se las pasan, y la auditoría las envía explícitamente.
Verificado en producción el 06/12/2026: el archivo de auditoría del 04/12 tiene
80 filas y 21 columnas (`Unidad` … `Lectura`), y el de actividad exporta
`100.52` km y `10.27 h` con punto decimal.

## 11. Reportes de geocercas solo bajo solicitud (07/12/2026)

Pedido del cliente: «los reportes de geocercas tienen que ser rápidos de cargar,
rápidos de filtrar y solo ejecutarse cuando se les solicitan… si van a poner
que Agrilux calcule las geocercas automáticamente de todas las unidades van a
saturar la plataforma».

Antes, al abrir la pantalla o cambiar de módulo varios efectos lanzaban la
consulta solos. Ahora **ningún módulo de geocercas consulta nada hasta que el
usuario pulsa «Calcular reporte»**:

| Módulo | Antes | Ahora |
| --- | --- | --- |
| Tabla diaria | cargaba sola al montar | botón «Calcular reporte» (o el de la página en Hunter) |
| Entradas y salidas | en Zonar esperaba el botón; en Hunter entraba solo | un solo botón en ambos |
| Tiempo en cada lote | efecto sin puerta (tabla y tabla dinámica) | «Calcular reporte» + aviso mientras no se pida |
| Visitas por geocerca | efecto sin puerta | «Calcular reporte» + aviso mientras no se pida |
| Catálogo y detalle | dependían del botón de la página | igual: la página vuelve a pedirlo al cambiar de módulo |

Comportamiento común (el mismo de `useSolicitudReporte` en el resto de
reportes):

- **cambiar de módulo o de proveedor caduca la solicitud**: hay que pedirlo
  otra vez;
- **cambiar la fecha, la agrupación o un filtro dentro de un reporte ya
  pedido lo recalcula** (es el mismo pedido con otros criterios, como en el
  resto de reportes de Agrilux). Lo que **no** vuelve a ejecutarse es abrir la
  pantalla, cambiar de módulo o cambiar de proveedor: eso siempre espera al
  botón;
- en la **tabla diaria** el rango queda fijado por el último pedido: cambiar la
  fecha muestra «El rango cambió; pulsa Calcular reporte» y no consulta nada
  hasta que se pida;
- en Hunter el botón de la página (`hunterGeocercasSolicitado`) vale como la
  única solicitud: la tarjeta se aprovecha de ella y no pide un segundo clic;
- `obtenerPeriodoHunter` (mín/máx de fechas) sigue leyéndose al abrir, porque
  es un par de agregados sobre una tabla ya guardada y sin él el selector de
  fechas no sabría qué rango existe; no calcula geocercas.

En Zonar la tabla diaria y las visitas siguen leyendo datos ya guardados; el
único cálculo pesado que queda (visitas que falten) también espera al botón.

## 12. Etiquetas de unidad y área, no códigos internos

«Nadie conoce las unidades por su código, pongan la placa o área… al usuario
le dejarían mala impresión.»

- `useFiltroUnidadGrupo` devuelve `etiquetaUnidad()`: en **Hunter** traduce el
  `equipo_id` a la unidad (placa) que el usuario reconoce; en **Zonar** devuelve
  la placa, sin tocar nada.
- Desplegable de unidades: en Hunter muestra `MOTO140G` en vez de
  `4764427520 - MOTO140G`.
- Tablas: tabla diaria (matriz y detalle), tiempo en cada lote (fila y filtro),
  visitas por geocerca y el contexto que se manda a la IA usan la unidad.
- Encabezados: «Unidad» cuando la fuente es Hunter, «Placa» en Zonar.
- Excel: hoja Data, hoja Resumen Geocer, tabla dinámica de lotes y detalle de
  visitas exportan la unidad; el identificador queda como clave interna.
- `HunterReports` (detalle por unidad) ya no imprime `Equipo: <número>`.

## 13. Recuperación del 05/12/2026

El cron de las 6:30 a. m. del 05/12 no dejó ningún resumen (0 de 80). Se
recuperó el 07/12 invocando `hunter-recupera-dia` en lotes de 5 con el mismo
`x-cron-secret` que pg_cron ya tenía guardado (sin leer secretos ni hacer
logins nuevos al portal):

| Fecha | Reportes | Equipos |
| --- | --- | --- |
| 04/12 | 25 | 25 |
| 05/12 | **80** | **80** |
| 06/12 | 80 | 80 |

MOTO140G (`4764427520`) del 05/12, tal como lo informa Hunter: `105.18 km`,
motor `12.47 h`, movimiento `5h 22m`, ralentí `7h 6m 27s`, total `23h 59m 59s`,
velocidad máxima `44 km/h` y promedio `19.97 km/h`.

## 14. El panel caía en «Datos de demostración» con datos reales (07/12/2026)

**Síntoma.** En la consola de flota, «Tiempo en cada lote» de Zonar salía con
DESDE/HASTA **vacíos**, el botón «Calcular reporte» **deshabilitado** y ningún
aviso; la consola entera mostraba «Datos de demostración» aunque
`agrotrack_posiciones` tenía 1.443.095 filas (desde 12/01 hasta 07/12 17:13 UTC).

**Causa raíz.** `agrotrack_periodo_flota` devuelve `registros = 0` **a
propósito**: el script rápido (`scripts/agrotrack-periodo-flota-rapido-20261202.sql`)
evita un `count(*)` sobre toda la tabla para que la RPC baje de 0,2–1,0 s en
lugar de hacer timeout. Pero `cargarPanelFlota` usaba `if (!periodo.registros)`
como señal de vacío, así que el panel entraba en `'vacio'`, `conDatosReales`
quedaba en `false`, la página pasaba `periodo = null` a los módulos y
`pendienteDeFecha` dejaba el botón deshabilitado.

**Corrección** (`7f713ff`). El vacío se decide por las **fechas** del periodo
(`desde`/`hasta`), no por el conteo. Además el aviso de «Datos reales» y el
briefing omiten el número de posiciones cuando no viene, en vez de imprimir
«0 posiciones». Test de regresión en `tests/panelFlota.test.mjs` (fallaba con el
código anterior: `'vacio' !== 'real'`).

**Verificado en producción** (07/12, `index-0RESQxfC.js`):

- Consola: «Datos reales: 12 ene – 7 dic 2026 · 44 unidades» (sin «0 posiciones»).
- «Tiempo en cada lote» Zonar: fechas precargadas 07/12 00:00–23:59, botón
  **habilitado**, 16 filas con nombres de lote.
- `RECORRIDO (KM)`, `PUNTOS` y `VEL. MÁX.` salen **«Sin dato»/«—»**: es lo que
  devuelve `agrotrack_lotes_desde_visitas` (`null::numeric` en la línea 791 del
  script) cuando se usa el respaldo guardado con toda la flota. No se inventa un
  0; con una sola placa la consulta en vivo sí trae km.

## 15. Tiempos medidos en producción (07/12/2026)

| Reporte | Fuente | Alcance | Tiempo |
| --- | --- | --- | --- |
| Consola de flota (panel completo) | Zonar | 44 unidades | carga normal, banner de datos reales |
| «Tiempo en cada lote» (1.er cálculo) | Zonar | 07/12, todas las unidades | **8 s** → 16 filas |
| «Tiempo en cada lote» (filtro UNIDAD dentro del reporte) | Zonar | 1 unidad → todas | **1,1 s** → 16 filas |
| «Visitas por geocerca» = tabla diaria (1.er cálculo) | Hunter | 80 unidades/días | **≈ 3 min**, con progreso «Consultando Hunter: N de 80» |
| `agrotrack_lotes_desde_visitas` (una llamada) | Zonar | 07/12 | 0,54 s |

Todas las lecturas ocurren **solo al pulsar «Calcular reporte»**; cambiar de
módulo o de proveedor caduca la solicitud y hay que pedirlo de nuevo. Dentro de
un reporte ya pedido, cambiar un filtro recalcula en ~1 s (Zonar) sin ocupar la
cola de RPC del mapa.

**Límites declarados (sin paridad):** la auditoría del 04/12 sigue en 0/21
unidades con error ≤ 5 % y cobertura 46,4 %; no hay mapeo `equipo_id` Hunter ↔
placa Zonar, así que no se puede cruzar ambas fuentes unidad por unidad. **No se
promete margen del 5 % sin medirlo.**
