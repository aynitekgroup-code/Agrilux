# Estándares de codificación de Agrilux

| Campo | Valor |
|---|---|
| Aplica a | Toda persona (o asistente) que edite código, pruebas, SQL o documentación de este repositorio |
| Estado | **Propuesta para adopción por el equipo.** Hasta que se apruebe, es una guía de trabajo, no una norma obligatoria. |
| Relación con otros documentos | Desarrolla la sección 8 de `docs/PLAN_MEJORA_TECNICA_AGRILUX.md` |
| Base | Convenciones ya presentes en el repositorio (marcadas **[Existente]**) y buenas prácticas generales (marcadas **[Propuesta]**) |

**Cómo leer este documento**

- **DEBE** significa obligatorio para todo cambio. **DEBERÍA** significa recomendado: se puede incumplir con una razón escrita en el cambio. **PUEDE** significa opcional.
- Hoy el repositorio **no tiene ESLint, Prettier ni CI**. Las reglas de este documento se verifican por revisión humana y por los comandos de la sección 12. Cuando exista automatización, se indicará aquí.
- Ninguna regla justifica cambiar código que no esté dentro del alcance de la tarea (sección 1).

---

## 1. Reglas de alcance al editar

Estas reglas tienen prioridad sobre el resto. Vienen de la forma de trabajo que ya se usa en la modularización.

1. **DEBE** editarse solo lo que la tarea pide. Sin refactors, renombres ni formateo masivo "de paso".
2. **DEBE** declararse la lista de archivos afectados antes de empezar un cambio de varios archivos, y comprobarse al terminar con `git status --short` y `git diff --stat`.
3. **NO DEBE** reformatear un archivo completo al tocarlo. Un diff con cientos de líneas de espacios oculta los cambios reales y vuelve inauditable la revisión.
4. **NO DEBE** mezclarse en un mismo commit un refactor con un cambio de comportamiento, ni una limpieza no relacionada.
5. **NO DEBE** editarse `src/components/gestion/fleet/FleetMap.jsx` sin autorización expresa y sin limitar el cambio a las líneas acordadas. Es el archivo de mayor riesgo del proyecto (3.366 líneas).
6. **NO DEBE** modificarse sin autorización expresa: esquema de Supabase, SQL, políticas RLS, `AuthContext`, `AgentProvider`, dependencias (`package.json`, `package-lock.json`) ni configuración de build.
7. **NO DEBE** hacerse commit, push, `git reset`, `git checkout`/`restore` sobre trabajo ajeno, ni reescritura de historial sin que la persona responsable lo pida.

---

## 2. Formato y estilo de archivos

| Regla | Detalle | Origen |
|---|---|---|
| Finales de línea | LF en `.js`, `.jsx`, `.json`, `.md`, `.sql`, `.css`, `.html`. CRLF solo en `.bat`, `.cmd`, `.ps1`. No cambiarlos manualmente. | **[Existente]** `.gitattributes` |
| Indentación | 2 espacios en JavaScript/JSX. | **[Existente]** (predominante) |
| Comillas | Comillas simples en JavaScript. En JSX, comillas dobles para atributos de texto. | **[Existente]** |
| Punto y coma | Siempre. | **[Existente]** |
| Comas finales | En listas y objetos multilínea. | **[Existente]** |
| Longitud de línea | DEBERÍA mantenerse legible (≈ 120 caracteres). Hay líneas largas de imports; no se reformatean solo por eso. | **[Propuesta]** |
| Un archivo, un propósito | Un archivo exporta una responsabilidad coherente. | **[Propuesta]** |
| Codificación y acentos | UTF-8. Los textos de interfaz y los comentarios están en español, con tildes. | **[Existente]** |

Cuando se adopte Prettier, se aplicará **solo a archivos nuevos o tocados** (ver sección 12.3).

---

## 3. Nomenclatura

