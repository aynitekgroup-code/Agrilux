# Pendientes prioritarios de Agrilux

| Campo | Valor |
|---|---|
| Documento | Panel de control de asuntos urgentes y pendientes |
| Código | AGX-OPS-PEND-001 |
| Versión | 1.0 |
| Fecha de creación | 2026-12-17 |
| Última actualización | 2026-12-17 |
| Responsable | Por definir |
| Documento relacionado | [Registro del estado al 2026-12-17](../changes/REGISTRO_ESTADO_AGRILUX_2026-12-17.md) |

**Propósito.** Es la lista única de problemas por resolver antes de continuar con otras actividades. **Solo documenta y clasifica: ningún asunto se ha resuelto ni se ha investigado todavía.** El registro histórico del trabajo realizado está en el [registro general](../changes/REGISTRO_ESTADO_AGRILUX_2026-12-17.md).

Las evidencias se refieren a archivos y comandos del repositorio. **Este documento no contiene contraseñas, tokens ni secretos.**

---

## 1. Resumen de asuntos abiertos (corte 2026-12-17)

| Prioridad | Abiertos | IDs |
|---|---|---|
| **CRÍTICO** | 1 (condicional: depende de si se ejecutó el script) | P1 |
| **ALTO** | 3 | P2, P3, P4 |
| **MEDIO** | 12 | P5, P6, P7, P8, P9, P10, P11, P12, P13, P15, P17, P18 |
| **BAJO** | 2 | P14, P16 |
| **Total abiertos** | **18** | |
| Resueltos | 0 | |

Estado de los 18 asuntos: todos **PENDIENTE**. Ninguno tiene investigación iniciada.

**Orden de atención sugerido** (propuesta, la decisión es tuya): P1, luego P2 y P15 (antes de cualquier commit), luego P11.

---

## 2. Sistema de seguimiento

### Estados permitidos

| Estado | Significado |
|---|---|
| PENDIENTE | Identificado; sin trabajo iniciado |
| EN INVESTIGACIÓN | Se está reuniendo evidencia |
| EN CORRECCIÓN | Hay una corrección en curso |
| PENDIENTE DE VALIDACIÓN | Se aplicó una corrección; falta comprobarla |
| RESUELTO | La corrección está **comprobada con evidencia** |
| DESCARTADO CON EVIDENCIA | Se demostró que no aplica; la evidencia queda registrada |

### Reglas

1. Un asunto **no pasa a RESUELTO** porque exista una propuesta de solución. Requiere evidencia de que se aplicó y se comprobó.
2. Cada asunto tiene una **acción verificable**.
3. Cada cambio de estado registra su **fecha** en la sección 6.
4. Al resolver un asunto se **conserva** su fila, su historial y su evidencia. No se borra.
5. Si un asunto depende de una decisión de la persona responsable, aparece en la sección 4 y no avanza sin ella.
6. Los asuntos de **seguridad** (P1, P11, P17) no se mezclan con mejoras opcionales (sección 5).
7. No se eliminan asuntos antiguos sin dejar constancia en la sección 6.
8. No se escriben secretos en este documento, ni siquiera de forma parcial.

---

## 3. Tabla de pendientes

Fecha de la última actualización de cada fila: **2026-12-17**, salvo que se indique otra.

### CRÍTICO / ALTO

