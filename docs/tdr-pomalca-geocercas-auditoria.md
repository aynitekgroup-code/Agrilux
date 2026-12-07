# TDR Pomalca: auditoría inicial de geocercas y reportes

Fuente: documento `TDR_Suministro, instalación y monitoreo de Equipos GPS para unidades de Pomalca.doc`, facilitado en Descargas. Esta es una revisión inicial de código y pantallas; no es una certificación de conformidad ni prueba de equipos instalados.

## Requisitos del documento

- Monitoreo continuo, mapas con unidades, geocercas, grupos, histórico, voz y vista satelital.
- Carga y edición de geocercas y unidades; importación de archivos shape.
- Todos los reportes con geocerca; placa y área en columnas distintas.
- Datos GPS configurables de 30 a 120 segundos, hora de Perú y decimales separados por punto.
- Status, sin reportar (4/8/16/24/48 horas), actividad, paradas, coordenadas, alertas, eventos, estado por geocerca, exceso de velocidad, kilómetros diarios y por geocerca, tiempo apagado/ralentí/viaje, entradas/salidas, costo de ralentí y reporte diario unificado.
- Hardware, conectividad, soporte y condiciones contractuales requieren evidencia del proveedor y no se validan mirando el software.

## Hallazgos

1. La **tabla diaria** Hunter sigue usando `hunter-recorrido` por cada unidad y día, con hasta tres intentos: no lee visitas ya guardadas y puede tardar muchos minutos. La solicitud inicial es manual; cambiar la fecha no lanza una nueva consulta hasta pulsar Actualizar. Los demás reportes de geocercas ya usan las posiciones guardadas en `agrotrack_hunter_posiciones`.
2. Para Hunter, el cálculo de geocercas es una **estimación entre puntos**, no un reporte oficial de entradas/salidas exactas ni evidencia suficiente para pagos. No hay que presentar posiciones ausentes como inactividad.
3. **Actualizado al 06/12/2026:** el selector Geocercas → Hunter 360 ya ofrece entradas y salidas, tiempo por lote, visitas, catálogo y detalle por unidad, con las mismas columnas que Zonar. Verificado en producción con el día cerrado 05/12: 1.171 entradas, 1.118 salidas, 54 unidades, 872 visitas y 79 lotes. La tabla diaria mantiene la limitación a días completos.
4. Actividad y kilómetros Hunter dependen de resúmenes guardados. La cobertura medida es insuficiente: 04/12 con 55 de 80 unidades sin resumen; 05/12 con 80 de 80 sin resumen pese a 10.539 posiciones. **Eventos Stop/Idle/Drive ya se muestran desde el resumen original de Hunter** (Stop = detenido − ralentí, Idle = ralentí, Drive = movimiento) y se verificaron 20 filas el 04/12. La comparación oficial vs calculado por posiciones dio cobertura promedio 47,8 % y 0 de 16 unidades con Stop dentro del 5 %: no afirmar paridad de reportes ni horas pagables. Hunter y Zonar no comparten identificadores de unidad (80 vs 41, intersección 0), así que la comparación válida es oficial vs cálculo dentro de cada proveedor. **Actualizado al 06/12/2026:** actividad Hunter ya tiene filtro por unidad/grupo, orden por columna, totales al pie, vista de 15 filas, hora de generación y una línea de cobertura que indica cuántas unidades del padrón no tienen resumen; en un día cerrado esas unidades se listan como «Sin resumen» en vez de omitirse.
5. `numero()` usa `es-PE` y muestra punto decimal (p. ej. `1,234.5`). **Actualizado al 06/12/2026:** la única conversión a coma decimal encontrada estaba en `HunterActividad.jsx` (componente no montado); se corrigió a punto. Los reportes en uso (actividad, eventos, kilómetros, auditoría) muestran punto. Falta auditar una por una todas las pantallas y exportaciones, no solo este formateador.
6. La recuperación diaria programada en producción debe revisarse: el trabajo llamado recuperación apunta a `hunter-muestreo`. No habilitar descarga completa sin una política de carga, control de concurrencia y auditoría de faltantes.
7. No se ha demostrado desde esta revisión que Hunter cumpla todos los filtros por unidad/grupo/área/geocerca, todos los enlaces al mapa, rango configurable de recepción 30–120 segundos, ni costo de ralentí. Se requiere prueba funcional por proveedor y datos.

## Criterio de aceptación pendiente

Comparar cada módulo y exportación de ambos proveedores con un mismo conjunto de días y unidades; documentar valores, huecos, cobertura y tiempos de respuesta. Separar evidencia observada, resúmenes originales y estimaciones. Validar hardware, frecuencia de transmisión real y soporte con el proveedor y Pomalca.
