/**
 * fns/factory.ts (plugin de atención) — la FÁBRICA del plugin de server: `createServer(attentionServer, runtime)` con
 * los verbos tipados (`registrarCanal`, `registrarEntrante`, `registrarSaliente`, `enviar`, `proponer`, `setMode`…).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/atencion.md
 */
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ServerPlugin, ServerPluginRuntime } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { attentionServer } from "../server.ts";
import type { AttentionVerbs } from "../schemas.ts";

/** `createServer(attentionServer, runtime)` con los verbos tipados (`services`: `contexto`, `entregar`, `alMensaje`). */
export function createAttention(runtime: ServerPluginRuntime): ServerPlugin & AttentionVerbs { return createServer(attentionServer, runtime) as ServerPlugin & AttentionVerbs; }

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `createAttention` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const crearAtencion = createAttention;
