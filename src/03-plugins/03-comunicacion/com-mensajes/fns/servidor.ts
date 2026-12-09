/**
 * fns/servidor.ts (plugin de mensajes) — la fábrica del plugin armado: `createServer(mensajesServer, runtime)` con
 * los verbos tipados. Sin lógica de negocio: aquí sólo se cablea.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mensajes.md
 */
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ServerPlugin, ServerPluginRuntime } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { VerbosMensajes } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-mensajes/schemas.ts";
import { mensajesServer } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-mensajes/server.ts";

/** `createServer(mensajesServer, runtime)` con los verbos tipados: publicar, raices, respuestas (por niveles), mensaje, retirar. */
export function crearMensajes(runtime: ServerPluginRuntime): ServerPlugin & VerbosMensajes { return createServer(mensajesServer, runtime) as ServerPlugin & VerbosMensajes; }
