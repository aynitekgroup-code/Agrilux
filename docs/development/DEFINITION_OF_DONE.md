# Definition of Done (DoD) de Agrilux

## Control documental

| Campo | Valor |
|---|---|
| Nombre del documento | Definition of Done de Agrilux |
| Código | AGX-DEV-004 |
| Versión | 1.0 |
| Estado | Borrador inicial |
| Fecha de elaboración | 2026-12-17 |
| Responsable | Por definir |
| Última actualización | 2026-12-17 |
| Documentos relacionados | [Plan de mejora técnica](../PLAN_MEJORA_TECNICA_AGRILUX.md) (sección 7.3) · [Metodología](METODOLOGIA_DESARROLLO.md) · [Estándares de codificación](CODING_STANDARDS.md) · [Estrategia de pruebas](TESTING_STRATEGY.md) · [Política de seguridad](../security/SECURITY_POLICY.md) · [Guía de despliegue](../operations/DEPLOYMENT_GUIDE.md) |

**Convención de actualización.** Cuando una herramienta pase a existir (por ejemplo, CI o linter), el criterio que hoy se comprueba a mano se marca como automático. Se anota en el historial.

---

## 1. Cómo usar este documento

Una tarea está **terminada** solo si cumple todos los criterios **obligatorios** y los **condicionales** que le apliquen. Cada criterio indica cómo se comprueba. Sin evidencia, el criterio no se considera cumplido.

- **O** = obligatorio para todo cambio.
- **C** = condicional: aplica según el tipo de tarea (columna "Aplica cuando").
- Hoy no hay CI. La comprobación se hace a mano y se deja constancia en la revisión del cambio.

---

## 2. Criterios obligatorios (todo cambio)

| # | Criterio | Cómo se verifica | Tipo |
|---|---|---|---|
| 1 | **Alcance.** Los archivos modificados coinciden con los autorizados y no hay cambios ajenos | `git status --short` y `git diff --stat` revisados | O |
| 2 | **Pruebas.** `npm test` termina sin fallos | Salida del comando | O |
| 3 | **Build.** `npm run build` termina sin errores | Salida del comando | O |
| 4 | **Espacios y conflictos.** `git diff --check` sin avisos | Salida del comando | O |
| 5 | **Estándares.** Se cumplen las reglas **VIGENTES** de [CODING_STANDARDS](CODING_STANDARDS.md) | Revisión del diff | O |
| 6 | **Sin secretos ni datos personales** en el cambio, las pruebas, los registros o los documentos | Revisión del diff | O |
| 7 | **Sin restricciones violadas.** No se tocó nada que requiera autorización expresa sin tenerla (Supabase, SQL, RLS, `AuthContext`, `AgentProvider`, dependencias, `FleetMap.jsx`) | Revisión del diff | O |
| 8 | **Revisión.** Otra persona o una auditoría independiente revisó el cambio | Registro de la revisión | O |
| 9 | **Documentación.** Si el cambio invalida un dato de la documentación (rutas, cifras, descripciones), se actualizó o se señaló | Revisión del diff de `docs/` | O |
| 10 | **Trazabilidad.** Commit con mensaje `tipo(ámbito): descripción (fase X)`, un propósito por commit | `git log` | O |

---

## 3. Criterios condicionales

### 3.1 Requisitos funcionales

| # | Criterio | Aplica cuando | Cómo se verifica |
|---|---|---|---|
| F1 | Cumple los criterios de aceptación de la historia o requisito | Funcionalidad nueva o cambiada | Checklist con cada criterio y su evidencia |
| F2 | Los casos límite están definidos y probados | Hay lógica con entradas variables | Pruebas unitarias (ver [Estrategia de pruebas](TESTING_STRATEGY.md), 3.4) |
| F3 | Compatibilidad con funcionalidades existentes | Se tocó código compartido | Suite completa y revisión de consumidores (`grep` de usos) |

### 3.2 Calidad del código y pruebas automatizadas

| # | Criterio | Aplica cuando | Cómo se verifica |
|---|---|---|---|
| Q1 | Hay pruebas nuevas o ajustadas que **fallarían** si se rompe el comportamiento | Se añade o cambia lógica | Revisión; para lógica crítica, cambio deliberado temporal para comprobar que la prueba detecta el fallo |
| Q2 | Lógica pura sin pruebas se **caracteriza antes** de moverse | Refactor de código sin cobertura | Pruebas previas en el historial del cambio |
| Q3 | Sin código duplicado nuevo; sin duplicados "unificados" sin prueba de equivalencia | Se añade o fusiona código | Búsqueda de funciones equivalentes; prueba de equivalencia |
| Q4 | Sin código muerto nuevo ni exportaciones sin uso | Se añade código | Búsqueda de usos |
| Q5 | Errores manejados y entradas externas validadas | Se añade código que usa red, datos externos o formularios | Revisión |

### 3.3 Refactor y arquitectura