| Elemento | Convención | Ejemplo existente |
|---|---|---|
| Componentes React | `PascalCase`, archivo `.jsx` con el mismo nombre | `FleetGeofenceReports.jsx` |
| Funciones y variables | `camelCase` | `clasificadorVisitas`, `normalizarDivision` |
| Constantes de módulo | `MAYUSCULAS_CON_GUION_BAJO` | `CLASES_PASO`, `MAX_PAGINAS`, `METRICAS` |
| Archivos de lógica pura | `camelCase.js` | `tiempoLima.js`, `visitasRango.js` |
| Hooks propios | Prefijo `use` | — |
| Pruebas | `tests/<tema>.test.mjs` | `visitasDia.test.mjs` |
| Scripts SQL | `kebab-case` y, si es un cambio puntual, fecha `AAAAMMDD` al final | `agrotrack-visitas-paso-20261202.sql` |
| Migraciones de Supabase | `AAAAMMDDNNNN_descripcion.sql` | `202612080002_sentinel_v2.sql` |
| Documentos | Nombre descriptivo con fecha cuando documentan un hecho puntual | `Modularizacion-2026-12-15-fase-1C4-tests.md` |

Reglas de nombres:

1. **DEBE** usarse el idioma del dominio ya existente (español: `visitas`, `geocerca`, `placa`). Un concepto, un nombre. No alternar `unidad`/`vehiculo`/`placa` para lo mismo dentro de un módulo.
2. **DEBERÍA** nombrarse por lo que hace o representa, no por cómo se implementa. Evitar `data2`, `temp`, `x`, `aux`.
3. **DEBERÍA** usarse prefijo `es`/`tiene`/`hay` para booleanos (`esPaso`, `hayHueco`).
4. **NO DEBE** reutilizarse un nombre con un significado distinto al que ya tiene en otro módulo.
5. Las abreviaturas **DEBEN** ser las del dominio ya establecidas (`rpc`, `sql`, `gps`). No inventar nuevas.

---

## 4. Funciones

1. **DEBE** tener una sola responsabilidad. Si se necesita "y" para describirla, DEBERÍA dividirse.
2. **DEBERÍA** ser corta. Como señal de alerta, más de unas decenas de líneas o más de tres niveles de anidación. El umbral definitivo se fijará con datos de la herramienta de complejidad (sección 12.4); hasta entonces es criterio de revisión.
3. **Lógica pura primero.** Todo cálculo que no necesite red, DOM ni estado de React **DEBE** vivir en una función pura (sin `import` de Supabase, sin `window`, sin estado global). Así se prueba con `node --test` sin simulaciones.
4. **DEBE** documentar con JSDoc cuando recibe estructuras no obvias (forma de las filas, unidades de medida, valores posibles de retorno). Ejemplo ya presente: `clasificadorVisitas` indica que devuelve `null` si la posición no cae en ninguna visita.
5. **NO DEBE** mutar sus argumentos salvo que su nombre y documentación lo indiquen.
6. **DEBERÍA** usar parámetros por defecto en lugar de comprobar `undefined` al inicio (`visitas = []`).
7. **NO DEBE** depender de la zona horaria del sistema. Las fechas **DEBEN** llevar offset o `Z` al parsearse, o usar los helpers de `src/shared/lib/tiempoLima.js`. Una cadena de fecha sin zona se interpreta con la zona del equipo y da resultados distintos entre máquinas.
8. **NO DEBE** introducirse un helper nuevo si ya existe uno equivalente. **Antes de unificar dos funciones parecidas, DEBE comprobarse que son equivalentes con casos límite**. Ejemplo real: `textoDuracion` y `duracionTexto` parecen iguales y **no lo son** (`null` y `''` dan resultados distintos).

---

## 5. Componentes React

