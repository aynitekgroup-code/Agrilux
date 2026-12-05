# Cobertura de balance Zonar: validación 03/12/2026

## Caso reproducido

`agrotrack_balance_maquinaria_flota`, placa `4303-CK`, umbral 1800 s:

- 1003 posiciones, cobertura de balance 57,9 %.
- Encendido: 30654 s; apagado: 19400 s, incluidos 19007 s hipotéticos.
- Sin clasificar: 36345 s.
- El historial original devuelve 1122 marcas: 1003 coinciden, 117 son
  conflictivas y no hay instantes inequívocamente faltantes por insertar.
- Tanto Agrilux como el historial Zonar presentan ocho intervalos >10 min.
  La RPC de balance muestra cuatro intervalos internos >30 min (los mismos
  extremos de la captura). No interviene ninguna tabla de geocercas.

La cobertura sin hipótesis es 35,9 %. Por ello no sería correcto elevar el
57,9 % al 90 % cambiando un umbral o atribuyendo los huecos a un campo.
La duración "Sin clasificar" no demuestra por sí sola una pérdida de señal.

## Fuente complementaria

El reporte oficial diario Zonar informa para esa placa:

- Stop: 17:49:40 (64180 s).
- Idle: 02:20:05 (8405 s).
- Drive: 03:50:14 (13814 s).
- Total: 23:59:59.

El balance muestra ahora esos estados oficiales en una columna independiente:
encendido oficial = Idle + Drive, apagado oficial = Stop. No sustituye los
tramos GPS ni asigna estados oficiales diarios a intervalos o geocercas.
La exportación Excel conserva las dos fuentes y las hipótesis explícitas.

Para ese día existen 41 resúmenes oficiales completos en producción. No
significa que 41 unidades tengan ubicación continua ni cobertura por campo.
Los registros del proveedor en conflicto requieren revisión separada.

## Pendiente

Comparar intervalos originales del reporte de eventos Zonar, no solo sus
sumas diarias, para poder recuperar más tiempo sin clasificar con evidencia.
La interpolación geométrica, si se implementa, debe quedar como estimación
y nunca como una posición o trabajo observado. Los cambios de interfaz
de este documento no se han publicado automáticamente.
