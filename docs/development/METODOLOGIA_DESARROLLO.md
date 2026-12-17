# Metodología de desarrollo de Agrilux

## Control documental

| Campo | Valor |
|---|---|
| Nombre del documento | Metodología de desarrollo de Agrilux |
| Código | AGX-DEV-001 |
| Versión | 1.0 |
| Estado | Borrador inicial |
| Fecha de elaboración | 2026-12-17 |
| Responsable | Por definir |
| Última actualización | 2026-12-17 |
| Documentos relacionados | [Plan de mejora técnica](../PLAN_MEJORA_TECNICA_AGRILUX.md) (sección 7) · [Definition of Done](DEFINITION_OF_DONE.md) · [Estándares de codificación](CODING_STANDARDS.md) · [Estrategia de pruebas](TESTING_STRATEGY.md) · [Arquitectura](../architecture/SYSTEM_ARCHITECTURE.md) · [ADR](../architecture/ADR/README.md) |

**Convención de actualización.** Los cambios en el proceso incrementan la versión y se anotan en el historial. Un cambio que altere responsabilidades o puertas de aprobación necesita acuerdo expreso del equipo.

---

## 1. Qué describe y qué no describe este documento

Este documento define **cómo se propone trabajar**. No afirma que Agrilux ya aplique RUP o Scrum de manera formal.

**Evidencia observada en el repositorio:**

| Práctica | Evidencia | Valoración |
|---|---|---|
| Trabajo por fases pequeñas y numeradas | Serie 1A, 1B, 1C con commits y documentos `docs/changes/Modularizacion-*.md` | Aplicada de forma consistente en el refactor |
| Auditoría independiente por fase | Revisión previa y posterior de cada fase (alcance, equivalencia, pruebas, build) | Aplicada en el refactor. No está formalizada en un documento hasta este |
| Autorización expresa por fase | Cada fase se pide y se aprueba antes de implementarse | Aplicada |
| Documentación de incidentes y cambios | `docs/changes/Incidente-*.md`, `docs/changes/Cambios-*.md` | Aplicada de forma irregular |
| Product Backlog, sprints, revisiones y retrospectivas | **Sin evidencia** en el repositorio | **No hay implementación formal de Scrum** |
| Fases RUP (Inicio, Elaboración, Construcción, Transición) con hitos | **Sin evidencia** | **No hay implementación formal de RUP** |
| Integración continua | No existe `.github/workflows` | No existe |
| Revisión de código por pares | Sin evidencia en el repositorio (no hay datos de pull requests accesibles) | Pendiente de verificación |

La metodología siguiente es una **propuesta que formaliza lo que ya funciona** y añade lo que falta. Es adoptable de forma progresiva.

---

## 2. Enfoque: RUP como marco, Scrum como ejecución

RUP organiza **qué se decide y cuándo se está listo para avanzar**. Scrum organiza **cómo se trabaja cada ciclo corto**. Se usan como referencias de ingeniería; no se declara certificación ni conformidad formal.

| Fase RUP | Propósito en Agrilux | Prácticas Scrum asociadas | Hito de salida |
|---|---|---|---|
| Inicio | Alcance, objetivos, riesgos y necesidades del trabajo | Refinamiento del backlog | Alcance y riesgos aceptados por la persona responsable del producto |
| Elaboración | Requisitos, arquitectura, diseño y estrategia de pruebas | Sprints de diseño y *spikes* de investigación | Diseño descrito; riesgos principales mitigados o aceptados; ADR si hay decisiones de arquitectura |
| Construcción | Desarrollo, integración y pruebas | Sprints con incrementos verificables | Incremento integrado con pruebas y build en verde |
| Transición | Validación, despliegue y entrega | Revisión del sprint, retrospectiva | Validación con personas usuarias clave y despliegue controlado |

La duración de los ciclos, la cantidad de personas y los roles concretos **están por definir**. Este documento no los fija.

---

## 3. Ciclo de trabajo por tarea

Cada tarea sigue este flujo. Las etapas 2 a 6 corresponden a la práctica ya usada en las fases de refactor.

1. **Requisito o historia.** Qué se necesita y para quién. Para funcionalidad nueva: historia de usuario con criterios de aceptación (sección 4).
2. **Auditoría previa (solo lectura).** Estado actual del código y de Git, dependencias, consumidores, pruebas existentes, riesgos. Termina en un veredicto: aprobada, aprobada con subfases o no aprobada. No cambia archivos.
3. **Autorización.** Una persona responsable aprueba el alcance exacto: archivos que se tocarán, archivos que no, y qué se comprobará.
4. **Implementación incremental.** Cambios pequeños con el alcance autorizado. Una fase, un propósito.
5. **Auditoría posterior independiente.** Comprueba alcance, equivalencia o comportamiento, pruebas y build, sin modificar archivos. Termina en: aprobada, aprobada con observaciones o rechazada.
6. **Validación funcional y visual** cuando el cambio afecta la interfaz (sección 7).
7. **Commit y registro.** Un commit por fase, con mensaje trazable. Se actualiza la documentación afectada.

La persona que implementa y la que audita **deberían ser distintas** (o herramientas distintas). Es la práctica actual del refactor y la que se propone mantener.

---

## 4. Requisitos e historias de usuario

