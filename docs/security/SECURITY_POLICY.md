# Política de seguridad de Agrilux

## Control documental

| Campo | Valor |
|---|---|
| Nombre del documento | Política de seguridad de Agrilux |
| Código | AGX-SEG-001 |
| Versión | 1.0 |
| Estado | Borrador inicial |
| Fecha de elaboración | 2026-12-17 |
| Responsable | Por definir |
| Última actualización | 2026-12-17 |
| Documentos relacionados | [Plan de mejora técnica](../PLAN_MEJORA_TECNICA_AGRILUX.md) (sección 11) · [Arquitectura](../architecture/SYSTEM_ARCHITECTURE.md) · [Estándares de codificación](../development/CODING_STANDARDS.md) · [Estrategia de pruebas](../development/TESTING_STRATEGY.md) · [Guía de despliegue](../operations/DEPLOYMENT_GUIDE.md) · [Definition of Done](../development/DEFINITION_OF_DONE.md) |

**Convención de actualización.** Un cambio en una regla o en una restricción incrementa la versión y requiere aprobación de la persona responsable de seguridad (por definir). Los hallazgos de una revisión de seguridad se agregan a la sección 14, no se mezclan con las reglas.

**Alcance y límites de este documento.**
- Es una política **propuesta como línea base**. Describe reglas y el estado observado en el repositorio.
- **No se auditó la base de datos real, las políticas RLS desplegadas ni los paneles de Vercel y Supabase.** Todo lo que dependa de ellos figura como "Pendiente de verificación".
- ISO/IEC 27001 se usa como **orientación**. Agrilux no está certificado ni evaluado formalmente bajo esa norma, y este documento no declara conformidad.
- Este documento no modifica Supabase ni aplica políticas SQL.

---

## 1. Restricciones obligatorias del modelo de datos

Estas decisiones existentes **rigen para cualquier cambio**. No se pueden alterar sin autorización expresa y análisis previo.

| # | Restricción |
|---|---|
| R1 | **No se agrega `empresa_id` a la tabla `usuarios`.** |
| R2 | El contexto empresarial y las membresías se gestionan mediante **`empresa_miembros`**. |
| R3 | **`empresa_activa_id` es contexto de interfaz**, no un mecanismo de autorización del backend. |
| R4 | **No se modifican los tipos de `user_id` ni las relaciones existentes** sin autorización y análisis. |
| R5 | **Nunca se exponen claves `service_role` ni secretos en el frontend.** |
| R6 | Las políticas RLS **deben garantizar el aislamiento de datos entre empresas.** |

Cualquier cambio de esquema que se proponga es una **propuesta sujeta a análisis y migración controlada**, no una decisión aprobada.

---

## 2. Autenticación

| Aspecto | Estado verificado |
|---|---|
| Proveedor de identidad | Supabase Auth (`signInWithPassword`, `onAuthStateChange` en `src/lib/AuthContext.jsx`) |
| Sesión en el cliente | Gestionada por `supabase-js` |
| Cliente de Supabase | Único, en `src/lib/supabase.js`, con la clave **anónima** (`VITE_SUPABASE_ANON_KEY`) |
| Proxy | Las peticiones a `*.supabase.co` se reenvían por `/api/supabase-proxy` (reescritura en `vercel.json`) |
| Aprobación de usuarios | El perfil en `usuarios` tiene `status`; `isAprobado` se calcula en el cliente (`status === 'aprobado'` o `rol === 'admin'`) |
| Política de contraseñas, recuperación, verificación de correo, MFA | **Pendiente de verificación** (dependen de la configuración de Supabase Auth) |

**Reglas.**
1. Toda decisión de acceso a datos se toma en la base (RLS) o en el servidor. `isAprobado` y otras banderas del cliente son **solo de interfaz**.
2. No se implementa autenticación propia ni se guardan contraseñas fuera de Supabase Auth.
3. Las funciones de servidor que actúen en nombre de un usuario validan el token del usuario (por ejemplo, `Authorization: Bearer <token>`) antes de usar privilegios elevados.

