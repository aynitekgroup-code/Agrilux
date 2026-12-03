# Auditoría inicial de Agrilux — 03/12/2026

Alcance limitado: navegación en la sesión de Pomalca, lectura de código,
`npm audit --omit=dev`, compilación y pruebas. No es una auditoría completa
de seguridad ni una certificación de los datos o de los requisitos del TDR.

## Comprobaciones

- Los mapas de Zonar y Hunter abrieron y mostraron unidades y geocercas.
  No se contrastó su ubicación con las plataformas proveedoras.
- El reporte de actividad Zonar abrió con «Calcular reporte» desactivado
  mientras faltaba rango. La automatización del navegador falló al intentar
  escogerlo: el cálculo y Excel no se verificaron de extremo a extremo.
- Sin errores de consola ni solicitudes fallidas registradas en la revisión
  acotada inicial del mapa. No implica que no existan otros errores.
- Corregido: en velocidades Hunter, una muestra con velocidad ausente ya no
  une dos tramos de exceso ni inventa duración entre ellos.

## Dependencias: requiere seguimiento

`npm audit --omit=dev` informó 15 paquetes afectados: dos críticos, siete altos
y seis moderados. Estas cifras son paquetes en el árbol, no incidentes ni
pruebas de explotación. `npm ls` identificó:

- `cross-spawn` 7.0.6 y `tar` 7.5.22 a través de Capacitor CLI (herramientas
  de compilación); `websocket-driver` 0.7.5 vía Firebase.
- `xlsx` 0.18.5 tiene avisos altos y npm no propone arreglo automático. La
  aplicación lee archivos con `XLSX.read` en `src/lib/agrotrackPosiciones.js`:
  tratar los archivos recibidos de terceros como no confiables y evaluar
  migración o versión corregida de fuente oficial con pruebas de importación.
- `react-router-dom` 6.30.6 arrastra avisos de React Router; el arreglo
  sugerido requiere migración de versión principal y validación de rutas.
- El alcance real de los avisos de Firebase, WebSocket y herramientas de
  compilación debe verificarse por entorno y uso. No se ejecutó `npm audit
  fix --force`: puede introducir cambios incompatibles.

También sigue pendiente rotar la credencial administrativa expuesta con
anterioridad. No incluir credenciales ni datos de ubicación en este documento.