| ID | Prioridad | Tema | Descripción | Riesgo | Acción recomendada | Estado |
|---|---|---|---|---|---|---|
| **P1** | CRÍTICO (condicional) | Posible contraseña temporal expuesta en el repositorio | `scripts/create-auth-users.js` (línea 16, constante `TEMP_PASSWORD`) contiene una contraseña temporal **literal** en código versionado desde el commit `258c2f3`. El script, con la clave `service_role`, crea una cuenta en Supabase Auth por cada fila de `usuarios`, con correo ya confirmado y esa misma contraseña. **Se desconoce si el script se ejecutó.** No se copia la contraseña en este documento. Un escaneo de patrones de claves (JWT, `sk-`, `ghp_`, etc.) en archivos versionados no encontró otros secretos | Si se ejecutó en producción y las cuentas no cambiaron de contraseña, cualquiera con acceso al repositorio podría iniciar sesión en esas cuentas | 1) Averiguar si se ejecutó y contra qué proyecto (historial de uso, registros de Auth en Supabase). 2) Si se ejecutó: determinar qué cuentas conservan la contraseña y decidir rotación o restablecimiento forzado. 3) Aparte, decidir cómo sacar el valor del código (variable de entorno o contraseña aleatoria por usuario). 4) Añadirlo a `SECURITY_POLICY.md` (hoy no figura). **No se ha tocado ni el script ni Supabase** | PENDIENTE |
| **P2** | ALTO | Documentos presentes en Git, ausentes del árbol de trabajo | 12 archivos figuran como eliminados y no existen en ninguna otra ruta: `cambios.md` (raíz), `docs/README.md`, `docs/ARCHITECTURE.md`, `docs/PRESENTACION_AGRILUX.md`, `docs/arquitectura-agrilux.html`, `docs/sentinel-ai-mvp.md`, `docs/sentinel-api-esp32.md`, `docs/sentinel-arquitectura-2026-12-08.md`, `docs/sentinel-manual-instalacion.md`, `docs/tdr-pomalca-geocercas-auditoria.md`, `docs/zonar-cobertura-balance.md`, `docs/zonar-horas-estado.md`. Siguen en el commit `04a70b5`. Hay referencias a ellos desde código: `src/lib/zonarHorasEstado.js:9`, `supabase/functions/sentinel-whatsapp/index.ts:14`, `scripts/generar_pdf_reunion_pomalca.py`. Los documentos V1 citan el de Sentinel | Perder documentación (en particular de Sentinel, Zonar y arquitectura) por un commit con `git add -A`; referencias a archivos inexistentes; hechos de la V1 apoyados en fuentes no accesibles | Revisar uno por uno y decidir: **recuperar**, **archivar** (otra carpeta) o **eliminar intencionalmente** (con constancia). No restaurar ni borrar hasta decidirlo | PENDIENTE. **Depende de una decisión tuya** |
| **P3** | ALTO | Enlace roto en el README | `README.md` (línea 257) enlaza `docs/README.md`, que no existe en el árbol (es parte de P2). Además, el README describe esa ruta como "histórico que se conserva" | La puerta de entrada tiene un enlace roto y una afirmación inexacta | Corregir o retirar el enlace según lo que se decida en P2, y revisar el resto de la documentación de entrada | PENDIENTE (depende de P2) |
| **P4** | ALTO | Estándares de codificación duplicados | `docs/development/CODING_STANDARDS.md` y `docs/ESTANDARES_CODIFICACION_AGRILUX.md` cubren el mismo tema. Diferencias: `ESTANDARES` dice "NO DEBE haber `catch` vacío" (E1) y "los `console.log` NO DEBEN llegar a un commit" (E4); `CODING_STANDARDS` los marca como RECOMENDACIÓN. Solo `CODING_STANDARDS` declara prevalecer | El equipo puede seguir la regla más laxa o la más estricta según qué documento lea | Definir **una** fuente oficial (propuesta: `CODING_STANDARDS.md`), marcar el otro como superado o integrarlo, y decidir el nivel de E1 y E4 | PENDIENTE. **Depende de una decisión tuya** |

### PRIORIDAD MEDIA

