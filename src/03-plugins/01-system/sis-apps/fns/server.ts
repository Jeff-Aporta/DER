/**
 * server.ts (plugin de apps) — la fábrica del plugin armado: `createServer(appsServer, runtime)` con los verbos
 * tipados. Sin lógica de negocio: aquí sólo se cablea.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md · https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/apps.md
 */
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ServerPlugin, ServerPluginRuntime } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { appsServer } from "../server.ts";
import type { VerbsApps } from "../schemas.ts";

/** createServer(appsServer, runtime) con los verbos tipados. */
export function createApps(runtime: ServerPluginRuntime): ServerPlugin & VerbsApps { return createServer(appsServer, runtime) as ServerPlugin & VerbsApps; }
/** @deprecated Renombrado a `createApps` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const crearApps = createApps;

