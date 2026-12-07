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

## 4. Contraste con Zonar

`zonar_eventos_oficiales` del 05/12: 40 unidades, 2.868.463 s detenido,
196.170 s en ralentí, 391.327 s en movimiento y 3.455.960 s totales.

No es posible todavía comparar Stop/Idle/Drive Hunter contra ese cierre porque
Hunter no guardó resúmenes para ese día. Las horas por geocerca de Hunter son
una **deducción desde posiciones**, no un estado observado, y los 983 h sin
reporte no son actividad ni horas pagables. Antes de declarar paridad falta:

1. Desplegar `hunter-recupera-dia` y ejecutar la recuperación escalonada de
   resúmenes faltantes (el cron actual llamado «recupera-día» apunta a
   `hunter-muestreo`; ver `docs/pomalca-despliegue-pendiente.md`).
2. Comparar por unidad y día el resumen Hunter con una exportación privada
   del portal, incluyendo un día con más de 1.000 puntos.
3. Repetir la comparación de estados con el mismo día cerrado en ambos
   proveedores.

## 5. Límites que deben mostrarse al usuario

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
