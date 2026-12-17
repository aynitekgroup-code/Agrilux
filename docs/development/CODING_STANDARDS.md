# Estándares de codificación de Agrilux

## Control documental

| Campo | Valor |
|---|---|
| Nombre del documento | Estándares de codificación de Agrilux |
| Código | AGX-DEV-002 |
| Versión | 1.0 |
| Estado | Borrador inicial |
| Fecha de elaboración | 2026-12-17 |
| Responsable | Por definir |
| Última actualización | 2026-12-17 |
| Documentos relacionados | [Plan de mejora técnica](../PLAN_MEJORA_TECNICA_AGRILUX.md) (sección 8) · [Guía ampliada de estándares](../ESTANDARES_CODIFICACION_AGRILUX.md) · [Arquitectura](../architecture/SYSTEM_ARCHITECTURE.md) · [Pruebas](TESTING_STRATEGY.md) · [Definition of Done](DEFINITION_OF_DONE.md) · [Seguridad](../security/SECURITY_POLICY.md) |

**Convención de actualización.** Una regla pasa de "Recomendación" a "Vigente" solo con acuerdo del equipo y, si requiere una herramienta, cuando esa herramienta esté instalada y configurada. El cambio se anota en el historial.

**Relación con la guía ampliada.** `docs/ESTANDARES_CODIFICACION_AGRILUX.md` es un borrador previo y más extenso. Este documento es la versión formal de la línea base documental. Ambos son compatibles; si difieren, **prevalece este**. Consolidarlos queda como tarea pendiente para evitar duplicación.

---

## 1. Qué es obligatorio hoy

Cada regla lleva una de estas etiquetas:

| Etiqueta | Significado | Cómo se comprueba |
|---|---|---|
| **VIGENTE** | Ya se aplica en el repositorio o está respaldada por una herramienta o un proceso existente | Revisión y comandos de la sección 3 |
| **RECOMENDACIÓN** | Buena práctica sugerida; se puede incumplir con una razón escrita | Revisión |
| **PENDIENTE** | Mejora que requiere una herramienta o decisión que **aún no existen** | No se exige |

### Herramientas: estado real verificado

| Herramienta | Estado |
|---|---|
| ESLint | **No instalado ni configurado** (no hay `eslint.config.*` ni `.eslintrc*`; no está en `package.json`) |
| Prettier | **No instalado ni configurado** |
| TypeScript | Declarado en `devDependencies` sin `tsconfig`; no se usa para comprobar el código JavaScript |
| Vitest | No instalado. Las pruebas usan `node --test` |
| CI (GitHub Actions) | No existe |
| `.editorconfig` | No existe |
| `.gitattributes` | Existe: fuerza finales de línea LF (y CRLF en `.bat`, `.cmd`, `.ps1`) |

**Consecuencia.** Mientras no existan esas herramientas, ninguna regla de estilo se comprueba automáticamente. Las reglas se verifican por revisión humana y por: `npm test`, `npm run build` y `git diff --check`.

### Referencias de estilo

La **Airbnb JavaScript Style Guide** (con ESLint y Prettier) es la referencia adoptada como **orientación** para estilo. Agrilux no la aplica hoy; la configuración concreta (reglas heredadas, excepciones, ajustes para React) está **por definir** y se registrará en un ADR cuando se adopte. Este documento no declara conformidad con ella.

---

## 2. Reglas

### 2.1 Alcance de los cambios

| # | Regla | Etiqueta |
|---|---|---|
| A1 | Editar solo lo que la tarea autoriza. Sin refactors ni formateo masivo ajenos | VIGENTE |
| A2 | Declarar los archivos afectados y comprobarlos con `git status --short` y `git diff --stat` | VIGENTE |
| A3 | No reformatear un archivo completo al tocarlo | VIGENTE |
| A4 | No mezclar refactor y cambio de comportamiento en un commit | VIGENTE |
| A5 | `src/components/gestion/fleet/FleetMap.jsx` solo con autorización expresa y limitado a las líneas acordadas | VIGENTE |
| A6 | Sin cambios de Supabase, SQL, RLS, `AuthContext`, `AgentProvider`, dependencias o configuración de build sin autorización expresa | VIGENTE |

### 2.2 Convenciones de JavaScript y JSX

