# Control remoto con el formato de Zonar — 08/12/2026

Sección **Control remoto** de Agrilux (`AgroTrackPomalcaPage`, `section === 'corte'`).
Reemplaza el `PanelSinDatos` por una réplica del panel de
**Zonar → Mapas → Control Remoto**.

## Qué muestra Zonar (capturado el 08/12/2026)

El panel de Zonar es una tarjeta simple, sin tabla ni bitácora:

```
Control Remoto
┌──────────────────────────────┐
│  Seleccione la Unidad     ▾  │   ← PLACA/AREA (p. ej. 1414-1K/APS31)
│  Seleccione la Salida     ▾  │   ← se llena al elegir la unidad
│                    [✓ Enviar]│
└──────────────────────────────┘
```

- La unidad se identifica como **`PLACA/AREA`** (mismo criterio que los reportes de combustible).
- La segunda lista la devuelve el **rastreador de la unidad** (`UnitsController → UnitsOutputs`).
- Al pulsar **Enviar** Zonar lanza la orden (`UnitsOutputsSend`) y muestra un aviso de éxito o error.
- Zonar **no muestra historial de órdenes** en este panel.

### Salidas observadas en la cuenta de Pomalca

En las 9 unidades revisadas (camiones, seguridad, sanidad, gerencia, dron) Zonar expone
siempre las mismas dos salidas:

| Salida | Mensaje |
|--------|---------|
| `Inhabilitar Ignicion` | 112 |
| `Habilitar Ignicion` | 113 |

No se observó ninguna unidad con salidas distintas.

## Qué replica Agrilux

- El **mismo panel**: combo de unidad, combo de salida y botón **Enviar**, con la etiqueta
  `PLACA/AREA` cuando la unidad tiene área real y **solo la placa** cuando no la tiene
  (no se inventan áreas).
- Una **confirmación** antes de enviar («Se enviará … a …») para evitar un clic accidental.
- Una **bitácora de la sesión** (Hora · Unidad · Acción · Origen · Estado) que Zonar no muestra,
  útil como trazabilidad de la demostración.
- Cinta visible **«Demostración · sin comando real»** y aviso permanente: Agrilux todavía no
  tiene un canal de comandos conectado ni una tabla auditada de órdenes, así que **no se envía
  ningún comando físico al vehículo**.

## Reglas que se respetan

- **No ejecuta nada solo.** Al abrir la sección solo se listan las unidades; la orden se registra
  únicamente cuando el usuario la confirma.
- **Placa/área, nunca códigos internos.**
- **No se inventan datos:** si la unidad no tiene área, se muestra la placa; las salidas son
  exactamente las que expone Zonar (`Inhabilitar/Habilitar ignición`).
- El registro vive **solo en la sesión** (no hay persistencia): recargar la página lo borra.

## Límites

- **Sin canal real:** falta que el rastreador acepte comandos desde Agrilux y una tabla de órdenes
  auditada en Supabase. Mientras tanto el envío es de demostración.
- **Muestreo:** se consultaron 9 de las 44 unidades; no se verificó una por una que todas
  compartan las mismas dos salidas.
- La orden no cambia el estado de bloqueo de la consola (`blockedIds`/`pendingIds`): ese flujo
  sigue siendo el del `RemoteCutModal` existente.

## Archivos

- `src/components/gestion/fleet/RemoteControlZonar.jsx` — panel, confirmación y bitácora.
- `src/lib/controlRemotoDemo.js` — salidas, etiqueta `PLACA/AREA`, orden de demostración.
- `src/modules/gestion/AgroTrackPomalcaPage.jsx` — monta la sección (ya no usa `PanelSinDatos`).
- `tests/controlRemotoDemo.test.mjs` — 7 pruebas: salidas de Zonar, `PLACA/AREA` sin inventar,
  filtrado de unidades, hora, orden de demostración y validaciones.

## Verificación

- `npm test` → **340 pruebas, 0 fallos** (7 nuevas).
- `npm run build` → OK.