---

## 3. Autorización, roles y membresías empresariales

| Elemento | Hecho verificado |
|---|---|
| Roles de empresa | `administrador`, `ingeniero`, `supervisor`, `operario` (constante `ROLES` en `src/lib/empresaApi.js`; columna `empresa_miembros.rol`) |
| Roles de usuario (plataforma) | Valores vistos en el código: `agricultor`, `admin` (tabla `usuarios`) |
| Cambios de miembros | Mediante RPC (`invitar_trabajador_empresa`, `modificar_miembro_empresa`) |
| Edición de empresa | El cliente exige `rol === 'administrador'` antes de actualizar (`AuthContext.jsx`). **Esto es una comprobación de interfaz;** debe respaldarla una política RLS |
| Empresa activa | `empresa_activa_id` en el estado del cliente y en `localStorage` (`agrilux_empresa_activa:<userId>`); se valida la membresía al cambiarla |

**Reglas.**
1. La pertenencia a una empresa se decide por filas de `empresa_miembros` con membresía activa. Ningún dato de empresa depende de `empresa_activa_id` para ser autorizado.
2. Un parámetro `empresa_id` enviado por el cliente es una **solicitud de filtro**, no una prueba de permiso. La base debe verificar la membresía.
3. Los permisos por rol (qué puede hacer cada rol) se definen y se prueban. La **matriz de permisos por rol está pendiente de documentar y verificar**.
4. El principio es el mínimo privilegio.

---

## 4. Supabase RLS

**Hechos del repositorio (búsqueda de texto, no auditoría de políticas):**
- De los scripts de `scripts/` y las migraciones de `supabase/migrations/`, 12 archivos contienen `enable row level security`, y 23 mencionan "row level security" en total.
- Los documentos de Sentinel registran 8 tablas `sentinel_*` con RLS activo y varias políticas, aplicadas en el proyecto de Supabase en la fecha de ese documento. Es información documental, no verificada hoy.
- 35 archivos usan `security definer`. De los scripts de `scripts/`, 33 mencionan `search_path`.

**Pendiente de verificación (no se pudo comprobar desde el repositorio):**
- Inventario real de tablas del esquema `public` con y sin RLS.
- Contenido de las políticas desplegadas.
- Que cada tabla con datos de empresa tenga una política basada en `empresa_miembros`.
- Que no existan tablas con datos de empresa accesibles con la clave anónima.

**Reglas.**
1. **Toda tabla con datos de empresa tiene RLS habilitado** y políticas que limitan la lectura y la escritura a miembros activos de esa empresa (R6).
2. Las funciones `security definer` fijan `search_path` y validan la pertenencia a la empresa dentro de la función.
3. Un cambio de RLS se hace con análisis de impacto, autorización, migración versionada y prueba con usuarios de dos empresas.
4. Una política no se aplica al proyecto sin revisión previa. Este documento no aplica políticas.

---

## 5. Protección de credenciales y variables de entorno

