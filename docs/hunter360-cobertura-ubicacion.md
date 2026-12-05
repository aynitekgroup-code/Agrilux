# Hunter 360: cobertura real y ubicación de vehículos

La consulta actual del portal (`agentes/hunter/cliente.mjs`) pide un día por
equipo en `/Recorridos/trazarRecorridos`, tanto puntos sin agrupar como resumen
agrupado. Agrilux también recibe una fotografía de `/Moviles/getVehiculos`
aproximadamente cada dos minutos. Son fuentes **distintas**: el resumen del
proveedor no demuestra que se recibieron todos sus puntos GPS.

## Correcciones preparadas

- `prepararRecorrido` conserva puntos con hora y coordenadas válidas aunque
  falten velocidad o ID. Velocidad desconocida permanece `null`; si falta ID,
  crea una **clave local derivada** de hora y coordenadas, claramente separada
  de `id_proveedor`. No crea una medición de movimiento.
- El histórico del mapa se pagina (antes se truncaba a 5000) y se une con los
  puntos del día consultados directamente a Hunter, sin interpolar posiciones.
- La sincronización diaria divide el recorrido en lotes de 500, porque la
  función SQL rechaza más de 1000 puntos por llamada. Antes un equipo con
  aproximadamente 1900 puntos perdía el lote completo.
- La última posición no se anuncia como reciente si su reloj está más de un
  minuto en el futuro.
- El informe por unidad informa por separado filas de recorrido sin agrupar,
  puntos ubicables y filas del resumen agrupado; el recuento de este último
  antes se mostraba como si fuera el recuento bruto. Las hipótesis de apagado
  ahora comienzan desactivadas en el informe diario.
- `hunter-recupera-dia` tenía duplicado `diaAnteriorLima` (fallo de
  compilación). La versión corregida procesa un lote de 1–10 equipos por
  invocación. `scripts/cron-hunter-recupera-6h30.sql` programa offsets de 5
  equipos a intervalos de un minuto; debe ejecutarse solo después de
  desplegar la función y reemplazar el secreto en un editor seguro.

La corrección de lotes requiere **desplegar de nuevo** las Edge Functions
`hunter-sincra-dia`, `hunter-recupera-dia` y `hunter-recorrido` (importan
los módulos compartidos); subir solo el frontend a Vercel no las actualiza.
El CLI devuelve «Invalid access token» y las funciones no se han desplegado.
No ejecutar el nuevo cron con la función anterior: aceptaría un único lote
por ejecución pero no los parámetros de `offset` y `limite`.
Repetir pruebas con datos reales después de autorizar el CLI.

## Lo que falta para decir «absolutamente toda la información»

No hay credenciales Hunter disponibles en esta sesión para comparar una
respuesta real con el informe/exportación oficial. El endpoint consultado
usa `PuntosDescartados=false`, `Panicos=false`, `CellID=false`, `Lugar=false`
y `Orientacion=false`; podrían existir otros tipos de datos no incluidos.
No activar estas opciones ciegamente ni afirmar paridad. Verificar primero
con Hunter qué incluye cada reporte, límites/paginación, las paradas
agrupadas y si el `id` del punto está presente en todos los formatos.

Cada reporte de Pomalca debería mostrar: puntos brutos recibidos, puntos
ubicables, filas agrupadas (no GPS), descartes por motivo, primer/último
instante, duración de huecos y fecha de la lectura. El resumen oficial de
Hunter debe aparecer separado de las estimaciones por geocerca; sin él, no
atribuir horas de trabajo al vehículo.

## Algoritmo recomendado para ubicar, sin inventar posición

1. Elegir el **punto observado válido más reciente** del equipo (Hunter vivo,
   recorrido o histórico propio), conservando hora Perú, fuente y coordenadas.
2. Marcar la antigüedad: reciente, última ubicación conocida o sin reporte.
   Nunca presentar una ubicación antigua como «ahora».
3. Calcular pertenencia a geocercas con el punto observado; si dos polígonos
   se solapan, mostrar ambos y pedir confirmación del área operativa.
4. Detectar saltos incompatibles con velocidad/tiempo y relojes adelantados
   para **alertar de calidad**, no para desplazar el marcador a una posición
   pronosticada.
5. IA opcional para explicar esos avisos o priorizar revisión humana, nunca
   para generar coordenadas, rellenar huecos o certificar horas pagables.

Pruebas locales: `npm test`, `npm run build`, `git diff --check`. Falta la
verificación autenticada de la Edge Function, la comparación de recuentos
contra Hunter y una prueba visual con sesión de Pomalca.