| Regla | Detalle |
|---|---|
| Responsabilidad | Un componente **DEBERÍA** hacer una cosa: presentar, o coordinar estado, o cargar datos. No las tres. |
| Tamaño | Un archivo de componente que crece sin control **DEBERÍA** dividirse en una fase propia. No añadir más lógica a `FleetMap.jsx`, `FleetGeofenceReports.jsx` ni `Admin.jsx`: son los archivos más grandes y la deuda se paga al descomponerlos, no al engordarlos. |
| Lógica de negocio | **NO DEBE** vivir dentro del JSX ni del cuerpo del componente si puede ser una función pura exportada. |
| Acceso a datos | **NO DEBERÍA** hacerse con llamadas a Supabase dentro del componente en código nuevo. Usar la capa de datos del módulo (`lib/` o la futura `api/`). |
| Efectos (`useEffect`) | **DEBE** declarar todas sus dependencias y **DEBE** limpiar suscripciones, temporizadores y peticiones. Una petición asíncrona **DEBE** poder cancelarse o ignorar su resultado si el componente se desmontó (patrón `cancelado` ya usado en `FleetMap.jsx`). |
| `eslint-disable` de dependencias | **NO DEBE** añadirse sin un comentario que explique por qué. Los existentes explican el motivo y se conservan. |
| Estado | Mantenerlo lo más local posible. El estado derivado se calcula con `useMemo`, no se copia a otro estado. |
| `key` en listas | Estable y única. No usar el índice si la lista puede reordenarse. |
| Props | Pasar lo mínimo necesario. Evitar pasar objetos grandes cuando se usan uno o dos campos. |
| Accesibilidad | Controles interactivos con etiqueta accesible; no depender solo del color para transmitir estado. **[Propuesta]** |
| HTML inyectado | **NO DEBE** usarse `dangerouslySetInnerHTML` con datos de usuarios o de APIs externas sin sanear con `DOMPurify`. Hoy no hay usos de `dangerouslySetInnerHTML` en `src/`. |

---

## 6. Estructura de módulos y dependencias

Arquitectura de destino (Feature-Sliced Design adaptada): `app` → `features` → `entities` → `shared`.

| Regla | Detalle |
|---|---|
| Sentido de las dependencias | Una capa solo importa de las capas **inferiores**. `shared` no importa de `entities`; `entities` no importa de `features`; un `feature` no importa de otro `feature`. |
| Dónde va el código nuevo | Utilidades genéricas (formato, tiempo) a `src/shared/lib/`. Reglas de un concepto de dominio (vehículo, geocerca) a `src/entities/<concepto>/lib/`. Lógica propia de una capacidad (geocercas, flota) a `src/features/<capacidad>/lib/`. |
| Código heredado | `src/lib/` es la infraestructura heredada. Código nuevo de dominio **NO DEBERÍA** añadirse ahí. Lo que ya existe se migra por fases, no de golpe. |
| Importaciones | Rutas relativas. En módulos `.js` consumidos también por `node --test`, la extensión `.js` en el import **DEBE** escribirse (Node la exige). En componentes `.jsx` que pasa Vite, ambas formas existen; seguir la del archivo que se edita. |
| Sin envoltorios | **NO DEBE** dejarse un archivo antiguo que reexporte desde la nueva ubicación "por compatibilidad". Se actualizan los consumidores. |
| Sin ciclos | **NO DEBE** introducirse un import que cierre un ciclo. Se comprueba al revisar. |
| Movimiento de archivos | **DEBE** hacerse con `git mv` para conservar el historial, y actualizar la línea de cabecera con la ruta nueva. |
| Datos del servidor | Código nuevo que consulte Supabase **DEBERÍA** pasar por una función de acceso con nombre, y no repartir `from(...).select(...)` por varios componentes. |

---

## 7. Eliminación de duplicación y código muerto

1. **DEBE** buscarse antes de escribir: ¿ya existe una función que haga esto? (`grep` en `src/`, `src/shared`, `src/entities`).
2. Si dos implementaciones parecen la misma, **DEBE** demostrarse la equivalencia con una prueba comparativa antes de unificarlas. No se fusionan "a ojo".
3. **NO DEBE** dejarse código comentado. El historial de Git lo conserva.
4. **NO DEBE** exportarse lo que no se usa fuera del módulo. Una constante privada (`CLASES_PASO`) se queda sin `export`.
5. Antes de borrar código supuestamente muerto, **DEBE** buscarse en `src`, `tests`, `api`, `scripts` y `supabase`, incluyendo imports dinámicos.
6. El código muerto detectado pero fuera del alcance **NO DEBE** eliminarse en ese cambio: se reporta y se propone como tarea aparte. Hay casos conocidos (reexportaciones sin uso en `agrotrackReportesGeocercaHunter.js`, `partesPeru` duplicando `partesLima`).

