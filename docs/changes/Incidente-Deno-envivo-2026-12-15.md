# Incidente: errores Deno en la función `envivo`

**Fecha de solución:** 15/12/2026

## Síntomas

VS Code mostraba errores en `supabase/functions/envivo/index.ts`:

- No encontraba `Deno`.
- No resolvía el paquete `@supabase/supabase-js`.
- Marcaba incompatibilidad de tipos en las filas de posiciones y en el resultado
  de `armarFilaZonar`.
- Señalaba comentarios `@ts-ignore` sin motivo.

## Causa

El workspace no tenía habilitado explícitamente el servidor de lenguaje Deno
para las Edge Functions. Además, faltaba una configuración Deno común que
declarara el alias npm y habilitara la creación automática de `node_modules`.
El código de `envivo` tampoco describía los tipos usados por la base de datos ni
estrechaba el tipo unión que retorna `armarFilaZonar`.

## Solución

- Se recomendó la extensión oficial `denoland.vscode-deno` y se habilitó Deno
  para `supabase/functions` en `.vscode/settings.json`, indicando también la
  ruta de configuración.
- Se creó `supabase/functions/deno.json` para mapear
  `@supabase/supabase-js` a `npm:@supabase/supabase-js@2` y establecer
  `nodeModulesDir` en `auto`.
- Se generó `supabase/functions/deno.lock` para fijar la versión resuelta de la
  dependencia.
- Se tiparon las tablas y RPC usados por `envivo`, se normalizaron las filas
  producidas por los módulos JavaScript compartidos y se comprobó la existencia
  de `row` antes de usarlo.
- Se añadieron motivos a los comentarios `@ts-ignore` de esos módulos sin
  declaraciones TypeScript.

## Verificación

Los siguientes comandos terminaron correctamente:

```sh
deno check --allow-import supabase/functions/envivo/index.ts
deno lint supabase/functions/envivo/index.ts
```

El panel *Problems* de VS Code quedó sin errores para `envivo`.
