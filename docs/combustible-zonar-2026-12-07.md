# Control de combustible con el formato de Zonar — 07/12/2026

Sección **Control de combustible** de Agrilux (`AgroTrackPomalcaPage`, `section === 'combustible'`)
reconstruida con los **cinco reportes de combustible de Zonar**
(`Zonar → Reports → Sensors Reports`), mismos nombres de columnas, orden y unidades.

> Mientras no exista una fuente real de nivel de tanque en Supabase, las filas son de
> **demostración**: cada tarjeta lleva la cinta **«Datos de demostración»** y una nota al pie
> que lo deja explícito. El formato sí queda listo para conectar datos reales sin rehacer la UI.

## Reglas que se respetan

- **Solo se calculan cuando se piden.** Cada tarjeta usa `useSolicitudReporte` + `BotonCalcular`;
  hasta que el usuario pulsa «Calcular reporte» no se arma ninguna tabla (aparece
  `AvisoCalcularReporte`). Al pedirlo, cambiar fecha o unidad lo recalcula al instante porque el
  cálculo es local (no consulta la base).
- **Filtrado rápido.** El selector de unidad filtra en memoria; no hay llamadas por tecla.
- **Placa/área, nunca códigos internos.** Las filas se identifican como `PLACA/AREA`
  (p. ej. `PML-412/APS31`), igual que Zonar (`1414-1K/APS31`).
- **Un dato ausente es «—», no cero.** `numeroZonar(null)` devuelve `—`; la coma decimal es la
  de Zonar (`0,00`).

## Los cinco reportes

| # | Zonar | Tarjeta Agrilux | Columnas |
|---|-------|-----------------|----------|
| 1 | Fuel Availability (`reportid 127`) | Disponibilidad de combustible | Placa/Área · Fecha · Evento · Capacidad · Galones · Nivel disponible (%; galones) |
| 2 | Fuel Levels History / Detailed | Historial de niveles de combustible | Unidad · Conducido (km) · On: Horas · Cap. · Initial: Nivel · Fuel Raising: Veces/Galones · Fuel Dropping: Veces/Galones · Final: Nivel · Consumido · Fuel Economy: kpg / L/100 km |
| 3 | Fuel Levels Changes (`reportid 152`) | Cambios de nivel de combustible | Unidad · Fecha · Cambio (Subida/Bajada) · Antes · Después · Diferencia |
| 4 | Fuel Economy | Rendimiento de combustible | Unidad · Capacidad · Km conducidos · Galones iniciales · Cargados · Finales · Usados · Rendimiento (kpg) |
| 5 | Fuel Levels Efficiency (`reportid 153`) | Eficiencia de niveles de combustible | Año + Mes + Unidades/Grupos + Gráfico · Área/Unidad · Período · Km · Galones usados · kpg |

### Cabeceras de dos niveles (Fuel Levels History)

Zonar deja **sin texto** varias subcabeceras. En Agrilux se etiquetan para que la tabla se
entienda y se avisa en la tarjeta:

```
Unidad | Conducido (km) | On: Horas | Cap. | Initial: Nivel | Fuel Raising: Veces · Galones |
Fuel Dropping: Veces · Galones | Final: Nivel | Consumido | Fuel Economy: kpg · L/100 km
```

## Límites encontrados en el Zonar de Pomalca

- La cuenta **no tiene sensores de nivel**: todo reporta `0 Gals* / 0,00 / 0%`. Por eso
  *Fuel Levels Changes* sale **sin filas ni cabeceras** y *Fuel Levels Efficiency* **responde
  504 Gateway Time-out** (peticiones de 36–180 s). En esos dos casos las columnas de Agrilux se
  **estimaron por analogía** con *History* y *Fuel Economy*; cada tarjeta lo dice.
- Zonar identifica la unidad como `PLACA/AREA`; no hay mapeo adicional que replicar.

## Archivos

- `src/components/gestion/fleet/FuelReportsZonar.jsx` — las 5 tarjetas, controles y tablas.
- `src/lib/combustibleDemo.js` — generadores deterministas de filas demo (formato Zonar).
- `src/modules/gestion/AgroTrackPomalcaPage.jsx` — monta la sección (ya no usa `PanelSinDatos`).
- `tests/combustibleDemo.test.mjs` — 6 pruebas: formato `PLACA/AREA`, coma decimal, `null → —`,
  determinismo, kpg = km/galones, agrupación por área con promedio ponderado y fecha/diferencia
  de *Changes*.

## Verificación

- `npm test` → **333 pruebas, 0 fallos**.
- `npm run build` → OK.
- Previsualización local (temporal, ya retirada): 5 tarjetas, tablas de 8/8/15/8/8 filas,
  filtro de unidad (8 → 1 fila), agrupación por área (7 áreas) y gráfico de barras, sin errores
  de consola.
