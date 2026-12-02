# Cambios 01/12/2026 — Ajuste de geocercas que contenían carretera

**Estado:** aplicado y **revertido por completo** el 01/12/2026 tras la revisión con Carlos. Las 11 geocercas volvieron a su geometría original; la lección es que el recorte quitaba área de trabajo (ver §8).

## 1. Problema

En noviembre el **59,6 % de las visitas duraba menos de 3 minutos**, pero esas visitas cortas solo explicaban el 4,4 % del tiempo. El reporte «Visitas (detalle)» mostraba mucho movimiento de 1–2 minutos que no correspondía a trabajo.

La causa principal: varias geocercas incluían la vía pública. Dentro de esos polígonos, el **75–91 % de los puntos GPS iba a más de 20 km/h** (promedio 42–68 km/h) y la dirección dominante era LA-111, LA-116 o un camino sin nombre. Eran unidades (y tráfico) cruzando el lote, no trabajando.

## 2. Método (con evidencia, no a ciegas)

Para cada geocerca candidata:

1. Se construyó el **corredor de vía** con los trazos GPS `>= 45 km/h` de los últimos 30 días, unidos y con buffer de 8 m.
2. Se restó ese corredor del polígono (redibujo) o se aplicó un **retranqueo** (buffer negativo) cuando la vía va pegada al lindero.
3. Se validó con los puntos del 25–30/11: de los que quedaban **fuera** de la geometría nueva, ¿qué porcentaje era tráfico (`> 25 km/h`)? Solo se aceptaron recortes con **73–88 %** de puntos excluidos rápidos.

## 3. Cambios aplicados (11 geocercas)

| Geocerca | Acción | Antes (ha) | Después (ha) | Recorte | Puntos excluidos >25 km/h |
|---|---|---:|---:|---:|---:|
| Huaca de Piedra III | Redibujo (vía) | 103,5 | 92,4 | −10,7 % | 88 % |
| Higuerón Bajo B | Redibujo (vía) | 70,9 | 59,9 | −15,6 % | 53 % |
| Laura IIC | Redibujo (vía) | 70,3 | 66,5 | −5,3 % | 72 % |
| Rosalía I | Retranqueo 12 m | 132,1 | 125,5 | −4,9 % | 87 % |
| Rosalía II | Retranqueo 8 m | 31,8 | 29,2 | −8,0 % | 82 % |
| Abelardo A | Retranqueo 10 m | 65,0 | 61,6 | −5,2 % | 83 % |
| Algodonal I | Retranqueo 10 m | 56,4 | 52,9 | −6,2 % | 80 % |
| Algodonal IA | Retranqueo 8 m | 22,8 | 21,2 | −7,0 % | 75 % |
| Zanjón IB | Retranqueo 12 m | 94,1 | 88,5 | −6,0 % | 88 % |
| Medano | Retranqueo 12 m | 146,2 | 140,0 | −4,3 % | 73 % |
| San Juan | Retranqueo 12 m | 109,8 | 104,4 | −4,9 % | 55 % |

Las 11 quedaron con geometría válida (`ST_IsValid`), `geom` poblado y la subdivisión refrescada (1 159 fragmentos). Los tres redibujos son multipolígono porque la vía parte el lote en dos.

## 4. Lo que NO se tocó (y por qué)

- **Peñoncito**: se aplicó un retranqueo de 8 m y **se revirtió**. Lo que quedaba fuera iba a 17 km/h y solo el 19 % era `> 25 km/h`: no era vía, era trabajo de borde. Corregido a la geometría original.
- **Callejón y Cholocal**: el recorte automático les quitaba 33,3 % y 23,7 % del área. Su polígono cruza una **red de caminos**, no una vía; el corte borraría trabajo real. Requieren redibujo manual con imagen satelital (quedan como `pendiente_revision`).
- **San Miguel**: 87 % de sus puntos a menos de 30 m del borde y linda con Maicillo, Samán y San Miguel A. Candidato a retranqueo de 12 m en la próxima tanda.
- **La Patera**: solo 90 puntos en 7 días; no hay evidencia suficiente.
- **Distritos y oficinas**: no son lotes productivos; siguen sin cambios (pendiente excluirlos del conteo de visitas).
- **49 geocercas sin `geom`**: siguen igual. El trigger solo calcula `geom` cuando `forma = 'poligono'`.