| ID | Prioridad | Tema | Descripción | Riesgo | Acción recomendada | Estado |
|---|---|---|---|---|---|---|
| **P5** | MEDIO | Normalización de carpetas | Existe `docs/Auditcs/` (errata). Las instrucciones y el README prevén `docs/audits/`, que no existe | Enlaces y documentos que apuntan a rutas distintas | Decidir el nombre definitivo (propuesta: `docs/audits/`) y renombrar en una tarea aparte, actualizando el README | PENDIENTE. Depende de una decisión tuya |
| **P6** | MEDIO | Referencias documentales antiguas | Rutas antiguas en `PLAN_MEJORA_TECNICA_AGRILUX.md` (6 rutas), `SYSTEM_ARCHITECTURE.md` (§14, menciona la copia `docs/Arquitecture/`, que ya no existe), el README y unas 18 rutas en documentos de `docs/changes/` y `docs/Auditcs/` | Referencias que llevan a archivos inexistentes | Actualizar después de cerrar P2 y P5. En los informes históricos, usar una nota fechada (no reescribirlos) | PENDIENTE (depende de P2 y P5) |
| **P7** | MEDIO | Inconsistencias en la planificación | (a) `DEPLOYMENT_GUIDE.md` §12 usa "Etapa 1 a 8" con contenido distinto de las etapas de `PLAN` §15. (b) `PLAN` §13.1 dice que Hunter y Zonar están "en producción" mientras los V1 los marcan parcial y no verificado. (c) `PLAN` §3.4 dice "23 de los 76 scripts" pero son 23 archivos entre scripts y migraciones (76 + 3) | Confusión al citar etapas; afirmación sin verificar | Alinear la numeración de etapas, la redacción de Hunter y Zonar con la de los V1, y el denominador | PENDIENTE |
| **P8** | MEDIO | Métricas históricas desactualizadas | `Modularizacion-2026-12-15-fase-1C4-tests.md` (líneas 5 y 277) dice que 1C.7b está pendiente de auditoría (ya está comiteada en `04a70b5`); `Modularizacion-2026-12-14-fases-1A-a-1C3.md` (línea 156) da una base de 393 pruebas y 912,89 KB; `Cambios-2026-12-12.md` (línea 22) dice "104/104" cuando la medición fue 391/391 | Lectores toman cifras viejas como actuales | Añadir **notas fechadas** de actualización. No alterar los resultados originales | PENDIENTE |
| **P9** | MEDIO | Control documental | `PLAN_MEJORA_TECNICA_AGRILUX.md` y `ESTANDARES_CODIFICACION_AGRILUX.md` no tienen sección de control (versión, estado, responsable) como los 9 V1 | Formato inconsistente | Decidir si lo necesitan o si se integran (ver P4) | PENDIENTE. Depende de una decisión tuya |
| **P10** | MEDIO | Arquitectura de módulos | Las rutas `/gestion/sensores-agricolas` y `/gestion/vehiculos-flota` renderizan el mismo componente `AgroTrackPomalca` (nombre específico de un cliente). La arquitectura no lo explica | Se puede creer que existe un módulo de sensores propio | Documentar la relación en `SYSTEM_ARCHITECTURE.md` y aclarar el alcance de "Sensores agrícolas" | PENDIENTE |
| **P11** | MEDIO (ver nota) | Seguridad de Supabase y API | (a) No se revisó la autorización de ningún endpoint de `api/` en detalle. (b) El RLS real en producción **no se ha verificado**: solo se contaron scripts (12 archivos con `enable row level security`). (c) **Confirmado:** los 12 endpoints envían `Access-Control-Allow-Origin: *`. (d) Varios endpoints llaman a servicios de IA de pago sin evidencia de limitación de uso | Exposición de datos entre empresas o uso abusivo de la API, **sin medir** | Hacer una matriz endpoint, autenticación y rol; inventariar tablas y políticas contra el proyecto real; revisar CORS por endpoint (la app nativa necesita llamar al dominio de producción). Separar lo **confirmado** (CORS) de lo **por verificar en producción** (autorización, RLS) | PENDIENTE. **Nota:** la auditoría de seguridad lo calificó "alto (no medido)". Tú lo colocaste en MEDIO. Decisión: ¿se sube la prioridad? |
| **P12** | MEDIO | Script de despliegue con `git add -A` | El script `deploy` de `package.json` ejecuta `npm run build && git add -A && git commit … && git push` sin revisión | Comitear y publicar archivos no deseados, incluidas las 30 eliminaciones actuales | No usarlo hasta decidir su reemplazo; definir un flujo con revisión | PENDIENTE |
| **P13** | MEDIO | Binarios versionados | Dos APK (27 MB: `Agrilux-2026-11-30-1b9e961.apk`; 13 MB: `public/agrilux.apk`), una presentación `.pptx` y una cotización `.docx` están en Git | Historial pesado; posible información comercial en el repositorio | Decidir almacenamiento externo. Reescribir historial requiere autorización expresa | PENDIENTE. Depende de una decisión tuya |
| **P15** | MEDIO | Cambios sin commit | Hay 30 eliminaciones y 9 entradas no rastreadas (la reorganización de `docs/` y los documentos nuevos) sin confirmar en Git | Pérdida de trabajo o commit mezclado | Decidir cuándo y cómo comitear, en commits separados (reorganización, documentos V1, esta tarea), añadiendo archivos por nombre | PENDIENTE. Depende de una decisión tuya |
| **P17** | MEDIO | Respaldos y monitoreo sin verificar | No hay evidencia de la política de respaldos de Supabase, de pruebas de restauración, ni de registro de errores o alertas en producción | Pérdida de datos o fallos sin detectar | Verificar en los paneles de Supabase y Vercel; documentar y probar la restauración | PENDIENTE |
| **P18** | MEDIO | Comprobación visual de 1C.7b | La fase 1C.7b (commit `04a70b5`) toca `FleetMap.jsx` (1 línea de import). Nadie ha comprobado en navegador que la capa roja y verde de visitas de paso se dibuja igual | Regresión visual no detectada por las pruebas | Comprobación manual en navegador del mapa con la capa de paso activa | PENDIENTE DE VALIDACIÓN. Depende de una persona con acceso a datos y navegador |