| Elemento | Estado verificado |
|---|---|
| `.env`, `.env.*` | Ignorados por `.gitignore` (con excepción de `!.env.example`) |
| Plantilla pública | `.env.example` versionado, con valores de ejemplo (placeholders) |
| Otras plantillas versionadas | `env.example` y `env (3).example` (sin valores). Son duplicados; conviene consolidar. **Pendiente de decisión** |
| Variables del frontend | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_BASE_URL`, `VITE_GOOGLE_CLIENT_ID`, `VITE_MAPBOX_TOKEN` |
| `service_role` en `src/` | **Sin coincidencias** |
| Uso de `SUPABASE_SERVICE_ROLE_KEY` | En Edge Functions de Deno (por ejemplo `envivo`, `hunter-envivo`, `sentinel-ingest`) y como variable de servidor documentada |
| Claves de IA, clima y mapas | Variables de servidor (`OPENROUTER_API_KEY`, `OPENWEATHER_API_KEY`, etc.) listadas en la plantilla |
| Claves de keystore Android | `*.keystore`, `*.jks`, `keystore.properties` ignorados |

**Reglas.**
1. Ningún secreto en código, pruebas, documentos, registros ni capturas.
2. Las variables `VITE_*` son **públicas** (van al bundle). Solo contienen valores públicos.
3. Los secretos viven en el panel de variables de entorno de Vercel, en los secretos de Supabase o en el gestor de la computadora que corre un agente local.
4. Si un secreto se expone, se **rota** de inmediato y se revisa el uso previo.
5. Antes de compartir un artefacto (APK, presentación, capturas) se revisa que no contenga credenciales.
6. Artefactos binarios grandes versionados (APK, `.pptx`, `.docx`): ver [riesgos](#14-riesgos-y-hallazgos-abiertos).

---

## 6. Separación frontend y backend

| Zona | Puede | No puede |
|---|---|---|
| Frontend (`src/`) | Usar la clave anónima; mostrar y filtrar datos que RLS permite | Usar `service_role`; decidir autorización; guardar secretos |
| `api/` (Vercel) | Guardar claves de terceros; llamar a servicios externos; usar `service_role` si es imprescindible y con validación previa | Confiar en datos del cliente sin validarlos |
| Edge Functions (Supabase) | Usar `service_role` inyectado por la plataforma; ejecutar tareas programadas e ingesta | Aceptar peticiones sin autenticación del dispositivo o del usuario cuando actúan en su nombre |
| Agentes locales (`agentes/`) | Guardar credenciales de terceros **solo** en la computadora que los ejecuta | Subir credenciales o capturas al repositorio |

---

## 7. Seguridad de APIs

**Hechos verificados:**
- Hay 12 archivos en `api/`.
- **Los 12 establecen `Access-Control-Allow-Origin: *`.** Es decir, aceptan peticiones desde cualquier origen.
- `alertas-preventivas.js` exige `ADMIN_KEY` y compara la clave con una función de comparación en búfer.
- `sentinel.js` utiliza el token de acceso del usuario para llamar a Supabase.
- `sentinel-ingest` (Edge Function) autentica **cada dispositivo** con `Authorization: Bearer <token de 64 hex>` y `x-device-id`, comparando el hash SHA-256 con el guardado en `token_hash`.

**Pendiente de verificación:** autenticación, validación de entradas y límites de uso de cada uno de los 12 endpoints; el modelo de errores que devuelven.

**Reglas.**
1. Cada endpoint declara si es **público**, **autenticado** o **administrativo**, y lo aplica.
2. Los endpoints que llaman a servicios de IA de pago deben **limitar el abuso** (autenticación, cuotas o límite de ritmo). Hoy no hay evidencia de limitación; **pendiente de verificación**.
3. `Access-Control-Allow-Origin: *` se reevalúa por endpoint. La aplicación nativa (Capacitor) necesita llamar al dominio de producción, por lo que cualquier restricción debe contemplar ese caso.
4. Los errores no devuelven detalles internos.
5. Los endpoints públicos no devuelven datos de empresa.

---

## 8. Validación de entradas

1. Validar **tipo, rango y tamaño** en todo borde: formularios, `api/*.js`, webhooks, `sentinel-ingest` y funciones `rpc`.
2. Consultas parametrizadas. No concatenar texto de usuario en SQL ni en filtros de PostgREST.
3. Sanear HTML con `DOMPurify` antes de insertarlo en la página. Hoy no hay usos de `dangerouslySetInnerHTML` en `src/`; `dompurify` se importa en dos archivos.
4. La importación de archivos (KMZ, shapefile, Excel, imágenes) valida formato y tamaño. **Pendiente de verificación** por archivo.
5. Rechazar la entrada inválida con un mensaje seguro, sin ejecutar nada.

---

## 9. Protección de datos

| Categoría | Observación | Tratamiento propuesto |
|---|---|---|
| Datos de usuarios (nombre, correo, teléfono) | Tabla `usuarios` | Mínimo necesario; acceso restringido por RLS |
| Datos empresariales (fundos, lotes, costos, tareas) | Tablas por `empresa_id` | Aislamiento por empresa (R6) |
| Ubicación de vehículos y personas conductoras | `agrotrack_posiciones`, `agrotrack_conductores` | Tratar como **datos sensibles**; acceso por rol; política de retención **por definir** |
| Teléfonos de WhatsApp (Sentinel) | `sentinel_destinatarios` | Solo con consentimiento registrado (según el diseño de Sentinel) |
| Datos de terceros (Hunter, Zonar) | Dependen de acuerdos con esos proveedores | Revisar términos de uso. **Pendiente de verificación** |
| Prompts y respuestas de IA | Pasan por proveedores externos | No enviar secretos ni datos personales innecesarios |

**Reglas.**
1. Recoger solo los datos necesarios.
2. Definir retención y borrado. Existe la página `/eliminar-cuenta` y una política de privacidad (`/privacy`); su alcance y su base legal **requieren revisión legal** (pendiente).
3. Cifrado en tránsito (HTTPS) por defecto en Vercel y Supabase. El cifrado en reposo depende de Supabase. **Pendiente de verificación.**
4. No usar datos reales de clientes en pruebas ni en capturas compartidas.

---

## 10. Registro y monitoreo de eventos

| Aspecto | Estado |
|---|---|
| Registro de acciones sensibles (cambios de rol, borrado, exportaciones) | **No verificado.** Existe un módulo de auditoría de flota (`agrotrack-hunter-auditoria.sql`), que no equivale a auditoría de seguridad |
| Registro de errores del frontend | No hay herramienta configurada en el repositorio |
| Registros de Vercel y Supabase | Disponibles en sus paneles. **Pendiente de verificación** de retención y acceso |
| Alertas ante fallos de tareas programadas o de ingesta | No verificadas |

**Reglas.**
1. No registrar tokens, claves ni datos personales en los logs.
2. Los eventos de seguridad relevantes (intentos fallidos, cambios de rol, accesos administrativos) se registran con usuario, empresa y fecha. **Propuesto**; no existe como mecanismo general.
3. Definir quién revisa los registros y con qué frecuencia. **Por definir.**

---

## 11. Respaldos y recuperación

**Estado: Pendiente de verificación.** No hay evidencia en el repositorio de la política de respaldos, de su frecuencia ni de pruebas de restauración. Depende del plan de Supabase y de la configuración del proyecto.

**Reglas propuestas.**
1. Confirmar qué respaldos ofrece el plan vigente de Supabase y cuánto tiempo se conservan.
2. Antes de una migración con riesgo de pérdida de datos, hacer un respaldo y obtener autorización.
3. Probar una restauración y documentar el procedimiento y los tiempos.
4. Respaldar por separado lo que no está en la base: configuraciones de agentes locales y variables de entorno (sin guardarlas en el repositorio).

Detalle operativo en la [Guía de despliegue](../operations/DEPLOYMENT_GUIDE.md).

---

## 12. Gestión de vulnerabilidades

| Aspecto | Estado |
|---|---|
| Análisis de dependencias (`npm audit`) | **No se ejecutó para este documento.** No hay automatización |
| Análisis estático de seguridad | No existe |
| Revisión de secretos en el historial de Git | No realizada |
| Proceso de reporte de vulnerabilidades | **Por definir** |

**Reglas propuestas.**
1. Ejecutar `npm audit` de forma periódica y en CI, primero informativo.
2. Mantener dependencias actualizadas con un proceso revisado; no actualizar de golpe.
3. Las dependencias nuevas requieren autorización y revisión de mantenimiento y licencia.
4. Una vulnerabilidad crítica se atiende con prioridad, con plan de corrección o mitigación documentado.
5. Revisar el historial de Git y los artefactos versionados en busca de credenciales antes de publicar el repositorio.

---

## 13. Dispositivos e integraciones IoT

| Aspecto | Estado verificado |
|---|---|
| Autenticación de dispositivo | Token por dispositivo (hash SHA-256 guardado) e identificador `x-device-id`, en `sentinel-ingest` |
| Datos simulados | Marcados con `origen: 'simulador'`; la ingesta rechaza el token de un dispositivo marcado como simulado para tráfico real (`.eq('simulado', false)`) |
| Hardware real | **No hay hardware real conectado** según la documentación de Sentinel. El firmware no está en el repositorio |
| Alertas por WhatsApp | Modo simulación sin credenciales de Meta; destinatarios con consentimiento según el diseño |
| Integraciones GPS (Hunter, Zonar) | Credenciales en variables de servidor o en la computadora del agente local |

**Reglas (aplicables cuando haya dispositivos reales).**
1. Una credencial por dispositivo, revocable. Sin credenciales compartidas.
2. Toda ingesta pasa por la API autenticada. Los dispositivos no escriben directo en tablas.
3. Validar el esquema y el tamaño de cada medición; limitar el ritmo.
4. Registrar origen (real o simulado) y versión de la regla que genera una alerta.
5. Los dispositivos asocian sus datos a una empresa mediante la estructura de membresía existente.
6. Actualización y revocación de firmware: **por definir** cuando exista firmware.
7. Respetar los términos de uso de Hunter y Zonar. La integración con Hunter se apoya en una respuesta no oficial de un portal; **riesgo operativo y legal por evaluar**.

---

## 14. Riesgos y hallazgos abiertos

Hechos observados que requieren decisión. No se corrigieron en esta tarea.

| # | Hallazgo | Nivel (propuesto) | Siguiente paso |
|---|---|---|---|
| H1 | Los 12 endpoints de `api/` envían `Access-Control-Allow-Origin: *` | Medio | Evaluar por endpoint, considerando la app nativa |
| H2 | No se revisó la autenticación ni la limitación de uso de la mayoría de los endpoints (algunos llaman a IA de pago) | Alto (no medido) | Matriz endpoint, autenticación y rol |
| H3 | No se verificó el RLS real en Supabase | Alto (no medido) | Inventario de tablas y políticas contra el proyecto |
| H4 | Esquema definido en 76 scripts sueltos y 3 migraciones | Medio | Migraciones versionadas de forma gradual |
| H5 | Dos APK (27 MB y 13 MB), una presentación `.pptx` y una cotización `.docx` están versionados | Medio | Decisión del equipo sobre almacenamiento externo. Reescribir historial requiere autorización |
| H6 | Tres plantillas de variables de entorno versionadas (`.env.example`, `env.example`, `env (3).example`) | Bajo | Consolidar |
| H7 | El script `deploy` de `package.json` ejecuta `git add -A`, commit y push sin revisión | Medio | Sustituir por un flujo con revisión |
| H8 | Sin política de respaldos verificada | Alto (no medido) | Verificar en Supabase |
| H9 | Sin registro de errores ni alertas en producción | Medio | Etapa de infraestructura del plan |
| H10 | `firebase` figura como dependencia sin uso en `src/` | Bajo | Confirmar y, con autorización, retirar |
| H11 | El historial remoto fue reescrito el 2026-12-12 | Medio | Informar al equipo; evitar repetirlo sin acuerdo |
| H12 | Sin proceso de reporte de vulnerabilidades ni responsable de seguridad | Medio | Definir |

## 15. Referencias orientativas

ISO/IEC 27001 (gestión de seguridad de la información), ISO/IEC 42001 (gestión de sistemas de IA, relevante para Sentinel y el diagnóstico por IA), CERT y OWASP (principios de codificación segura). **Son orientaciones. Agrilux no está certificado ni evaluado formalmente bajo ninguna de ellas.** Adoptar buenas prácticas, implementar un sistema de gestión y certificarse son tres niveles distintos.

## 16. Historial del documento

| Versión | Fecha | Cambios |
|---|---|---|
| 1.0 | 2026-12-17 | Primera versión. Combina restricciones vigentes, estado observado en el repositorio y puntos pendientes de verificación |