---

## 8. Constantes y valores mágicos

1. **DEBE** nombrarse todo umbral, plazo o límite que tenga significado de negocio o técnico. Ejemplo existente en `supabase.js`: el tope de 25 s por petición debería ser una constante nombrada.
2. Una constante **DEBE** definirse en un solo lugar. Si la comparte la capa de datos con otro código (como `PAGINA`), se exporta desde un solo módulo, no se duplica.
3. El comentario junto a una constante **DEBE** explicar la **razón** del valor, no repetir el valor (`// 50 000 visitas: un mes completo de toda la flota`).
4. Las unidades **DEBEN** estar en el nombre cuando no sean evidentes (`corteMs`, `duracion_segundos`).
5. Los textos de interfaz repetidos **DEBERÍAN** centralizarse si se usan en más de un archivo. **[Propuesta]**

---

## 9. Manejo de errores y validación

| Regla | Detalle |
|---|---|
| No tragar errores | **NO DEBE** haber `catch` vacío. Cada `catch` o bien informa a la persona usuaria, o registra con contexto, o devuelve un valor por defecto **documentado**. El repositorio ya contiene `catch` con `console.warn` y valor por defecto; mantenerlo solo cuando el valor por defecto sea seguro. |
| Distinguir errores | Un fallo esperado (sin conexión, sin datos) **DEBERÍA** tratarse distinto de uno inesperado (error de programación). |
| Mensajes | El mensaje a la persona usuaria **NO DEBE** exponer detalles internos (trazas, nombres de tablas, claves). |
| Validar en el borde | **DEBE** validarse tipo, rango y tamaño en: parámetros de `api/*.js`, cuerpos de webhooks, payload de ingesta (`sentinel-ingest`), formularios. |
| Datos externos | Una respuesta de red o de base **NO DEBE** asumirse con la forma esperada. Usar acceso seguro (`?.`) y valores por defecto. |
| Normalización | Las funciones puras que reciben texto **DEBERÍAN** normalizar (`trim`, mayúsculas) en un solo lugar, como ya hacen `normalizarDivision` y `clasificadorVisitas`. |
| Promesas | Toda promesa **DEBE** tener manejo de rechazo (`try/catch` con `await`, o `.catch`). |
| `console` | `console.log` de depuración **NO DEBE** llegar a un commit. Se permite `console.warn`/`console.error` con mensaje útil. Hay 11 `console.log` en `src/` a revisar; no se tocan en este documento. |

---

## 10. Comentarios y documentación técnica

1. **DEBE** haber una cabecera en módulos nuevos de `lib/` con su propósito. En archivos movidos, la ruta de la cabecera **DEBE** actualizarse.
2. Los comentarios **DEBEN** explicar el **porqué** (una decisión, un límite, un caso extraño), no el qué. Ejemplo existente: el comentario sobre el tope de 25 s explica el síntoma que lo originó.
3. **DEBE** usarse JSDoc en funciones públicas con estructuras de datos o retornos no evidentes.
4. Un comentario **NO DEBE** contradecir al código. Si el código cambia, el comentario cambia en el mismo commit.
5. **NO DEBE** dejarse `TODO` sin dueño ni motivo. Formato: `// TODO(nombre): qué falta y por qué`.
6. Los cambios de arquitectura, de fases de refactor y los incidentes **DEBEN** quedar en `docs/` con fecha en el nombre.
7. Si un cambio hace falsa una cifra de la documentación (pruebas, tamaño de chunk, rutas), **DEBE** actualizarse o señalarse en el mismo cambio.

---

## 11. Pruebas

