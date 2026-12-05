# Pomalca: conciliación para pago de maquinaria

**Decisión confirmada:** las horas pagables proceden de un **parte de campo
validado** por un responsable. Los GPS y cierres Zonar/Hunter son evidencia
de contraste; no aprueban automáticamente un pago.

## Tres cantidades distintas

1. **Horas del proveedor:** resumen diario oficial de Zonar o Hunter,
   conservando fuente, unidad, fecha Perú y momento de sincronización. No
   equiparar «motor» con «trabajo» ni prorratear cierres diarios a un campo.
2. **Horas observables por área:** intervalos entre puntos reales y geocercas
   de Agrilux, con huecos/solapes y cobertura explícitos. Nunca convertir un
   hueco en una visita o detención por inferencia.
3. **Horas pagables:** las horas declaradas y aprobadas en el parte de campo
   para esa máquina, fecha, turno y área, con aprobador e historial de cambios.
   Las diferencias frente al proveedor se investigan, no se corrigen
   silenciosamente ni se saldan con reglas inventadas.

## Flujo por implementar antes de liquidar en Agrilux

- Registro de parte por personal autorizado: máquina, fuente e ID original,
  fecha y turno en Perú, área, actividad, horas declaradas, responsable y
  evidencia (folio/documento). Validar que no se dupliquen turnos solapados.
- Revisión por aprobador de Pomalca (rol distinto de quien declaró): mostrar
  juntos parte, resumen del proveedor y cobertura GPS. Exigir motivo explícito
  para discrepancias y no bloquear un parte legítimo por pérdida de señal.
- Aprobación/rechazo con sello de tiempo, identidad y trazabilidad. Un parte
  rechazado puede volver a presentarse como registro nuevo; la corrección de
  un parte **ya aprobado** requiere un flujo de enmiendas separado (aún no
  implementado), sin sobrescribir el aprobado.
- Exportación de liquidación únicamente de partes aprobados, con identificación
  de versión y periodo. Si no hay parte aprobado, mostrar **Pendiente de
  validación**, nunca «0 horas» ni el saldo de 24 h.

La migración preparada en `supabase/migrations/202612050002_partes_maquinaria.sql`
incluye tablas, lectura RLS por membresía, presentación por miembro activo,
aprobación/rechazo exclusivamente por administrador **distinto del
presentador**, bloqueo de turnos solapados no rechazados y auditoría de cada decisión.
No concede escritura directa a usuarios. El criterio de roles fue confirmado
con el solicitante.

**No se ha aplicado ni probado aún en la base de producción:** el CLI
Supabase rechaza el token actual. No habilitar formularios ni exportación de
pagos hasta ejecutar una prueba transaccional de inserción, aprobación,
rechazo, solapamiento y RLS con dos usuarios de Pomalca. Las pantallas
actuales de balance y geocercas siguen siendo **diagnósticos** y no
liquidaciones.
