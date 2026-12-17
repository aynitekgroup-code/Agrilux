# Plantilla de ADR

## Control documental de la plantilla

| Campo | Valor |
|---|---|
| Nombre del documento | Plantilla de registro de decisión de arquitectura (ADR) |
| Código | AGX-ARQ-ADR-TPL |
| Versión | 1.0 |
| Estado | Borrador inicial |
| Fecha de elaboración | 2026-12-17 |
| Responsable | Por definir |
| Última actualización | 2026-12-17 |
| Documento relacionado | [Sistema de ADR](README.md) · [Arquitectura del sistema](../SYSTEM_ARCHITECTURE.md) |

Cada ADR creado con esta plantilla lleva su propia tabla de metadatos (más abajo) y una versión del documento. Una actualización de la plantilla incrementa su versión.

---

# ADR-NNNN: Título de la decisión

> Plantilla. Copie este archivo como `ADR-NNNN-titulo-en-kebab-case.md` y complete cada sección. Elimine estas indicaciones. Si falta un dato, escriba "Pendiente de verificación". No invente contexto ni alternativas.
> Reglas completas: [README de ADR](README.md).

| Campo | Valor |
|---|---|
| Número | ADR-NNNN |
| Título | _Decisión expresada como acción: "Usar X para Y"_ |
| Fecha | AAAA-MM-DD |
| Estado | Propuesto / Aceptado / Rechazado / Sustituido por ADR-NNNN / Retirado |
| Responsable de la decisión | _Persona o rol. Por definir si no consta_ |
| Participantes | _Quiénes intervinieron_ |

## Contexto

_Situación y hechos verificables que dan origen a la decisión. Cite archivos, commits o documentos del repositorio._

## Problema

_Pregunta concreta que hay que resolver, en una o dos frases._

## Alternativas evaluadas

| Alternativa | Ventajas | Desventajas | Motivo de descarte o elección |
|---|---|---|---|
| A. | | | |
| B. | | | |
| C. (si aplica) | | | |

_Incluya siempre "no hacer nada" como alternativa cuando sea realista._

## Decisión adoptada

_Qué se decidió, en una frase clara. Alcance: qué cubre y qué no._

## Justificación

_Por qué esta alternativa y no las otras. Criterios usados (por ejemplo: seguridad, mantenibilidad, costo, reversibilidad, compatibilidad con el refactor en curso)._

## Consecuencias

### Positivas

-

### Negativas o costos

-

## Riesgos

| Riesgo | Nivel (bajo/medio/alto) | Mitigación |
|---|---|---|
| | | |

## Implementación y verificación

_Cómo se sabrá que la decisión se cumple (pruebas, revisiones, comandos). Si no aplica, escriba "No aplica"._

## Referencias relacionadas

- _Documentos de `docs/`_
- _Commits, archivos o ADR relacionados_
- _Normas o guías externas consultadas (indicar que son referencias, no conformidad)_

## Historial del ADR

| Fecha | Cambio | Autor |
|---|---|---|
| AAAA-MM-DD | Creación en estado Propuesto | |