| Regla | Detalle |
|---|---|
| Ejecutor | `node --test "tests/*.test.mjs"`, con `node:test` y `node:assert/strict`. |
| Ubicación | Archivos `tests/<tema>.test.mjs` (solo primer nivel; el patrón no recorre subcarpetas). Los auxiliares compartidos van en `tests/_soporte/`. |
| Qué probar | Toda función pura nueva o movida **DEBE** tener pruebas. Un cambio de comportamiento **DEBE** incluir una prueba que fallaría sin el cambio. |
| Casos obligatorios | Entrada vacía o por defecto, `null`/`undefined`, valores inválidos, límites exactos (el borde de `>` frente a `>=`), orden de resultados y, si hay fechas, varias zonas horarias. |
| Caracterizar antes de mover | Si la lógica a mover no tiene pruebas, **DEBEN** escribirse **antes** del movimiento (fase 1C.4 lo hizo). |
| Refactor | **DEBE** demostrarse equivalencia: cuerpo idéntico (hash del bloque) y, si hay lógica con fechas, comparación entre el código anterior y el nuevo con `TZ=UTC`, `TZ=America/Lima` y `TZ=Asia/Tokyo`. |
| Independencia | Una prueba **NO DEBE** depender del orden de ejecución, de la hora actual ni de la red. |
| Datos | Datos de prueba sintéticos. **NO DEBEN** incluirse datos reales de clientes, placas reales ni coordenadas de personas. |
| No ajustar para pasar | Si una prueba falla tras un cambio, se corrige el código o se justifica explícitamente el cambio de la expectativa. No se altera la prueba solo para que pase. |
| Acceso a datos | Para probar código que usa Supabase, la estrategia verificada es un hook de resolución con `module.register` dentro de la prueba, y no `mock.module` (que falla con imports sin extensión). Aún no implementada. |
| Mapas e interfaz | Los cambios visuales **DEBEN** comprobarse a mano en navegador. Hoy no hay pruebas de componentes. |

---

## 12. Herramientas y verificación

### 12.1 Qué hace cada categoría

| Categoría | Función | Estado en Agrilux |
|---|---|---|
| Formateador (Prettier) | Estilo uniforme. No detecta errores. | **No configurado** |
| Linter (ESLint) | Errores y malas prácticas por reglas | **No configurado** |
| Analizador estático (`npm audit`, `eslint-plugin-security`, CodeQL, `jscpd`) | Vulnerabilidades, duplicación, flujo | **No configurado** |
| Pruebas (`node --test`) | Comportamiento en ejecución | **En uso** |
| CI (GitHub Actions) | Ejecuta lo anterior en cada cambio | **No existe** |

### 12.2 Verificación obligatoria hoy (manual)

Antes de dar un cambio por terminado, **DEBEN** ejecutarse y pasar:

```bash
npm test
npm run build
git diff --check
git status --short      # el alcance coincide con lo pedido
```

Para un cambio que mueva archivos, además: búsqueda de rutas antiguas residuales (`grep -rn "<ruta antigua>" src tests api scripts`) y comparación de la suma de todos los chunks del build antes y después.

### 12.3 Introducción gradual de herramientas [Propuesta]

1. **CI mínimo:** `npm ci`, `npm test`, `npm run build`, `git diff --check`.
2. **ESLint en modo informativo,** con reglas esenciales: `no-unused-vars`, `no-undef`, `react-hooks/rules-of-hooks`, `react-hooks/exhaustive-deps`. Cuando se mida el volumen de hallazgos, pasar a bloqueante solo en archivos nuevos o modificados.
3. **Prettier** solo sobre archivos nuevos o tocados, para no generar diffs masivos.
4. **`npm audit`** informativo en CI.
5. **Herramienta de complejidad y duplicación** (por ejemplo la regla `complexity` de ESLint y `jscpd`), primero para medir. Los umbrales se fijan con la medición, no antes.
6. **Vitest** solo si se aprueba escribir pruebas de componentes React.

Cada herramienta nueva **DEBE** justificarse por el problema concreto que resuelve y **DEBE** registrarse su configuración en el repositorio.

### 12.4 Complejidad

Hasta que existan medidas, la revisión usa estas señales: función con muchas ramas, más de tres niveles de anidación, varios `return` tempranos que ocultan el flujo, o difícil de describir en una frase. No se imponen cifras sin datos.

---

## 13. Seguridad al codificar

Se basan en principios de codificación segura (CERT, OWASP) aplicados a JavaScript. **MISRA no aplica** a este código. No existe un estándar CERT oficial para JavaScript.

