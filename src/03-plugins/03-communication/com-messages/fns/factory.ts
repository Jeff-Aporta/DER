/**
 * fns/factory.ts (plugin de mensajes) — la FÁBRICA del plugin de server: `createServer(messagesServer, runtime)` con los
 * verbos tipados (`publicar`, `raices`, `respuestas`, `mensaje`, `retirar`).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mensajes.md
 */
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ServerPlugin, ServerPluginRuntime } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { messagesServer } from "../server.ts";
import type { VerbosMensajes } from "../schemas.ts";

/** `createServer(messagesServer, runtime)` con los verbos tipados: publicar, raices, respuestas (por niveles), mensaje, retirar. */
export function crearMensajes(runtime: ServerPluginRuntime): ServerPlugin & VerbosMensajes { return createServer(messagesServer, runtime) as ServerPlugin & VerbosMensajes; }
