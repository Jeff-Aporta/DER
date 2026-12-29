---
title: Derivar los tipos del Zod y que el check cubra todo el repo
Estado: vigente
Autor: Jeff Aporta
tags: [runbook, zod, tipos, check, mcp]
aliases: [tipos-derivados-del-zod, check-all]
---

# Derivar los tipos del Zod y que el check cubra todo el repo

Que el **tipo** de un contrato salga del **Zod** (`export type X = z.infer<typeof ZX>`), para que tipo y Zod no puedan
divergir; que cada plugin exponga su MCP desde su `schemas.ts`; y que `deno task check:all` cubra todos los puntos de
entrada (con los subproyectos de `agents/labs/` por su cuenta) dentro del gate.

Referencia: `agents/skills/estilo.md` (las reglas de forma) y `agents/skills/mcp.md` (el MCP por plugin).

## Rutas

`<BAUL>` es la carpeta de trabajo del PC (la carpeta `VPS` del disco `D:`).

| PC | VPS |
| --- | --- |
| `<BAUL>/transversales/der` | `/root/work/transversales/der` |

Los pasos se corren desde esa carpeta.

## Pasos

1. Ejecuta: en el `schemas.ts` del módulo pon primero el Zod y deriva el tipo en una línea: `export type McpPluginDef = z.infer<typeof ZMcpPluginDef>;`
   - Verifica: `deno task check` sale con código 0.
   - Si falla: si se queja al invocar una función, el `z.custom` perdió la firma: mira «Un Zod con funciones».
2. Ejecuta: declara `export const MCP_<PLUGIN>: McpPluginDef = { … }` en el `schemas.ts` del plugin e impórtalo en su `server.ts`
   - Verifica: `grep -rnE "import.*MCP_" src/03-plugins --include=server.ts` solo muestra imports del `schemas.ts` del mismo plugin.
   - Si falla: corrige el import; no lo reexportes en otro `schemas.ts`.
3. Ejecuta: `deno task check:all`
   - Verifica: sale con código 0: cubre la entrada, `src`, `tests`, `agents/scripts` y los dos subproyectos de `agents/labs/megaretail`.
   - Si falla: corrige el tipo que señale. No lo cambies por `deno check --all`: da errores de paquetes externos.
4. Ejecuta: `deno task auditar`
   - Verifica: sale con código 0; `undefined-opcional` y `exports-muertos` están a 0.
   - Si falla: quita el `export` que solo usa su archivo, o decláralo con su motivo en `agents/scripts/auditoria/api-publica.json`.
5. Ejecuta: `deno task test:all` (en el VPS, `turno-pesado deno task test:all`)
   - Verifica: termina con `0 failed` y sin pruebas saltadas.
   - Si falla: corrige el código que señale; si la prueba comprueba algo que ya no existe, PARA y repórtalo.
6. Ejecuta: documenta el cambio en la skill del tema (`agents/skills/estilo.md` o `agents/skills/mcp.md`) y en su spec
   - Verifica: `git diff --stat` muestra los documentos.
   - Si falla: PARA y reporta cuál falta.

## Un Zod con funciones

El `z.custom` va parametrizado con su firma:

```ts
z.custom<(args: Record<string, unknown>, ctx: McpCtxPlugin) => unknown>((v) => typeof v === "function", "debe ser una función")
```

Sin parametrizar, `z.infer` devuelve `(...args: never[]) => unknown` y la función deja de admitir sus argumentos.

## Notas

- `deno check <carpeta>` es recursivo.
- Los subproyectos de `agents/labs/` se comprueban con SU configuración: el `front` necesita la lib del DOM.

## Informe

```
RUNBOOK: tipos-derivados-del-zod
NODO: <PC|VPS>
PASOS: <n ok>/6
RESULTADO: <OK|FALLO>
DETALLE: <tipos derivados> · <plugins con MCP> · <pruebas>
```