- **Formato propuesto:** "Como *[rol]* quiero *[acción]* para *[beneficio]*", con criterios de aceptación verificables.
- Los roles de producto vienen del modelo existente (por ejemplo `administrador`, `ingeniero`, `supervisor`, `operario` en la membresía de empresa; ver [Arquitectura](../architecture/SYSTEM_ARCHITECTURE.md), sección 7).
- Los requisitos de cada cliente o proyecto concreto se documentan en `docs/` con nombre y fecha (hay ejemplos en `docs/Auditcs/`: `Pomalca-*.md`).
- Dónde se guarda el Product Backlog: **por definir**. Hoy no existe uno en el repositorio.

---

## 5. Análisis y diseño técnico

- Antes de implementar un cambio de varias piezas, se redacta una auditoría previa con: dónde está el código, quién lo usa, qué pruebas lo cubren, alternativas, riesgos y archivos afectados.
- Las decisiones de arquitectura que sean difíciles de revertir se registran como [ADR](../architecture/ADR/README.md).
- El diseño respeta las reglas de capas de la [arquitectura](../architecture/SYSTEM_ARCHITECTURE.md), sección 12.

---

## 6. Implementación incremental

Reglas que hoy se aplican en el refactor y se mantienen:

- Una fase por vez, con alcance de archivos declarado.
- Sin cambios de comportamiento en refactor.
- Sin envoltorios ni reexportaciones temporales.
- `FleetMap.jsx` y otros archivos de alto riesgo solo con autorización expresa y limitados a las líneas acordadas.
- Cambios de Supabase, SQL, RLS, autenticación o dependencias solo con autorización y análisis explícitos.

El detalle técnico está en [Estándares de codificación](CODING_STANDARDS.md).

---

## 7. Validación funcional y visual

- Validación automática: ver [Estrategia de pruebas](TESTING_STRATEGY.md).
- Validación visual: los cambios en mapas, capas, leyendas o pantallas se comprueban manualmente en navegador (y en Android si aplica). Hoy **no hay pruebas visuales automatizadas**.
- Queda registrada en la revisión la persona que la hizo y qué flujo comprobó.

---

## 8. Integración y revisión de código

| Aspecto | Práctica propuesta |
|---|---|
| Ramas | Trabajo en una rama propia. Conflictos de integración: el código funcional de `main` prevalece; lo que corresponde a infraestructura prevalece en la rama de trabajo (regla acordada anteriormente por el equipo). |
| Commits | Un propósito por commit, mensaje `tipo(ámbito): descripción (fase X)`. |
| Revisión | Otra persona o una auditoría independiente revisa alcance, nombres, duplicación, errores, pruebas, seguridad y documentación. |
| Historial | No se reescribe el historial publicado sin acuerdo del equipo (ya ocurrió una reescritura el 2026-12-12). |
| Integración continua | **Propuesta** (no existe). Ver el plan de mejora, etapa 2. |

---

## 9. Gestión de incidencias

- Un incidente es un fallo que afectó o pudo afectar el uso, los datos o el despliegue.
- Se documenta en `docs/changes/Incidente-AAAA-MM-DD.md` (o con tema en el nombre) con: síntoma, causa, solución, verificación y acciones preventivas. Existen dos ejemplos en el repositorio (`Incidente-2026-11-21.md` e `Incidente-Deno-envivo-2026-12-15.md`).
- Cuando un incidente revela una decisión de arquitectura, se registra un ADR.
- Sistema de seguimiento de incidencias (por ejemplo GitHub Issues): **por definir**.

---

## 10. Documentación y control de cambios

- Todo documento técnico de `docs/architecture`, `docs/development`, `docs/security` y `docs/operations` lleva sección de control documental (nombre, código, versión, estado, fecha, responsable, última actualización, documentos relacionados).
- Un cambio de código que invalide un dato de la documentación (rutas, cifras de pruebas, tamaños) actualiza la documentación en el mismo cambio, o lo señala.
- Los informes de fase y de cambios puntuales se nombran con fecha, como ya se hace.
- Los informes históricos no se reescriben; se corrigen con una nota fechada.

---

## 11. Responsabilidades

Los nombres de personas y los roles formales **están por definir**. Este documento distingue **funciones**.

| Función | Responsabilidad |
|---|---|
| Responsable del producto | Prioriza, aprueba el alcance de cada fase y acepta o rechaza entregas |
| Responsable técnico | Mantiene la arquitectura y los estándares, aprueba ADR |
| Implementación | Realiza los cambios dentro del alcance autorizado |
| Auditoría independiente | Verifica alcance, equivalencia, pruebas, build y seguridad. No corrige: reporta |
| Operaciones | Despliegues, variables de entorno, respaldos y monitoreo (ver [Guía de despliegue](../operations/DEPLOYMENT_GUIDE.md)) |

### Herramientas de asistencia (IA)

En el desarrollo reciente se usan asistentes de IA para implementar y para auditar. Reglas:

- Una herramienta de IA actúa dentro del alcance que autoriza una persona. No hace commit, push ni cambios de configuración sin instrucción expresa.
- La salida de una herramienta de IA se **verifica**: no se acepta por su descripción, sino por pruebas, hashes de equivalencia, build y revisión de `git diff`.
- No se entregan a un asistente secretos, credenciales ni datos personales.
- La persona responsable mantiene la decisión final.

---

## 12. Referencias orientativas

RUP, Scrum, ISO/IEC 25010 (modelo de calidad del producto) e ISO 9001 (gestión de calidad) se usan como **orientación**. Agrilux no está certificado ni evaluado formalmente bajo ninguna de ellas.

## 13. Historial del documento

| Versión | Fecha | Cambios |
|---|---|---|
| 1.0 | 2026-12-17 | Primera versión, basada en las prácticas observadas en el repositorio y en el plan de mejora técnica |