| # | Regla | Etiqueta |
|---|---|---|
| J1 | Indentación de 2 espacios, comillas simples en JavaScript, punto y coma, comas finales en listas multilínea | VIGENTE (convención observada; sin herramienta que la imponga) |
| J2 | Finales de línea LF (los define `.gitattributes`) | VIGENTE |
| J3 | Código nuevo en JavaScript/JSX. No introducir TypeScript sin ADR | VIGENTE |
| J4 | Longitud de línea legible (≈ 120 caracteres) | RECOMENDACIÓN |
| J5 | Preferir `const`; `let` solo si se reasigna; no usar `var` | RECOMENDACIÓN |
| J6 | Igualdad estricta (`===`) | RECOMENDACIÓN |
| J7 | Formateo automático (Prettier) y reglas Airbnb | PENDIENTE (sin herramienta) |

### 2.3 Nombres

| Elemento | Convención | Ejemplo existente | Etiqueta |
|---|---|---|---|
| Componentes React y su archivo `.jsx` | `PascalCase` | `FleetGeofenceReports.jsx` | VIGENTE |
| Funciones y variables | `camelCase` | `clasificadorVisitas` | VIGENTE |
| Constantes de módulo | `MAYUSCULAS_CON_GUION_BAJO` | `CLASES_PASO`, `MAX_PAGINAS` | VIGENTE |
| Archivos de lógica pura | `camelCase.js` | `tiempoLima.js` | VIGENTE |
| Pruebas | `tests/<tema>.test.mjs` | `visitasDia.test.mjs` | VIGENTE (el comando `npm test` solo busca ese patrón) |
| Idioma de dominio | Español para conceptos del negocio (visita, geocerca, placa) y un nombre por concepto | — | VIGENTE |
| Booleanos | Prefijo `es`, `tiene`, `hay` | `esPaso` | RECOMENDACIÓN |
| Hooks propios | Prefijo `use` | — | RECOMENDACIÓN |

### 2.4 Organización de imports

| # | Regla | Etiqueta |
|---|---|---|
| I1 | Rutas relativas. Un solo `import` por módulo | VIGENTE |
| I2 | En módulos `.js` que también importan las pruebas de Node, escribir la extensión `.js` (Node la exige) | VIGENTE |
| I3 | En `.jsx` seguir la forma (con o sin extensión) del archivo que se edita | VIGENTE |
| I4 | Orden sugerido: bibliotecas externas, módulos del proyecto, estilos | RECOMENDACIÓN |
| I5 | Sin importaciones circulares ni envoltorios o reexportaciones "de compatibilidad" | VIGENTE |
| I6 | Orden de imports automático | PENDIENTE (requiere ESLint) |

### 2.5 Estructura de componentes React

| # | Regla | Etiqueta |
|---|---|---|
| C1 | Un componente hace una cosa: presenta, coordina estado o carga datos | RECOMENDACIÓN |
| C2 | No añadir más lógica a `FleetMap.jsx`, `FleetGeofenceReports.jsx` ni `Admin.jsx`; su descomposición está planificada | RECOMENDACIÓN |
| C3 | Los efectos declaran todas sus dependencias y limpian temporizadores, suscripciones y peticiones | VIGENTE (práctica observada, p. ej. el patrón `cancelado` de `FleetMap.jsx`) |
| C4 | No añadir `eslint-disable` sin comentario que explique el motivo | VIGENTE (los existentes lo explican) |
| C5 | El estado derivado se calcula con `useMemo`; no se duplica en otro estado | RECOMENDACIÓN |
| C6 | `key` estable en listas | RECOMENDACIÓN |
| C7 | No usar `dangerouslySetInnerHTML` con datos externos sin `DOMPurify`. Hoy no hay usos en `src/` | VIGENTE |
| C8 | Reglas de hooks comprobadas por ESLint (`react-hooks`) | PENDIENTE |

### 2.6 Separación entre lógica y presentación

| # | Regla | Etiqueta |
|---|---|---|
| L1 | El cálculo que no necesite DOM, red ni estado de React va en una función pura | VIGENTE (es la base del refactor 1B/1C) |
| L2 | La lógica pura se ubica según la arquitectura: genérico en `src/shared/lib`, concepto de dominio en `src/entities/<concepto>/lib`, capacidad en `src/features/<capacidad>/lib` | VIGENTE |
| L3 | Un `feature` no importa de otro `feature`; `entities` no importa de `features`; `shared` no importa de las anteriores | VIGENTE |
| L4 | Código nuevo de dominio no se añade a `src/lib` | RECOMENDACIÓN |
| L5 | Movimiento de archivos con `git mv`; la cabecera con la ruta se actualiza | VIGENTE |

### 2.7 Funciones puras y reutilización

