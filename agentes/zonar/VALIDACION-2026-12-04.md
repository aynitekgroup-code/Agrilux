# Validación parcial Zonar → Agrilux (04/12/2026)

- `1414-1K`, 03/12: 1086 marcas devueltas por Zonar frente a 788 existentes
  inicialmente. La reconciliación añadió 263 instantes ausentes; la segunda
  ejecución añadió 0. Permanecen 35 casos ambiguos, sin modificación.
- Tras recuperar las marcas, en 05:56–06:10 hora de Perú constan puntos
  observados (56, 67, 61, 72, 70, 69, 46, 40 y 33 km/h). La tabla diaria
  tiene visitas de paso a Zanjon IB (06:02:27–06:03:17), Distrito Tuman
  (06:03:17–06:07:28) y La Punta (06:07:28–06:10:27). Esas entradas/salidas
  se basan en marcas registradas; no demuestran la trayectoria exacta entre
  puntos ni equivalencia con el tiempo oficial de división de Zonar.
- La simulación de 44 unidades × 2 días cerrados completó la lectura sin
  fallos. La aplicación posterior procesó 88 unidad/día e insertó 15 414
  posiciones reales faltantes; dejó 7638 marcas dudosas sin escribir. La
  segunda auditoría de los 88 unidad/día encontró **0 faltantes** y conservó
  los conflictos. Un latido o una tarea programada no prueba cobertura futura.
- Stop observado suma solo intervalos de hasta diez minutos entre dos eventos
  consecutivos `Estacionado`/`Apagado`. El RPC se probó con `1414-1K` el
  03/12: 51 002 segundos observados tras recuperar posiciones. Un rango que
  cruza medianoche separó correctamente 180 s del 02/12 y 147 s del 03/12.
  No es el resumen oficial Stop/Idle/Drive de Zonar y no se ha cotejado con
  una captura del mismo día.
- `Ver más` conserva la elección del usuario aunque cambie la referencia a
  las filas. Pruebas automáticas y compilación pasan; la interacción en
  producción todavía debe verificarse con sesión iniciada.

Pendiente: resolver los conflictos de telemetría mediante fuente del proveedor,
verificar visitas abiertas entre días y comparar el reporte oficial Zonar del
mismo día/unidad. No se ajustaron polígonos ni se asignó un hueco sin evidencia.
