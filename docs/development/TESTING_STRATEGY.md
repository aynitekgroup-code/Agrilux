# Estrategia de pruebas de Agrilux

## Control documental

| Campo | Valor |
|---|---|
| Nombre del documento | Estrategia de pruebas de Agrilux |
| Código | AGX-DEV-003 |
| Versión | 1.0 |
| Estado | Borrador inicial |
| Fecha de elaboración | 2026-12-17 |
| Responsable | Por definir |
| Última actualización | 2026-12-17 |
| Documentos relacionados | [Plan de mejora técnica](../PLAN_MEJORA_TECNICA_AGRILUX.md) (sección 10) · [Definition of Done](DEFINITION_OF_DONE.md) · [Estándares de codificación](CODING_STANDARDS.md) · [Metodología](METODOLOGIA_DESARROLLO.md) · [Seguridad](../security/SECURITY_POLICY.md) · [Despliegue](../operations/DEPLOYMENT_GUIDE.md) |

**Convención de actualización.** Cuando se instale una herramienta o se implemente un tipo de prueba, su fila cambia de "No existe" a "En uso" en la misma modificación. Las cifras de pruebas se actualizan solo con resultados de una ejecución real.

---

## 1. Estado real verificado

| Aspecto | Estado |
|---|---|
| Ejecutor | `node --test "tests/*.test.mjs"` (script `npm test`). Usa `node:test` y `node:assert/strict`. |
| Archivos de prueba | 61 en `tests/` (solo primer nivel; el patrón no recorre subcarpetas) |
| Última ejecución registrada | 410 pruebas, 410 aprobadas, 0 fallidas, tras la fase 1C.7b (auditoría independiente) |
| Cobertura de código | **Sin medir.** No hay herramienta de cobertura instalada. No se declara ningún porcentaje. |
| Pruebas de componentes React | **No existen.** No hay jsdom, Testing Library ni Vitest. |
| Pruebas de extremo a extremo | **No existen.** |
| Pruebas visuales automatizadas | **No existen.** |
| Pruebas de RLS y permisos | **No existen** en el repositorio. |
| Pruebas contra Supabase real o local | **No existen.** Hay un script `scripts/verificar-supabase.sql` y `scripts/verificar-resumen-flota.mjs` (uso manual, no revisados en detalle para este documento). |
| Pruebas de modo sin conexión (IndexedDB) | **No existen.** |
| Pruebas de rendimiento | **No existen.** Solo se observa el tamaño de los chunks en `npm run build`. |
| CI | **No existe** |

Las pruebas actuales cubren, sobre todo, **lógica pura**: Hunter, AgroTrack (visitas, geocercas, divisiones, matrices), Zonar, Sentinel (riesgos, mensajes, asistente, simulador), voz y fechas. Algunas importan código de `supabase/functions` (Sentinel) y de `api/`. Una de ellas, `envivoPresupuesto`, depende del mapa de importaciones de Deno.

---

## 2. Tipos de prueba

Para cada tipo: qué verifica, herramienta real o candidata, y estado.

| Tipo | Qué verifica | Herramienta | Estado |
|---|---|---|---|
| Unitaria | Funciones puras y utilidades | `node --test` | **En uso** |
| Caracterización | Fija el comportamiento actual antes de mover o cambiar código | `node --test` | **En uso** (fase 1C.4 como ejemplo) |
| Regresión | Que lo que funcionaba sigue funcionando | Suite completa + comparación diferencial en refactor | **En uso** |
| Integración | Varias piezas juntas con datos simulados | `node --test` con simulación del cliente de Supabase | **Parcial.** La estrategia de simulación está **verificada en un experimento** (hook de resolución con `module.register`) pero **no implementada** en el repositorio |
| Componentes | Renderizado e interacción de React | Candidata: Vitest + Testing Library + jsdom | **Propuesto.** Requiere decisión y nuevas dependencias |
| Funcionales | Un flujo de usuario completo | Candidata: Playwright o similar; por ahora, checklist manual | **Manual** |
| Visuales | Aspecto de mapas, capas, leyendas | Checklist manual en navegador y Android | **Manual** |
| Autenticación y permisos | Un usuario ve solo datos de sus empresas; roles de `empresa_miembros` | Proyecto Supabase de pruebas con RLS activo y usuarios de dos empresas | **Propuesto** (no existe) |
| Conexión con Supabase | RPC, consultas, políticas, funciones SQL | Proyecto de pruebas o base local | **Propuesto** |
| APIs (`api/*.js`, Edge Functions) | Método, validación, autorización, errores | `node --test` invocando el manejador con peticiones simuladas | **Parcial** (algunas pruebas importan módulos de `api/` y de funciones) |
| PWA | Instalación, caché, actualización del service worker | Lighthouse y comprobación manual | **Manual / propuesto** |
| Capacitor (Android) | Permisos, cámara, voz, GPS, redirección de `/api` | Dispositivo o emulador; comprobación manual | **Manual** |
| Sin conexión | Cola y recuperación de `offlineStorage` | Simulación de IndexedDB + comprobación manual | **Propuesto** |
| IoT (Sentinel) | Contrato de ingesta, reglas de riesgo, mensajes | `tests/sentinel*.test.mjs` con el simulador | **En uso para lógica pura y simulador.** Con hardware real: **no aplica aún** (no hay hardware) |
| Rendimiento | Tamaño de bundle, tiempos de carga y de consulta | Suma de chunks de `npm run build`, Lighthouse | **Parcial** (solo tamaño, de forma informal) |
| Despliegue | La versión publicada arranca y funciona | Humo posterior al despliegue (ver [Guía de despliegue](../operations/DEPLOYMENT_GUIDE.md)) | **Propuesto** |