| # | Regla | Etiqueta |
|---|---|---|
| F1 | Buscar antes de escribir: ¿existe ya una función equivalente? | RECOMENDACIÓN |
| F2 | Antes de unificar dos funciones parecidas, demostrar su equivalencia con casos límite (por ejemplo, `textoDuracion` y `duracionTexto` **no** son equivalentes) | VIGENTE |
| F3 | Las funciones puras no mutan sus argumentos ni dependen de la hora o de la zona del sistema. Las fechas se parsean con offset o con `src/shared/lib/tiempoLima.js` | VIGENTE |
| F4 | Parámetros por defecto en lugar de comprobar `undefined` | RECOMENDACIÓN |

### 2.8 Manejo de errores

| # | Regla | Etiqueta |
|---|---|---|
| E1 | Sin `catch` vacío. Cada `catch` informa, registra con contexto o devuelve un valor por defecto documentado y seguro | RECOMENDACIÓN (hay `catch` vacíos heredados, p. ej. en `src/main.jsx`) |
| E2 | Toda promesa tiene manejo de rechazo | RECOMENDACIÓN |
| E3 | Los mensajes a la persona usuaria no exponen trazas, nombres de tablas ni claves | VIGENTE |
| E4 | Sin `console.log` de depuración en commits | RECOMENDACIÓN (existen usos heredados) |

### 2.9 Validación de datos

| # | Regla | Etiqueta |
|---|---|---|
| D1 | Validar tipo, rango y tamaño en los bordes: formularios, `api/*.js`, webhooks, `sentinel-ingest` | VIGENTE para código nuevo; revisión de lo existente **pendiente de verificación** |
| D2 | No asumir la forma de respuestas externas: usar `?.` y valores por defecto | RECOMENDACIÓN |
| D3 | Normalizar texto (`trim`, mayúsculas) en un solo lugar, como en `normalizarDivision` | RECOMENDACIÓN |

### 2.10 Comentarios y documentación

| # | Regla | Etiqueta |
|---|---|---|
| M1 | Comentar el porqué, no el qué | VIGENTE (práctica extendida) |
| M2 | Cabecera con propósito en módulos de `lib/`; actualizar la ruta al mover un archivo | VIGENTE |
| M3 | JSDoc en funciones públicas con estructuras o retornos no evidentes | RECOMENDACIÓN |
| M4 | Sin código comentado | RECOMENDACIÓN |
| M5 | `TODO(nombre): qué falta y por qué` | RECOMENDACIÓN |
| M6 | Un cambio que falsea una cifra o ruta de la documentación la actualiza en el mismo commit | VIGENTE |

### 2.11 Duplicación y valores mágicos

| # | Regla | Etiqueta |
|---|---|---|
| V1 | Nombrar los umbrales, plazos y límites con significado. Una constante se define en un solo lugar (como `PAGINA`) | RECOMENDACIÓN |
| V2 | El comentario de una constante explica la razón del valor | RECOMENDACIÓN |
| V3 | Las unidades van en el nombre cuando no son evidentes (`corteMs`, `duracion_segundos`) | VIGENTE |
| V4 | Código duplicado conocido (`partesPeru`, `normalizarPlaca`, `rangoDiaLima`, `DIA_SEGUNDOS`) se trata como fase propia con prueba de equivalencia, no como parte de otro cambio | VIGENTE |
| V5 | Medición automática de duplicación y complejidad | PENDIENTE |

### 2.12 Seguridad al codificar

El detalle y las restricciones del modelo de datos están en la [Política de seguridad](../security/SECURITY_POLICY.md).

| # | Regla | Etiqueta |
|---|---|---|
| S1 | Ningún secreto, clave ni token en código, pruebas, documentos ni registros | VIGENTE |
| S2 | Las variables `VITE_*` son públicas (van al bundle). Solo para valores públicos | VIGENTE |
| S3 | `SUPABASE_SERVICE_ROLE_KEY` y similares solo en `api/` y Edge Functions, nunca en `src/` | VIGENTE (hoy no hay coincidencias en `src/`) |
| S4 | La autorización no depende del frontend. `empresa_activa_id` es contexto de interfaz | VIGENTE |
| S5 | No añadir `empresa_id` a `usuarios`; no cambiar tipos de `user_id` ni relaciones sin análisis y autorización | VIGENTE |
| S6 | Sin dependencias nuevas sin autorización y justificación | VIGENTE |
| S7 | Análisis estático de seguridad (`npm audit`, `eslint-plugin-security`, análisis de secretos) | PENDIENTE |

### 2.13 Consultas a Supabase

