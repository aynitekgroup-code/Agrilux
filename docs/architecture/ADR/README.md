# Registros de decisiones de arquitectura (ADR)

## Control documental

| Campo | Valor |
|---|---|
| Nombre del documento | Sistema de registros de decisiones de arquitectura (ADR) |
| Código | AGX-ARQ-ADR-000 |
| Versión | 1.0 |
| Estado | Borrador inicial |
| Fecha de elaboración | 2026-12-17 |
| Responsable | Por definir |
| Última actualización | 2026-12-17 |
| Documentos relacionados | [Arquitectura del sistema](../SYSTEM_ARCHITECTURE.md) · [Plantilla](ADR_TEMPLATE.md) · [Plan de mejora técnica](../../PLAN_MEJORA_TECNICA_AGRILUX.md) |

**Convención de actualización.** Un cambio en las reglas de este sistema incrementa la versión y se anota en el historial al final.

---

## 1. Qué es un ADR

Un ADR (Architecture Decision Record) es un documento corto que registra **una** decisión de arquitectura: qué se decidió, por qué, qué alternativas se descartaron y qué consecuencias tiene. Sirve para que una decisión se entienda meses después sin depender de la memoria de quien la tomó.

Un ADR **no** es un diseño completo ni un informe de fase. Una decisión por documento.

## 2. Cuándo crear un ADR

Cree un ADR cuando la decisión:

- Cambia la estructura del proyecto (capas, carpetas, dependencias entre módulos).
- Introduce, reemplaza o retira una tecnología, biblioteca o servicio.
- Afecta la seguridad, el modelo de datos o la autorización (por ejemplo, cambios sobre `empresa_miembros` o RLS).
- Es costosa de revertir o condiciona trabajo futuro.
- Se discutió entre alternativas reales y alguien podría volver a preguntar "¿por qué así?".

No cree un ADR para correcciones, cambios de estilo ni decisiones locales y reversibles de una función.

## 3. Estados

| Estado | Significado |
|---|---|
| **Propuesto** | Está en discusión. No obliga a nadie. |
| **Aceptado** | Fue aprobado por quien corresponda y rige desde su fecha. |
| **Rechazado** | Se evaluó y se descartó. Se conserva para no repetir la discusión. |
| **Sustituido** | Otro ADR lo reemplaza. Debe indicar cuál (`Sustituido por ADR-00NN`). |
| **Retirado** | Dejó de aplicar sin que otro lo sustituya. Debe indicar el motivo. |

## 4. Identificación y numeración

- Archivo: `ADR-NNNN-titulo-en-kebab-case.md`, dentro de `docs/architecture/ADR/`. Ejemplo de formato: `ADR-0001-ejemplo-de-nombre.md`.
- `NNNN` es un número secuencial de cuatro dígitos, empezando en `0001`. No se reutiliza ni se renumera, aunque el ADR se rechace o se retire.
- El título describe la decisión, no el problema ("Usar X para Y").
- Un ADR aceptado **no se edita** salvo para corregir errores o cambiar su estado. Si la decisión cambia, se crea un ADR nuevo que lo sustituye.

## 5. Cómo registrar una decisión

1. Copiar [`ADR_TEMPLATE.md`](ADR_TEMPLATE.md) con el nombre `ADR-NNNN-…md`.
2. Completar todas las secciones. Si falta información, escribir "Pendiente de verificación" y no rellenar con suposiciones.
3. Comprobar las afirmaciones contra el repositorio (archivos, commits, configuración) y citarlas en "Referencias".
4. Registrarlo con estado **Propuesto** y revisarlo con el equipo.
5. Al aceptarlo o rechazarlo, cambiar el estado y la fecha, y agregarlo al índice de la sección 6.
6. Enlazarlo desde los documentos que lo usan (por ejemplo, [la arquitectura](../SYSTEM_ARCHITECTURE.md)).

Quien propone y quien aprueba **son roles por definir** (ver [Metodología](../../development/METODOLOGIA_DESARROLLO.md)).

## 6. Índice de ADR

Aún no hay ADR registrados. Esta V1 no crea ADR históricos ni ficticios.

| Número | Título | Estado | Fecha |
|---|---|---|---|
| — | — | — | — |

### Decisiones candidatas a formalizar

Estas decisiones **ya se aplican** según la documentación y el código, pero no tienen ADR. Es una lista de candidatas, no de decisiones registradas. Cada una debe documentarse con su contexto real antes de aceptarse.

- Modelo de empresa por `empresa_miembros` (sin `empresa_id` en `usuarios`) y papel de `empresa_activa_id`.
- Migración progresiva hacia una estructura por capas (`app/features/entities/shared`) con la regla de dependencias.
- Estrategia de refactor "sin envoltorios ni reexportaciones".
- Ubicación de la lógica de WhatsApp/Sentinel en Edge Functions por el tope de funciones de Vercel.
- Uso del proxy `/api/supabase-proxy` para el cliente de Supabase.

## 7. Historial del documento

| Versión | Fecha | Cambios |
|---|---|---|
| 1.0 | 2026-12-17 | Primera versión |
