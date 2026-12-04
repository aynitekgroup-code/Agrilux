# Reporte de eventos, comparación 03/12/2026 (hora de Perú)

La RPC anterior de Agrilux **no usa geocercas** para Stop/Idle/Drive.
Stop solo sumaba tramos de hasta diez minutos con dos marcas consecutivas
`Estacionado`/`Apagado`. Eso omite detenciones largas o sin telemetría que el
reporte propio de Zonar sí contabiliza. No se debe remediar convirtiendo
«Sin reporte» en Stop.

| Placa | Zonar Stop | Agrilux anterior Stop | Diferencia |
| --- | ---: | ---: | ---: |
| 1414-1K | 14:36:29 | 14:10:02 | 00:26:27 |
| 4303-CK | 17:49:40 | 00:00:19 | 17:49:21 |
| 4305-CK | 18:33:27 | 00:10:38 | 18:22:49 |
| 7081-FK | 20:05:42 | 00:01:04 | 20:04:38 |

Origen: **reporte 4 `eventssum`** de ReportViewer Zonar, fechas y unidades
idénticas a Agrilux. Se guardaron 41 filas oficiales para el 03/12 y 41
para el 02/12; Zonar no devolvió fila para tres unidades en cada día.
Cada fila valida `Stop + Idle + Drive = 23:59:59` antes de importarse.

La sección «Eventos resumidos» ahora consulta esta fuente para días cerrados
**completos**, sin prorrateo. Si una fecha o placa no tiene fila oficial,
indica «Sin dato oficial» (incluido el día en curso), no muestra un valor
derivado de GPS. La tarea local cada seis horas importa los dos últimos
días cerrados. Pendiente: comprobar el primer disparo programado, la
publicación de la web y desarrollar el equivalente bajo demanda para
rangos horarios parciales y el día en curso. Hunter 360 requiere su propia
matriz proveedor→reporte; esta corrección no altera sus cifras.
