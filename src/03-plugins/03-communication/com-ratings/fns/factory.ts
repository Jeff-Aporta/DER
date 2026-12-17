/**
 * fns/factory.ts (plugin de calificaciones) — la FÁBRICA del plugin de server: `createServer(ratingsServer,
 * runtime)` con los verbos tipados (`calificar`, `resumen`, `calificadores`).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/calificaciones.md
 */
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ServerPlugin, ServerPluginRuntime } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ratingsServer } from "../server.ts";
import type { RatingsVerbs } from "../schemas.ts";

/** `createServer(ratingsServer, runtime)` con los verbos tipados: calificar, resumen (varias), calificadores. */
export function createRatings(runtime: ServerPluginRuntime): ServerPlugin & RatingsVerbs { return createServer(ratingsServer, runtime) as ServerPlugin & RatingsVerbs; }

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `createRatings` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const crearCalificaciones = createRatings;