| Regla | Detalle |
|---|---|
| Secretos | **NO DEBE** escribirse ninguna clave, token o contraseña en código, pruebas, documentos ni registros. Solo en variables de entorno. `.env*` ya está ignorado; `.env.example` lleva solo nombres. |
| Variables `VITE_*` | Son **públicas**: acaban dentro del bundle. Solo para valores públicos (URL de Supabase, clave anónima, token público de mapa). |
| Claves de servicio | `SUPABASE_SERVICE_ROLE_KEY` y similares **NO DEBEN** aparecer en `src/`. Solo en `api/` y Edge Functions. |
| Autorización | **NO DEBE** confiarse en el frontend. La restricción por empresa se decide en la base (RLS) o en el servidor. `empresa_activa_id` es un contexto de interfaz, no una autorización. |
| Modelo de empresas | **NO DEBE** añadirse `empresa_id` a `usuarios`. El contexto empresarial va por `empresa_miembros`. **NO DEBEN** cambiarse los tipos de `user_id` ni relaciones existentes sin análisis y autorización explícitos. |
| Consultas | Parametrizadas siempre (cliente de Supabase, argumentos de RPC). **NO DEBE** concatenarse texto de usuario en SQL ni en filtros. |
| Entradas | Validar tipo, rango y tamaño en cada endpoint y función de borde antes de usarlas. |
| Salidas | Sanear HTML con `DOMPurify`. No devolver mensajes internos de error al cliente. |
| Dependencias | **NO DEBE** añadirse una dependencia sin autorización y justificación. Revisar su mantenimiento y licencia. |
| Registros | **NO DEBEN** registrarse tokens, claves ni datos personales. |
| Datos personales | Minimizar. Los datos de ubicación de personas conductoras se tratan como sensibles. |
| IA | Los prompts y respuestas **NO DEBEN** incluir secretos ni datos personales innecesarios. Las recomendaciones de IA se presentan como apoyo, no como decisión final. |

---

## 14. SQL, Supabase y Edge Functions

1. Los cambios de esquema **DEBEN** ser migraciones versionadas (`supabase/migrations/AAAAMMDDNNNN_descripcion.sql`) y pasar por revisión antes de ejecutarse. Los 76 scripts de `scripts/` son el histórico; no se reescriben.
2. Todo script **DEBE** ser **idempotente** cuando sea posible (`create or replace`, `if not exists`), para poder reejecutarse sin daño.
3. Toda tabla con datos de empresa **DEBE** tener RLS habilitado con políticas basadas en `empresa_miembros`. Un cambio de RLS **NO DEBE** aplicarse sin análisis de impacto.
4. Las funciones `security definer` **DEBEN** fijar `search_path` y validar la pertenencia a la empresa dentro de la función.
5. Una consulta que pueda devolver muchas filas **DEBE** paginar o limitar. Los límites conocidos son 1.000 filas por respuesta y 8 s por consulta.
6. Toda migración **DEBE** documentar cómo revertirla, o declarar que no es reversible.
7. Antes de una migración con pérdida potencial de datos, **DEBE** hacerse un respaldo y obtener autorización.
8. Las Edge Functions (Deno) **DEBEN** usar el mapa de imports de `supabase/functions/deno.json`. El código compartido entre Deno y Node **DEBE** poder cargarse en las dos plataformas (un cambio previo rompió una prueba por eso).
9. Nuevos endpoints en `api/`: **DEBEN** declarar si son públicos, autenticados o administrativos y aplicarlo. Está en 12 archivos; añadir uno puede exceder el límite de funciones de Vercel, que debe confirmarse antes.

---

## 15. Compatibilidad web, PWA y Android

1. Todo cambio de interfaz **DEBE** funcionar en pantalla móvil y de escritorio.
2. **NO DEBE** asumirse conexión estable. El código que usa red **DEBERÍA** manejar fallo y tiempo agotado.
3. Las APIs del navegador (`navigator`, `window`, `indexedDB`) **DEBEN** comprobarse antes de usarse si el código puede ejecutarse en pruebas de Node o en la Edge Function.
4. Los cambios en `offlineStorage.js` o en la caché del service worker (`vite.config.js`) **DEBEN** probarse en navegador y en Android.
5. Las funciones nativas de Capacitor **DEBEN** tener alternativa o aviso cuando se ejecutan en navegador.
6. Una nueva ruta que se sirva desde `api/` **DEBE** revisarse en `vercel.json` (las reglas de `rewrites` se evalúan en orden).

