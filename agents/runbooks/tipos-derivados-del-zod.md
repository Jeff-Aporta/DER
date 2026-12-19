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

## 1. El tipo se deriva del Zod

1. En el `schemas.ts` del módulo, el **Zod va primero** y el tipo es una línea:
   `export type McpPluginDef = z.infer<typeof ZMcpPluginDef>;`.
2. Cuando el Zod lleva una **función**, el `z.custom` va **parametrizado con su firma**:
   `z.custom<(args: Record<string, unknown>, ctx: McpCtxPlugin) => unknown>((v) => typeof v === "function", "debe ser una función")`.
   Sin parametrizar, el `z.infer` devuelve `(...args: never[]) => unknown` y la función deja de admitir sus argumentos.
3. Verifica: `deno task check` en verde. Si falla al invocar el `handler`, es que el `z.custom` perdió la firma.

## 2. Cada plugin expone su MCP desde su `schemas.ts`

1. El plugin declara `export const MCP_<PLUGIN>: McpPluginDef = { … }` en su `schemas.ts` y su `server.ts` lo importa.
2. Verifica: un barrido que, por cada `server.ts`, comprueba que los `MCP_*` que importa están exportados por el
   `schemas.ts` de ese MISMO plugin (0 desajustes).
3. Si falla: si el import viene de otro módulo, corrige el import; no lo reexportes en el `schemas.ts`.

## 3. La tarea `check:all` (y en el gate)

1. En `deno.json`: `"check:all": "deno check index.ts src tests agents/scripts agents/labs/examples && deno task --config agents/labs/megaretail/front/deno.json check && deno task --config agents/labs/megaretail/api/deno.json check"`.
2. Y el gate: `"test:all": "deno task check:all && deno lint && deno task test"`.
3. Verifica: `deno task check:all` en verde.
4. Notas: `deno check <dir>` es recursivo; `deno check --all` NO vale para el gate (los `.d.ts` de `@electric-sql/pglite`
   dan errores del paquete externo); los subproyectos de `agents/labs/` se chequean con SU config (`front` necesita la lib DOM).

## 4. Cerrar

1. `deno task auditar` (los detectores BLOQUEANTES `undefined-opcional` y `exports-muertos` a 0).
2. `turno-pesado deno task test:all` en verde.
3. Documenta el cambio en la skill del tema, la spec y este runbook.
