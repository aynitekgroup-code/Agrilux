# Ubicación por geocerca: Zonar y Hunter 360

## Criterio

- Cada fuente conserva sus propias unidades, posiciones y tiempos. Una
  geocerca describe dónde cayó un punto observado; no certifica dónde está una
  unidad después de perder señal.
- Mostrar la fecha y hora de la posición y distinguir la última ubicación
  conocida de una ubicación reciente. Sin coordenadas o sin geometría
  suficiente, mostrar «Sin dato»; no deducir permanencia durante huecos.
- Para una etiqueta única en puntos superpuestos, las RPC de estado priorizan
  campos antes de oficinas y oficinas antes de distritos. Los reportes de
  velocidad usan ahora esa misma prioridad y un desempate por nombre, con
  datos de cada proveedor por separado.
- Las visitas pueden pertenecer a varias geocercas superpuestas: una etiqueta
  única en pantalla no cambia la regla histórica de suma de visitas.

## Alcance y verificación pendiente

El cambio anterior solo unifica los reportes de velocidad en el navegador; no
modifica geometrías, visitas, RPC ni la selección de geocerca del mapa. La
coincidencia exacta con las RPC aún requiere validar el catálogo efectivo
(`incluir_reportes`), los puntos sobre bordes y la prioridad de polígonos
superpuestos. En particular, Zonar usa `ST_Contains` y Hunter `ST_Covers` en
los scripts de estado existentes; no se debe prometer igualdad en bordes sin
pruebas con los datos y funciones desplegadas.

Antes de editar polígonos, comparar recorridos reales de ambos proveedores con
imágenes de referencia y el catálogo vigente, registrar casos ambiguos y
respaldar cada geometría. Revisar Callejón, Cholocal y San Miguel con evidencia.
Validar por separado posiciones recientes, antiguas, ausentes, en el borde,
fuera de campos y en solapamientos, incluyendo medianoche de Perú. Verificar
cobertura temporal de Hunter y Zonar: sin muestras no es posible localizar una
unidad durante todo el día.