| # | Regla | Etiqueta |
|---|---|---|
| Q1 | Usar el cliente exportado por `src/lib/supabase.js`. No crear clientes nuevos ni usar la clave anónima directamente | VIGENTE |
| Q2 | Consultas parametrizadas con el cliente (`.eq`, `.in`, argumentos de `rpc`). Prohibido concatenar texto de usuario en filtros o SQL | VIGENTE |
| Q3 | Revisar siempre `error` de la respuesta y decidir qué hacer | VIGENTE |
| Q4 | Limitar o paginar consultas con muchas filas. Límites conocidos: 1.000 filas por respuesta y 8 s por consulta; el cliente corta a los 25 s | VIGENTE |
| Q5 | El filtro por empresa (`empresa_id`) en el cliente es una conveniencia, no una protección. El aislamiento lo garantiza RLS | VIGENTE |
| Q6 | En código nuevo, centralizar las consultas en una función con nombre (capa de datos del módulo) y no repartir `from(...).select(...)` en componentes | RECOMENDACIÓN |
| Q7 | Capa de repositorio común | PENDIENTE (Fase 2A) |

### 2.14 API (`api/`) y funciones backend

| # | Regla | Etiqueta |
|---|---|---|
| B1 | Cada endpoint declara si es público, autenticado o administrativo y lo aplica | RECOMENDACIÓN (el estado actual por endpoint está **pendiente de verificación**) |
| B2 | Validar método, parámetros y tamaño del cuerpo antes de usarlos | RECOMENDACIÓN |
| B3 | Las claves de terceros se leen de variables de entorno, nunca del cuerpo de la petición ni de la respuesta | VIGENTE |
| B4 | Errores sin detalles internos al cliente | VIGENTE |
| B5 | No crear un archivo nuevo en `api/` sin confirmar el límite de funciones del plan de Vercel (hoy hay 12 archivos) | VIGENTE |
| B6 | Lógica nueva de WhatsApp/Sentinel va en Edge Functions de Supabase | VIGENTE (decisión documentada; no hay ADR) |
| B7 | Edge Functions (Deno) usan el mapa de `supabase/functions/deno.json`. El código compartido con Node debe cargar en ambas plataformas | VIGENTE |

### 2.15 SQL y migraciones

| # | Regla | Etiqueta |
|---|---|---|
| Y1 | Cambios de esquema como migración versionada en `supabase/migrations/AAAAMMDDNNNN_descripcion.sql`, con revisión previa | RECOMENDACIÓN (hoy la mayor parte del esquema está en `scripts/`) |
| Y2 | Scripts idempotentes cuando sea posible (`create or replace`, `if not exists`) | RECOMENDACIÓN |
| Y3 | Cambios de RLS solo con análisis de impacto y autorización | VIGENTE |

---

## 3. Verificación mínima antes de entregar un cambio

Comandos que existen hoy:

```bash
npm test                 # node --test "tests/*.test.mjs"
npm run build            # vite build
git diff --check         # espacios y marcadores de conflicto
git status --short       # el alcance coincide con lo autorizado
```

Para cambios que muevan archivos, además: búsqueda de rutas antiguas residuales (`grep -rn "<ruta antigua>" src tests api scripts`).

La lista completa de criterios de aceptación está en la [Definition of Done](DEFINITION_OF_DONE.md).

---

## 4. Mejoras pendientes de adopción

| Mejora | Condición para adoptarla |
|---|---|
| ESLint con reglas esenciales (`no-unused-vars`, `no-undef`, `react-hooks/*`) | Decisión del equipo; primero en modo informativo |
| Prettier | Solo sobre archivos nuevos o tocados |
| Guía Airbnb | ADR con configuración concreta |
| `.editorconfig` | Decisión del equipo |
| CI (GitHub Actions) con `npm ci`, `npm test`, `npm run build` | Acceso al repositorio |
| `npm audit` informativo | CI |
| Medición de complejidad y duplicación | Primero medir; umbrales con datos |
| Verificación de tipos con JSDoc y `tsc --noEmit` | Evaluar. Hoy `typescript` está sin configurar |
| Revisión del uso de `firebase` y `typescript` en `package.json` | **Pendiente de verificación** |

Cada herramienta debe justificarse por un problema concreto y registrar su configuración en el repositorio.

## 5. Referencias

Airbnb JavaScript Style Guide, ESLint, Prettier, ISO/IEC 25010 (mantenibilidad), CERT y OWASP (principios de codificación segura). Son orientaciones. **Agrilux no declara conformidad formal con ninguna.** MISRA no aplica a React/JavaScript.

## 6. Historial del documento

| Versión | Fecha | Cambios |
|---|---|---|
| 1.0 | 2026-12-17 | Primera versión. Distingue reglas vigentes, recomendaciones y mejoras pendientes según las herramientas realmente instaladas |
