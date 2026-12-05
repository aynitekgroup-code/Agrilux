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

## Flujo de aprobación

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

La pantalla `Otros → Partes de campo` permite presentar, consultar y revisar
partes y exportar **solo aprobados** con sus segundos exactos, identificador
de parte y aprobador. No ejecuta pagos. Si la tabla no existe muestra
«Los partes aún no están habilitados» y no ofrece formularios activos. El
control de permisos en producción es la RPC/RLS, no el botón de la web.

**No se ha aplicado ni probado aún en la base de producción:** el CLI
Supabase rechaza el token actual. Antes de usar partes para pagos, el
administrador debe aplicar y probar la migración con cuentas separadas; ver
`docs/pomalca-despliegue-pendiente.md`. El balance y las geocercas siguen
siendo **diagnósticos**. No existe enmienda de aprobados ni carga segura
de adjuntos; para corregir un aprobado se requiere un flujo adicional.
