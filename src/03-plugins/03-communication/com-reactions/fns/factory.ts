/**
 * fns/factory.ts (plugin de reacciones) — la FÁBRICA del plugin de server: `createServer(reactionsServer, runtime)` con los
 * verbos tipados (`reaccionar`, `cambiar`, `quitar`, `resumen`, `votantes`, `catalogo`).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/reacciones.md
 */
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ServerPlugin, ServerPluginRuntime } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { reactionsServer } from "../server.ts";
import type { ReactionsVerbs } from "../schemas.ts";

/** `createServer(reactionsServer, runtime)` con los verbos tipados: reaccionar, cambiar, quitar, resumen, votantes y catálogo. */
export function createReactions(runtime: ServerPluginRuntime): ServerPlugin & ReactionsVerbs { return createServer(reactionsServer, runtime) as ServerPlugin & ReactionsVerbs; }

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `createReactions` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const crearReacciones = createReactions;