### BAJO

| ID | Prioridad | Tema | Descripción | Riesgo | Acción recomendada | Estado |
|---|---|---|---|---|---|---|
| **P14** | BAJO | Plantillas de variables de entorno duplicadas | Tres plantillas versionadas: `.env.example`, `env.example` y `env (3).example`. El `.env.example` tiene valores de ejemplo (marcadores, no secretos) | Que se actualice una y las otras queden desfasadas | Elegir una (propuesta: `.env.example`) y retirar las demás con autorización | PENDIENTE |
| **P16** | BAJO | Dependencias sin uso o residuales | `firebase` (en `package.json`) no se importa en `src/`, solo en dos scripts de migración. `typescript` está sin `tsconfig`. En `node_modules` existe `@electric-sql/pglite`, que no figura en `package.json` | Superficie de dependencias innecesaria | Confirmar con el equipo; cualquier cambio de dependencias requiere autorización | PENDIENTE |

---

## 4. Decisiones que dependen de ti

| Asunto | Decisión pendiente |
|---|---|
| P1 | Si el script se ejecutó, y qué hacer con las cuentas afectadas |
| P2 | Qué hacer con cada uno de los 12 documentos: recuperar, archivar o eliminar |
| P4 | Cuál es la fuente oficial de estándares y el nivel de E1 y E4 |
| P5 | Nombre definitivo de la carpeta de auditorías |
| P9 | Si el plan y la guía ampliada necesitan control documental |
| P11 | Si se sube su prioridad |
| P13 | Qué hacer con los binarios versionados |
| P15 | Cuándo y cómo comitear la reorganización |

---

## 5. Mejoras planificadas (no urgentes, fuera de este seguimiento)

No son pendientes de seguridad ni de consistencia. Están descritos en [`PLAN_MEJORA_TECNICA_AGRILUX.md`](../PLAN_MEJORA_TECNICA_AGRILUX.md): fase 1C.8 (acceso a datos), capa de repositorio (2A), caché de servidor (2B), descomposición de `FleetMap.jsx` (3), integración continua, linter y formateador, entornos separados y migraciones versionadas. No se registran aquí para no mezclarlas con los asuntos abiertos.

---

## 6. Historial de cambios de estado

| Fecha | ID | Cambio | Evidencia |
|---|---|---|---|
| 2026-12-17 | P1 a P18 | Creados todos en estado PENDIENTE a partir de la auditoría de consistencia del 2026-12-17 y del estado de Git | `git status`, informe de auditoría de sesión |
| 2026-12-17 | — | Antecedente: el archivo accidental `tatus` se eliminó (commits `22789e5` y `f3c1068`). **Resuelto antes de este panel; no figura como pendiente** | `git log --diff-filter=D -- tatus` |

Cuando se resuelva un asunto, se añade aquí una fila con fecha, nuevo estado y evidencia. La fila del asunto en la sección 3 no se borra.

---

## 7. Enlaces

- Registro de cambios y estado: [`REGISTRO_ESTADO_AGRILUX_2026-12-17.md`](../changes/REGISTRO_ESTADO_AGRILUX_2026-12-17.md)
- Política de seguridad: [`SECURITY_POLICY.md`](../security/SECURITY_POLICY.md)
- Plan de mejora: [`PLAN_MEJORA_TECNICA_AGRILUX.md`](../PLAN_MEJORA_TECNICA_AGRILUX.md)

## 8. Historial del documento

| Versión | Fecha | Cambios |
|---|---|---|
| 1.0 | 2026-12-17 | Primera versión |