---

## 3. Qué se ejecuta y cuándo

### 3.1 Antes de cada commit (obligatorio)

```bash
npm test
npm run build
git diff --check
git status --short
```

- Todas las pruebas pasan. Si una falla, se corrige el código o se justifica el cambio de la expectativa. No se altera la prueba solo para que pase.
- El alcance de archivos coincide con lo autorizado.

### 3.2 Antes de aceptar un cambio

Lo anterior, más lo que corresponda por tipo de cambio:

| Tipo de cambio | Comprobaciones adicionales |
|---|---|
| Lógica pura nueva | Pruebas unitarias con casos límite (3.4) |
| Lógica pura sin pruebas que se va a mover | Pruebas de caracterización **antes** de moverla |
| Refactor de código existente | Equivalencia (3.3) y comparación de la suma de todos los chunks antes y después |
| Cambio visual o de mapa | Checklist manual en navegador (y Android si aplica) |
| Cambio de datos, RLS o RPC | Revisión explícita, prueba con usuarios de dos empresas (cuando exista el entorno), plan de reversión |
| Cambio de API o Edge Function | Prueba del manejador, revisión de autenticación y validación |
| Cambio de dependencias o build | Autorización previa, `npm ci` limpio, build y pruebas |

### 3.3 Equivalencia en refactor (práctica ya aplicada)

1. **Cuerpo idéntico:** hash del bloque original (`git show HEAD:<ruta>`) frente al movido.
2. **Comparación diferencial:** ejecutar el código anterior y el nuevo con los mismos datos generados con semilla fija, y comparar resultados.
3. Si hay fechas o zonas horarias, repetir con `TZ=UTC`, `TZ=America/Lima` y `TZ=Asia/Tokyo`.
4. Sin referencias residuales a la ruta antigua en `src`, `tests`, `api`, `scripts`.
5. Sin envoltorios ni reexportaciones, y sin ciclos de importación.

### 3.4 Casos que toda prueba de lógica pura debería considerar

- Entrada vacía o por defecto.
- `null` y `undefined`.
- Valores inválidos (fechas inválidas, texto en lugar de número).
- Límites exactos (diferencia entre `>` y `>=`).
- Orden de los resultados.
- Normalización (espacios, mayúsculas).
- Zona horaria, si hay fechas.

### 3.5 Antes de pasar a producción

Además de lo anterior:

- Pruebas pasando en un entorno limpio (instalación desde cero). Hoy **no hay CI**, así que se hace a mano.
- Despliegue en un entorno de pruebas o vista previa, si existe (ver [Guía de despliegue](../operations/DEPLOYMENT_GUIDE.md)).
- Comprobación manual de los flujos tocados en navegador y en Android.
- Revisión de migraciones y RLS si hubo cambios de datos.
- Plan de reversión.

---

## 4. Reglas para escribir pruebas

| Regla | Detalle |
|---|---|
| Ubicación | `tests/<tema>.test.mjs`. Auxiliares compartidos en una subcarpeta (por ejemplo `tests/_soporte/`, que **hoy no existe**) para que el patrón no los ejecute como pruebas. |
| Independencia | Sin depender del orden, de la hora actual ni de la red |
| Datos | Sintéticos. Sin datos reales de clientes, placas reales ni coordenadas de personas |
| Falla si se rompe | Una prueba nueva debe fallar si el comportamiento se rompe. Para lógica crítica, comprobarlo con un cambio deliberado temporal (prueba de mutación manual) |
| Nombres | Descripción del comportamiento esperado, en español |
| Simulación de Supabase | Hook de resolución con `module.register` dentro de la prueba. No se usa `mock.module`, que falla con importaciones sin extensión |

---

## 5. Métricas de seguimiento de pruebas

| Indicador | Línea base comprobada | Meta |
|---|---|---|
| Pruebas aprobadas | 410/410 (última ejecución registrada) | 100 % en cada cambio |
| Cobertura | **Sin medir** | Medir primero. No fijar un porcentaje sin datos |
| Pruebas por tipo (componentes, integración, permisos) | 0 de componentes, permisos y RLS | Por definir |

No se declaran resultados que no se hayan obtenido en una ejecución real.

---

## 6. Hoja de ruta de la estrategia

Propuesta, sin fechas:

1. CI con `npm ci`, `npm test`, `npm run build`, `git diff --check`.
2. Estrategia de simulación de Supabase en el repositorio (requisito de la fase 1C.8).
3. Medición de cobertura, primero informativa.
4. Entorno de pruebas de Supabase con usuarios de dos empresas para probar RLS.
5. Pruebas de componentes, **solo si** el equipo las aprueba.
6. Pruebas de humo posteriores al despliegue.

## 7. Referencias

ISO/IEC 25010 (características de calidad como guía de qué probar). Es orientación; no hay evaluación formal.

## 8. Historial del documento

| Versión | Fecha | Cambios |
|---|---|---|
| 1.0 | 2026-12-17 | Primera versión, con el estado real de las herramientas y pruebas |
