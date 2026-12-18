/**
 * Entrada del núcleo de PUBLIC-CONTROLLERS (`src/02-controllers/public-controllers/core.js`): el lado cliente de DER
 * (un solo `registry`), `z` de zod y los JSON de cliente de los plugins de DER por su nombre (`plugins.identity`).
 *
 * Lo construye `deno task public-controllers:core` y el servidor lo sirve en `GET public-controllers/core.<hash>.js`.
 * Los módulos que sirve el endpoint lo importan por esa URL: como es una sola, el `registry` del navegador es uno solo.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/controllers.md
 */
import type { PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import * as rootdshagentesjobworktreesidiomadersrc03pluginsclient from "@Jeff-Aporta/DER/src/03-plugins/client.ts";

export * from "@Jeff-Aporta/DER/src/02-controllers/client/index.ts";
export { z } from "zod";

/** ¿Es un `PluginDef`? (un objeto con `name` y sólo llaves de plugin: `mcp`, `singular`, `plural` y `alias` también son). */
function esPluginDef(v: unknown): v is PluginDef {
  if (typeof v !== "object" || v === null) return false;
  const keys = Object.keys(v);
  return "name" in v && typeof v.name === "string" &&
    keys.every((k) => k === "name" || k === "singular" || k === "plural" || k === "alias" || k === "entities" || k === "irregularPaths" || k === "rootPaths" || k === "mcp" || k === "description" || k === "groups");
}

/** Los JSON de cliente de los plugins de DER, por su nombre: lo que un módulo usa para conservar sus hooks, sus `zod` y sus ops. */
export const plugins: Record<string, PluginDef> = Object.fromEntries(
  Object.values(rootdshagentesjobworktreesidiomadersrc03pluginsclient).filter(esPluginDef).map((p) => [p.name, p]),
);