| # | Criterio | Aplica cuando | Cómo se verifica |
|---|---|---|---|
| R1 | **Equivalencia:** cuerpo idéntico (hash) y comparación diferencial contra el código anterior | Movimiento o extracción de lógica | Comparación contra `HEAD` anterior |
| R2 | Varias zonas horarias (`UTC`, `America/Lima`, `Asia/Tokyo`) | La lógica trabaja con fechas | Comparación con `TZ=` |
| R3 | Sin rutas antiguas residuales, envoltorios, reexportaciones ni ciclos | Se movieron archivos | `grep` en `src`, `tests`, `api`, `scripts` |
| R4 | Respeta las capas y la regla de dependencias de la [arquitectura](../architecture/SYSTEM_ARCHITECTURE.md) | Se creó o movió un módulo | Revisión de importaciones |
| R5 | Suma total de chunks comparada antes y después | Cambia la estructura de módulos | Salida de `npm run build` de ambos estados |
| R6 | Movimiento con `git mv` y cabecera actualizada | Se movió un archivo | `git status` muestra renombrado |
| R7 | [ADR](../architecture/ADR/README.md) registrado | Hay una decisión de arquitectura difícil de revertir | Archivo ADR enlazado |

### 3.4 Validación visual y de plataforma

| # | Criterio | Aplica cuando | Cómo se verifica |
|---|---|---|---|
| V1 | Comprobación manual en navegador de las pantallas tocadas (escritorio y móvil) | Cambia interfaz, mapa, capas o leyendas | Checklist con nombre de quien comprobó y qué flujo |
| V2 | Comprobación en Android (WebView) | Cambia código con APIs nativas, offline o redirección de `/api` | Dispositivo o emulador |
| V3 | PWA: instalación y actualización del service worker | Cambia `vite.config.js` o la caché | Comprobación manual |
| V4 | Sin cambios inesperados en el tamaño del bundle | Cambia la estructura de módulos o dependencias | Comparación de chunks |

### 3.5 Seguridad

| # | Criterio | Aplica cuando | Cómo se verifica |
|---|---|---|---|
| S1 | La autorización se decide en backend o RLS, no en el frontend | Se accede a datos de empresa | Revisión de la consulta y la política |
| S2 | Aislamiento entre empresas comprobado con usuarios de dos empresas | Cambia RLS, RPC o consultas de datos | Prueba con dos empresas (cuando exista el entorno de pruebas) |
| S3 | Sin `empresa_id` en `usuarios`; contexto empresarial por `empresa_miembros`; sin cambios de tipo en `user_id` | Cambia el modelo de usuarios | Revisión y autorización explícita |
| S4 | Sin `service_role` ni secretos en `src/` o en variables `VITE_*` | Se añaden variables o llamadas | `grep` y revisión |
| S5 | Endpoint declara si es público, autenticado o administrativo y lo aplica; entradas validadas | Se crea o cambia `api/*.js` o Edge Function | Revisión y prueba del manejador |
| S6 | Dependencia nueva autorizada y revisada | Cambia `package.json` | Autorización registrada, `npm audit` informativo |

### 3.6 Datos y migraciones

| # | Criterio | Aplica cuando | Cómo se verifica |
|---|---|---|---|
| D1 | Migración versionada, revisada, con plan de reversión o declaración de irreversibilidad | Cambia el esquema | Archivo de migración y revisión |
| D2 | Respaldo y autorización previos | Hay riesgo de pérdida de datos | Registro de la autorización |
| D3 | Los scripts son reejecutables sin daño (idempotentes) cuando es posible | Scripts SQL | Revisión |

### 3.7 Despliegue

| # | Criterio | Aplica cuando | Cómo se verifica |
|---|---|---|---|
| P1 | Variables de entorno nuevas documentadas (sin valores) y configuradas en el entorno | Se añade una variable | Actualización de `.env.example` y de la [Guía de despliegue](../operations/DEPLOYMENT_GUIDE.md) |
| P2 | Verificación posterior al despliegue ejecutada | Se despliega | Lista de la guía de despliegue |
| P3 | Plan de reversión disponible | Se despliega | Documentado en el cambio |

### 3.8 IoT e IA

| # | Criterio | Aplica cuando | Cómo se verifica |
|---|---|---|---|
| I1 | Los datos simulados están marcados y no se presentan como reales | Cambia Sentinel o su interfaz | Revisión (origen `simulador`) |
| I2 | Salidas de IA con limitación visible y sin secretos ni datos personales innecesarios en prompts | Cambia diagnóstico, voz o asistente | Revisión |

---

## 4. Cuándo NO se puede dar por terminado

Una tarea no está terminada si:

- Alguna prueba falla o se alteró para que pasara.
- El build falla.
- Hay archivos modificados fuera del alcance.
- Hay secretos o datos personales en el cambio.
- Un criterio obligatorio no tiene evidencia.
- Falta la comprobación visual en un cambio de interfaz.
- Una auditoría independiente lo **rechazó** y no se atendieron sus hallazgos.

"Aprobada con observaciones" permite avanzar solo si las observaciones quedan registradas con responsable.

---

## 5. Plantilla de registro (para el cambio)

```text
Tarea / fase:
Archivos afectados:
Obligatorios: 1[ ] 2[ ] 3[ ] 4[ ] 5[ ] 6[ ] 7[ ] 8[ ] 9[ ] 10[ ]
Condicionales aplicables (códigos):
Resultados: npm test = __/__ | npm run build = OK/ERROR | git diff --check = OK/avisos
Comprobación visual (quién / qué): 
Observaciones y responsables:
Veredicto de revisión: aprobada / aprobada con observaciones / rechazada
```

No se completan resultados sin haberlos obtenido de una ejecución real.

## 6. Historial del documento

| Versión | Fecha | Cambios |
|---|---|---|
| 1.0 | 2026-12-17 | Primera versión. Desarrolla la sección 7.3 del plan de mejora técnica |