## 5. Reversión y auditoría

- Respaldo completo: `public.agrotrack_geocercas_respaldo_20261201` (178 filas).
- Cambios y áreas: `public.agrotrack_geocercas_rediseno_20261201` (`redibujo`, `retranqueo`, `pendiente_revision`, `revertido`).
- Script reproducible: `scripts/agrotrack-ajuste-geocercas-via-20261201.sql` (incluye rollback comentado).

## 6. Resultados de la prueba (geometría recortada, ya revertida)

Recálculo completo: **30/30 días OK** (el 14/11 necesitó 2 intentos).

| Métrica | Antes | Después | Cambio |
|---|---:|---:|---:|
| Visitas | 80 001 | 70 255 | −9 746 (−12,2 %) |
| Visitas < 3 min | 47 656 | 38 476 | −9 180 |
| % visitas < 3 min | 59,6 % | 54,8 % | −4,8 pp |
| Horas registradas | 26 643,1 | 26 179,4 | −463,7 (−1,7 %) |

En los 11 lotes ajustados:

| Métrica | Antes | Después | Cambio |
|---|---:|---:|---:|
| Visitas | 10 786 | 1 041 | −90,3 % |
| Visitas < 3 min | 9 910 | 730 | −92,6 % |
| Horas | 609,9 | 146,1 | −76,0 % |

Las horas que se pierden son, sobre todo, tiempo de tránsito lento sobre la vía (curvas, cruces, congestión), no trabajo. Los lotes donde sí había labor conservan sus horas: **San Juan 134,6 → 61,7 h** y **Laura IIC 44,7 → 24,6 h**. En los demás, la actividad registrada era casi toda tráfico.

El **porcentaje global de visitas cortas baja de 59,6 % a 54,8 %**, no a menos del 20 %: el resto del ruido está en Callejón y Cholocal (pendientes de redibujo manual), distritos (Pomalca, Saña, Pucalá), Estaciones y oficinas. Para eso faltan los pasos siguientes (redibujo manual y exclusión de distritos/oficinas del conteo).

## 7. Lectura de la prueba

- Recortar la geometría sí bajó las visitas cortas (59,6 % → 54,8 %), pero a costa de borrar área de trabajo: el corredor automático no distingue una vía de 20 m de los caminos internos y las pasadas de las máquinas.
- Por eso el recorte no es la solución. La solución debe estar en el cálculo de visitas: descartar visitas de paso (velocidad alta) y visitas de duración mínima, sin tocar el polígono.

## 8. Reversión por revisión con Carlos (01/12/2026)

Carlos revisó Higuerón Bajo B en el mapa de Agrilux y observó:

> «Aquí está mal, hay mucha separación entre geocercas. Las carreteras a lo mucho son de 20 m de ancho, allí son como 100 m de ancho. Es demasiado, esa área sin pintar es área que las máquinas trabajan.»

Acciones:

1. Se restauraron las **11 geocercas** desde `public.agrotrack_geocercas_respaldo_20261201`: **178/178 idénticas al respaldo** (0 diferencias), `geom` y `geometria` originales.
2. Se refrescó la subdivisión: volvió a **1 141 fragmentos**.
3. El mapa de Agrilux muestra de nuevo Higuerón Bajo B con **71,25 ha** (antes del recorte: 70,9 ha según cálculo propio) y sin la franja vacía.
4. Las filas de `agrotrack_geocercas_rediseno_20261201` se marcaron como `revertido_cliente` con el motivo.
5. Se lanzó de nuevo el recálculo de noviembre con la geometría original; las visitas deben volver a ~80 001 y 59,6 % cortas.
6. El script `agrotrack-ajuste-geocercas-via-20261201.sql` quedó marcado **NO EJECUTAR** al inicio.

**Regla que queda:** no se recorta un polígono para quitar ruido de tráfico. El ruido se filtra en el motor de visitas (velocidad y duración), y el polígono debe cubrir toda el área que las máquinas trabajan.

Ese filtro se implementó el 02/12/2026 sin tocar geometrías: ver
`docs/Cambios-2026-12-02-visitas-paso.md`.


