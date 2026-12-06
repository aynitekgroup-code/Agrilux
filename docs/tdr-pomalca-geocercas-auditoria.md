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

1. La tabla diaria Hunter usa `hunter-recorrido` por cada unidad y día, con hasta tres intentos: no lee visitas ya guardadas y puede tardar muchos minutos. La solicitud inicial es manual; con la corrección local, cambiar la fecha no lanza una nueva consulta hasta pulsar Actualizar.
2. Para Hunter, el cálculo de la tabla es una **estimación entre puntos**, no un reporte oficial de entradas/salidas exactas ni evidencia suficiente para pagos. No hay que presentar posiciones ausentes como inactividad.
3. El módulo de Geocercas Hunter todavía no ofrece los mismos submódulos que Zonar: faltan entradas y salidas, tiempo por lote, visitas y catálogo en ese selector. La tabla Hunter tiene además limitación a días completos; las horas parciales deben implementarse y verificarse antes de habilitarse.
4. Actividad y kilómetros Hunter dependen de resúmenes guardados cuya cobertura para el 04/12 aún era incompleta en la última consulta. Eventos Stop/Idle/Drive carece de un cierre Hunter equivalente verificado. No afirmar paridad de reportes.
5. Hay pantallas y formatos que usan coma decimal localizada; el TDR pide **punto**. Se requiere auditar pantalla y exportaciones por reporte; no se ha validado cumplimiento general.
6. La recuperación diaria programada en producción debe revisarse: el trabajo llamado recuperación apunta a `hunter-muestreo`. No habilitar descarga completa sin una política de carga, control de concurrencia y auditoría de faltantes.
7. No se ha demostrado desde esta revisión que Hunter cumpla todos los filtros por unidad/grupo/área/geocerca, todos los enlaces al mapa, rango configurable de recepción 30–120 segundos, ni costo de ralentí. Se requiere prueba funcional por proveedor y datos.

## Criterio de aceptación pendiente

Comparar cada módulo y exportación de ambos proveedores con un mismo conjunto de días y unidades; documentar valores, huecos, cobertura y tiempos de respuesta. Separar evidencia observada, resúmenes originales y estimaciones. Validar hardware, frecuencia de transmisión real y soporte con el proveedor y Pomalca.
