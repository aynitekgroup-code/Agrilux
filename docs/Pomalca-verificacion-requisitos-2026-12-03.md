# Pomalca: verificación de requisitos — 03/12/2026

Estado: **cumplimiento parcial; no presentar como aceptación completa del TDR**.
La revisión se basa en el código y las pruebas automatizadas, no en una prueba
funcional con el cliente ni en datos de producción de esta fecha.

Actualización posterior: entradas/salidas, kilómetros diarios Zonar y actividad
Hunter también tienen solicitud bajo demanda. Paradas observadas, LatLon y
actividades detalladas leen posiciones sin muestreo mediante cursor, con máximo
de 24 horas y 5000 posiciones; una lectura durante una importación concurrente
no es una instantánea transaccional. Falta verificar en producción la RLS,
rendimiento y paridad de estas lecturas con los proveedores.

| Requisito | Estado | Alcance y pendientes |
|---|---|---|
| Reportes solo a solicitud | Parcial | Varios reportes esperan el botón. Tras solicitar, cambiar filtros o rango puede volver a consultar. Auditar las demás pantallas, incluidas matrices de geocercas y lotes. |
| La pantalla no debe reiniciarse sola | Parcial | El mapa ya no reencuadra por cambios de coordenadas; hay opción de intervalo manual. La actualización en vivo sigue recibiendo eventos y falta validación visual con el cliente. |
| Placa, unidad, área y geocerca | Parcial | Se separan placa, unidad y área en el catálogo y en dos reportes Zonar. LatLon y actividades detalladas calculan geocerca con coordenadas y polígonos disponibles. Faltan columnas o fuentes para otros reportes, incluidos alertas y agregados; no se debe atribuir una geocerca arbitraria a varias posiciones. Revisar también paridad de Hunter y Zonar. |
| Encabezados estáticos | Parcial | La tabla del catálogo mantiene visible su cabecera al desplazarse. Otras tablas ya tienen cabecera fija; siguen pendientes las matrices dinámicas de geocercas/lotes y kilómetros diarios y sus Excel. Fijar solo cuatro divisiones descartaría otras geocercas, por lo que requiere un diseño que conserve todos los datos. |
| Los 18 reportes del TDR | Pendiente | El inventario contiene pantallas con fuentes incompletas o sin fuente. Debe validarse cada reporte, sus datos y exportaciones con el TDR y el cliente antes de dar conformidad. |

No se modificaron geometrías para estos cambios. El criterio de ausencia sigue
siendo «Sin dato», no una posición, velocidad o actividad inventada.
