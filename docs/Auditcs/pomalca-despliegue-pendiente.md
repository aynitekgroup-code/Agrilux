# Activación pendiente: Hunter 360 y partes de Pomalca

El repositorio incluye correcciones y la interfaz, **pero no demuestra que
las Edge Functions nuevas ni la migración de partes estén instaladas** en la
base de producción. La CLI local devuelve `Invalid access token`. No pagar
maquinaria a partir del balance diagnóstico.

## 1. Autorizar CLI sin publicar secretos

Desde una terminal privada con permisos de propietario de Agrilux:

```powershell
supabase login
supabase projects list
```

Usar un token personal vigente obtenido en Supabase → Account → Access
Tokens. Si una sesión anterior usa un token inválido, cerrar esa sesión
local y volver a iniciar la CLI. **No poner tokens, claves de servicio ni contraseña Hunter en Git,
capturas, mensajes ni SQL guardado.** Confirmar que el proyecto es
`rtznwwggggjcjfjzqsax`. Si `projects list` sigue fallando, revisar la
organización/proyecto y revocar el token viejo antes de continuar.

## 2. Desplegar funciones Hunter (antes que el cron)

En la raíz del repositorio, con acceso autorizado:

```powershell
supabase functions deploy hunter-recorrido --project-ref rtznwwggggjcjfjzqsax
supabase functions deploy hunter-sincra-dia --project-ref rtznwwggggjcjfjzqsax
supabase functions deploy hunter-recupera-dia --project-ref rtznwwggggjcjfjzqsax --no-verify-jwt
```

`hunter-recupera-dia` usa `x-cron-secret`, no sesión de usuario; **solo esa
función** debe permitir solicitudes sin JWT en el gateway y verifica el
secreto dentro de la función. Verificar que el proyecto ya tiene
`EMPRESA_ID`, `HUNTER_USER`, `HUNTER_PASSWORD`, `CRON_SECRET` y
`SUPABASE_SERVICE_ROLE_KEY` como secretos de funciones sin mostrar valores.
Probar una recuperación manual con un lote pequeño, día cerrado y confirmar
`ok`, `unidades`, `guardadas`, `fallos=0`; no confundir `guardadas=0` con
ausencia de actividad sin mirar el reporte original.

**No ejecutar** `supabase db push` aquí: hay otra migración pendiente
`202612050001_sentinel.sql`, no validada para Pomalca.

## 3. Aplicar únicamente la migración de partes

En el SQL Editor del **proyecto de producción correcto**, revisar y ejecutar
el contenido completo de
`supabase/migrations/202612050002_partes_maquinaria.sql`. La transacción
crea tablas/RPC y lectura RLS, no partes ni pagos. Comprobar previamente
que existen `onboarding_es_miembro(uuid)` y `onboarding_es_admin(uuid)`.
No ejecutar la migración Sentinel al realizar este paso.

Probar con **dos cuentas reales de prueba** miembros de Pomalca:

1. Miembro activo A presenta un turno ya terminado; se guarda pendiente con
   folio y aparece una entrada `presentado` en la auditoría.
2. A intenta aprobar: debe fallar incluso si A también es administrador.
   Miembro no administrador intenta aprobar: debe fallar.
3. Administrador B (distinto de A) rechaza con motivo; el original queda
   inmutable. A puede presentar otro parte para el mismo turno rechazado.
4. B aprueba el nuevo parte con horas dentro del turno. Un segundo intento
   debe fallar; `revisado_por` debe ser B y la auditoría contener `aprobado`.
5. Dos partes pendientes/aprobados con turnos solapados del mismo equipo
   deben rechazarse. Otra empresa no puede leer los partes de Pomalca ni
   usar sus RPC sobre la empresa de Pomalca.
6. El Excel de `Otros → Partes de campo` debe contener **solo aprobados**;
   contrastar segundos exactos, folio, ID de parte y aprobador. No se trata
   de una orden de pago. Si alguna prueba falla, detener su uso.

## 4. Recuperación y contraste de Hunter

**Estado verificado al 06/12/2026:** la función `hunter-recupera-dia` fue
desplegada desde el panel de Supabase con `soloResumenesFaltantes: true`. Si
el lote ya tiene resumen, no inicia sesión en Hunter y lo informa en
`omitidas`. Prueba real: 04/12, `offset=20`, 5 unidades → 10.503 posiciones
guardadas, 5 resúmenes nuevos y 0 fallos. Los resúmenes del 04/12 pasaron de
20 a 25 de 80.

El cron anterior se reemplazó por 20 trabajos `agrilux-hunter-recupera-dia-000`
… `-095`, entre 11:30 y 11:49 UTC (6:30–6:49 Perú), de 5 unidades por lote,
con destino `hunter-recupera-dia` y el mismo secreto (nunca se imprimió).
`cron.max_running_jobs` = 32 y hay 25 trabajos: no se alcanza el límite.

**Cobertura medida al 06/12/2026:** el 04/12 tenía 60 de 80 unidades sin
resumen guardado (20 con resumen: 16 con datos y 4 con duración cero); tras
la prueba quedaron 25 con resumen. El 05/12 no tenía ningún resumen (80 de
80) pese a existir 10.539 posiciones de 68 equipos; no se ejecutó su
recuperación. Ver `docs/hunter-geocercas-paridad-2026-12-06.md`.

También figura `agrilux-hunter-prueba-5min` activo cada minuto y llama a
`hunter-envivo`, mientras `agrilux-hunter-muestreo` llama cada diez minutos a
`hunter-muestreo`. Son tareas distintas; confirmar su finalidad y latidos
antes de modificar o desactivar cualquiera de ellas. No publicar el contenido
de `cron.job.command`, pues puede contener secretos.

El cron ya está aplicado siguiendo `scripts/cron-hunter-recupera-6h30.sql`:
20 trabajos de cinco unidades (hasta 100 equipos). El secreto se tomó del
trabajo anterior dentro del SQL Editor y no se mostró ni se guardó. Aun así,
comprobar `cron.job_run_details`, las respuestas HTTP y los fallos por lote
durante los primeros días: una respuesta HTTP 200 no acredita cobertura de
toda la flota. Si hay más de 100 equipos, adaptar lotes y horarios antes de
ampliar. El 05/12 sigue sin resumen; la recuperación automática solo actúa
sobre el día anterior.

Pedir a Hunter una exportación privada por equipo/día (incluido un día con
>1000 puntos) y comparar conteos, horas, paradas y huecos con los reportes de
Agrilux. No declarar paridad oficial ni horas pagables hasta documentar
las diferencias. Probar también un usuario Pomalca en mapa: última
posición **observada**, antigüedad y ausencia de señal, sin interpolación.
