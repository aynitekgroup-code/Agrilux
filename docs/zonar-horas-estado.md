# Horas Zonar: contraste con el reporte oficial

El reporte de **Eventos resumidos** de Agrilux usa las filas del reporte 4
oficial de Zonar (`zonar_eventos_oficiales`). Una fila completa corresponde a
un día cerrado en hora de Perú; sin fila oficial, muestra «Sin dato oficial».
No se sustituyen esos valores por un cálculo local para facturación.

## Verificación en producción del 03/12/2026

Se consultó `zonar_eventos_oficiales` en la base de producción: **41 filas**
del 03/12/2026, todas con `total_segundos = 86399`. La pantalla de
«Eventos resumidos» de Pomalca mostró 44 unidades; la fila `1414-1K`
mostró Stop `14:36:29`, Idle `06:34:05` y Drive `02:49:25`, coincidentes
con la columna Zonar de la captura enviada por Carlos. También se cotejaron
en la base `4305-CK`, `7081-FK`, `BPH-767`, `CAT0140`, `M2-1737` y
`T8F-909`: los valores proceden del cierre oficial, no de geocercas.

Las tres unidades sin cierre oficial importado son **`3855-CK`, `M6E-859`
y `T7V-845`**; la captura original también las muestra como `#N/D`.

**Confirmado por Carlos el 06/12/2026:** las cuatro unidades inoperativas son
`3855-CK`, `M2-1737`, `M6E-859` y `T7V-845`. No confundir esta lista con las
tres que no tienen cierre oficial del 03/12: `M2-1737` sí tenía cierre ese
día, pero la unidad está fuera de servicio.

La pantalla no debe convertirlas en Stop ni mostrarles una diferencia
calculada. El aviso ahora desglosa las **41 filas oficiales y 3 sin cierre**:
«1 de 1 día» por sí solo era equívoco. Esto verifica que **la antigua
comparación amarilla/azul de >50 % ya no se presenta como réplica** en este
reporte, no que el algoritmo derivado de GPS reproduzca los estados de
Zonar ni que otras tablas de Agrilux coincidan automáticamente.

## Hallazgo del 2–3 de diciembre de 2026

El importador había descartado eventos simultáneos del mismo punto GPS como
«dudosos». Tras ajustar la conciliación, se recuperaron **7620 filas** de
82 pares unidad/día, mediante inserciones por `source_key`, sin reemplazar
filas existentes. Quedaron 18 marcas dudosas; no se modificaron. Que la
cantidad de filas coincida casi por completo no implica que el estado de
cada intervalo coincida con el cierre oficial.

`src/lib/zonarHorasEstado.js` es un **diagnóstico**, no un reporte homologado.
Suma diferencias entre instantes únicos, heredando el estado del evento
anterior, sin dejar que geocercas cambien el estado; supone Stop antes del
primer y después del último punto. Esto último es una hipótesis de cierre,
**no una observación de motor apagado**. Tampoco convierte un hueco largo en
una medición continua.

Al cotejar las 82 filas oficiales después del backfill, el mapeo inicial tuvo
mediana de **649 s** de diferencia en `Idle + Drive` y p75 de **1394 s**;
60/82 quedaron dentro del 10 % de las horas encendidas oficiales. Los peores
casos aún difieren en varias horas. En una prueba de mapeo alternativo,
«Alerta de Inmovilidad → Idle» y «Ignición Encendida → Stop» bajaron el
error medio total de **2960 a 1286 s**, pero empeoraron 8 pares
unidad/día; fueron evaluados sobre los mismos días usados para elegirlos.
No se adopta ese ajuste como regla universal sin una validación independiente.

En particular, las horas **encendidas** no prueban por sí mismas las horas
**trabajadas en un área**. Una unidad puede trabajar tres horas y permanecer
estacionada el resto del día; según Carlos, apagada puede emitir señal cada
2–5 horas. No se debe interpretar el tiempo entre esas señales como trabajo,
ni un hueco sin puntos como una visita o una detención confirmada.

## Auditoría en vivo del 03/12/2026 (no validación independiente)

Se ejecutó en Pomalca `Auditoría de cálculo GPS vs Zonar` sobre las 44
unidades: 41 tienen cierre y puntos calculables, 3 no tienen cierre. **38/41**
presentan una diferencia agregada de distribución de estados ≤5 % del día
(la mitad de la suma de las tres diferencias absolutas, dividida entre
86 399 s); **3/41** la superan: `BPH-816` 6,2 %, `BPI-733` 5,3 % y
`M8E-889` 19,3 %. **8/41** superan 50 % al menos en un estado si se divide
su diferencia por el tiempo *oficial de ese estado*. Son denominadores
distintos: por ejemplo una diferencia de 4 min en un Idle oficial de 2 min
produce >100 % aunque represente <1 % del día.

**21/41** presentan <50 % del día entre puntos separados por ≤10 minutos.
Que `7081-FK` difiera solo 0,3 % del día pese a tener apenas 20,7 % de
tramos cortos **no prueba** continuidad: el cálculo prolonga estados durante
23 huecos. `CAT0140` y `T8F-909` coinciden en 24 h de Stop con 0 % de
tramos cortos: sería engañoso describirlo como medición equivalente a
Zonar. El caso más discordante (`M8E-889`) tiene 65,2 % de tramos cortos,
19 huecos y 19,3 % de discrepancia diaria. No se ha reemplazado el
clasificador por una variante entrenada en estos mismos días.

## Reproducir la comparación

Con credenciales configuradas **fuera del repositorio** y acceso de solo
lectura a Zonar/Agrilux:

```text
cd agentes/zonar
node diag-horas-oficiales.mjs
node diag-mapeo-final.mjs
```

Las primeras cifras son del cálculo diagnóstico contra el cierre oficial.
No exponen coordenadas ni modifican datos. El backfill ya ejecutado no es
parte de este procedimiento y no se debe repetir por defecto.

## Pendiente para homologación

- `Reportes → Zonar → Auditoría de cálculo GPS vs Zonar` compara por
  unidad/día los tres cierres con el cálculo actual, su diferencia absoluta
  y porcentual y la fracción del día entre puntos separados por ≤10 minutos.
  En días con huecos, el cálculo local **prolonga** un estado y supone Stop
  en los bordes; esos segundos se muestran como «no respaldados» y pueden
  explicar errores enormes. El comparador es una auditoría, no un ajuste que
  elige retrospectivamente la cifra más cercana.
- Obtener la **clasificación por punto/intervalo** que Zonar usa realmente
  para Stop/Idle/Drive, o una regla confirmada por el proveedor. La cadena
  `evento` de `GetUnitsHistory` no basta para reproducir exactamente el cierre.
- Contrastar días nuevos, con unidades que trabajan poco, se estacionan
  temprano o permanecen apagadas varios días.
- Hunter 360 necesita el mismo contraste independiente con su **reporte
  oficial**; el balance de su RPC sigue siendo derivado, no una cifra oficial.
- Para pagos en áreas, definir con Pomalca el criterio contractual (motor,
  desplazamiento, presencia en área o trabajo certificado) y documentar
  evidencia y excepciones. No declarar «horas cubiertas» a partir de una
  identidad contable de 24 h.
