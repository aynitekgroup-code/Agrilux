# Hunter 360 → Agrilux: diagnóstico inicial

La descarga experimental de un día por equipo usa credenciales suministradas
mediante las variables de entorno `HUNTER_USUARIO` y `HUNTER_PASSWORD`:

```powershell
node agentes/hunter/descargar-recorrido.mjs <equipo> <AAAA-MM-DD> <archivo-privado.json>
```

No sobrescribe el archivo y no sincroniza ni liquida horas. El recorrido es una
respuesta no oficial observada en el portal, sujeto a cambios. La completitud,
paradas y reglas para pagos requieren contrastarse con Hunter.

El comando `agente.mjs` **solo procesa una captura privada**; no inicia sesión en
Hunter, no consulta Agrilux ni sube datos. No es todavía una sincronización
automática ni un agente operativo. Nunca colocar capturas ni contraseñas en Git.

```powershell
node agentes/hunter/agente.mjs "RUTA_A_LA_CAPTURA_PRIVADA.json"
```

Para generar reportes compatibles con Excel (CSV) en una carpeta privada ya
existente, añadir `--salida "RUTA_A_CARPETA"`. Se crean tres archivos para
resumen oficial, puntos y viajes/paradas. No se sobrescriben archivos.
Los reportes reproducen valores de Hunter: no calculan ni garantizan igualdad
con Zonar. Si falta `data_trips`, la salida indica que los viajes no estaban
disponibles en la captura; un CSV vacío no demuestra que no hubo viajes.

El formato de captura es `{fuente:"hunter360", equipo, desde, hasta,
recorrido:{data:[...]}}`. Se basa en una respuesta real observada de Hunter
para CASE 2 el 20/11/2026: el resumen incluyó 49,95 km y la lista 572 filas,
incluyendo paradas agrupadas. El parser separa estas últimas, valida coordenadas,
fecha Perú, velocidad e ID y usa una clave independiente `hunter:`. La
ignición desconocida permanece como `null`, nunca se inventa apagado.

En AgroTrack → Reportes, la sección Hunter permite abrir ese JSON y descargar
los tres CSV. La captura es un formato de diagnóstico, no un archivo exportado
estándar de Hunter. Se procesa solo en el navegador y desaparece al salir;
no hay almacenamiento compartido ni sincronización automática.

Antes de ingerir en Agrilux falta validar la fuente oficial/autorizada, cómo
obtener posiciones completas (incluidas paradas), identidad de activos que
no tienen placa, límites, y una separación de fuente en base de datos y RPC.
La deduplicación por source_key NO impide mezclar las mismas placas de Hunter y
Zonar en los reportes existentes: por eso este módulo **no permite cargar**.
El resumen oficial de Hunter debe compararse con cálculos propios antes de
prometer paridad; las reglas de paradas dependen del equipo y configuración.

## Muestreo periódico (histórico propio)

`muestreo.mjs` prepara la fotografía de `/Moviles/getVehiculos` para guardarla:
cada posición recibe un `punto_id` (la fecha/hora de Hunter) y se descartan las
unidades sin fecha o con fecha claramente futura. No inicia sesión ni escribe en
la base; lo hace la Edge Function `hunter-muestreo` con `service_role`.

- Tabla e índice: `scripts/agrotrack-hunter-posiciones.sql`.
- Cron cada 2 minutos: `scripts/cron-hunter-2min.sql`.
- El histórico complementa la consulta por día (`hunter-recorrido`); no la
  sustituye y no liquida horas. El resumen oficial sigue siendo el de Hunter.