---

## 16. Control de cambios y revisión

| Aspecto | Regla |
|---|---|
| Ramas | Trabajo en rama propia. La integración a la rama principal respeta la prioridad acordada: el código funcional de `main` prevalece en conflictos y la infraestructura de la rama de trabajo prevalece en lo de infraestructura. |
| Commits | Un propósito por commit, con mensaje en el formato ya usado: `tipo(ámbito): descripción (fase X)`. Tipos habituales: `feat`, `fix`, `refactor`, `test`, `docs`. |
| Qué no se commitea | Secretos, `.env`, `dist/`, `node_modules`, binarios nuevos grandes (APK, presentaciones). |
| Antes de commitear | Ejecutar la verificación de la sección 12.2 y revisar `git diff` completo. No usar `git add .` ni `git add -A`: añadir los archivos por nombre. |
| Revisión por pares | Todo cambio **DEBERÍA** revisarse por otra persona o mediante una auditoría independiente, que comprueba alcance, equivalencia, pruebas y build. |
| Qué revisa la persona revisora | Alcance exacto, ausencia de archivos ajenos, nombres, duplicación, manejo de errores, pruebas con casos límite, seguridad y documentación afectada. |
| Cambios de varias fases | Una fase por commit. No avanzar a la siguiente sin cerrar la anterior. |
| Reversibilidad | Preferir cambios que se puedan revertir con un `git revert`. No reescribir historial publicado sin acuerdo del equipo. |

---

## 17. Lista de verificación para cada cambio

- [ ] El alcance coincide con lo pedido; `git status --short` no muestra archivos ajenos.
- [ ] No hay secretos, `console.log` de depuración ni código comentado.
- [ ] Los nombres siguen la sección 3 y no duplican conceptos.
- [ ] No se reformateó código fuera del cambio.
- [ ] Las dependencias entre capas respetan la sección 6; no hay ciclos ni envoltorios.
- [ ] La lógica nueva es pura donde es posible y tiene pruebas con casos límite.
- [ ] Los errores se manejan y los datos externos se validan.
- [ ] Si hay fechas, se probó con más de una zona horaria.
- [ ] `npm test`, `npm run build` y `git diff --check` pasan.
- [ ] En refactor: equivalencia demostrada y suma de chunks comparada.
- [ ] En cambios de interfaz: comprobación manual en navegador (y Android si aplica).
- [ ] La documentación afectada está actualizada.
- [ ] No se tocó nada de la lista de la sección 1, punto 6, sin autorización.

---

## 18. Excepciones y evolución de este documento

- Una excepción a un **DEBE** requiere una razón escrita en el mensaje del commit o en la revisión, y la aprobación de quien revisa.
- Este documento **NO DEBE** usarse para exigir reescribir código existente que lo incumpla. Se aplica al código que se edita, y el código antiguo se corrige cuando se toca por otra razón o en una fase planificada.
- Las reglas marcadas **[Propuesta]** pasan a obligatorias solo cuando el equipo las apruebe.
- Cuando se incorporen ESLint, Prettier o CI, las reglas equivalentes se verificarán con la herramienta, y este documento indicará la configuración que las implementa.

### Control de versiones

| Versión | Fecha | Autor | Cambios |
|---|---|---|---|
| 0.1 | 2026-12-15 | Kiro (asistente) | Primer borrador, basado en el código del commit `04a70b5` y en las convenciones observadas. Pendiente de revisión del equipo. |

### Limitaciones de este borrador

- Las convenciones **[Existente]** salen de una lectura parcial del código (módulos de la serie de refactor, `supabase.js`, `.gitattributes`, `vite.config.js`), no de un análisis exhaustivo de los 227 archivos.
- No tuve acceso a los contenidos de estándares de codificación que estudió el equipo. Conviene contrastar este documento con ellos.
- Las cifras citadas (11 `console.log`, 12 archivos en `api/`, 76 scripts SQL) son de una búsqueda puntual y pueden cambiar.
