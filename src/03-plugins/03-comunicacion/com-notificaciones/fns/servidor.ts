/**
 * fns/servidor.ts (plugin de notificaciones) — la fábrica del plugin armado: `createServer(notificacionesServer,
 * runtime)` con los verbos tipados. Sin lógica de negocio: aquí sólo se cablea.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/notificaciones.md
 */
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ServerPlugin, ServerPluginRuntime } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { VerbosAvisos, VerbosNotificaciones } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/schemas.ts";
import { notificacionesServer } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/server.ts";

/** `createServer(notificacionesServer, runtime)` con los verbos tipados (`services.alNotificar` y `enviarPush` opcionales). */
export function crearNotificaciones(runtime: ServerPluginRuntime): ServerPlugin & VerbosNotificaciones & VerbosAvisos { return createServer(notificacionesServer, runtime) as ServerPlugin & VerbosNotificaciones & VerbosAvisos; }
