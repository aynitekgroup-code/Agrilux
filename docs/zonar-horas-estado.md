# Horas Zonar: contraste con el reporte oficial

El reporte de **Eventos resumidos** de Agrilux usa las filas del reporte 4
oficial de Zonar (`zonar_eventos_oficiales`). Una fila completa corresponde a
un día cerrado en hora de Perú; sin fila oficial, muestra «Sin dato oficial».
No se sustituyen esos valores por un cálculo local para facturación.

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
