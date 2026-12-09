/**
 * fns/fabrica.ts (plugin de notificaciones) — la FÁBRICA del plugin de server: `createServer(notificacionesServer,
 * runtime)` con los verbos tipados (`notificar`, `bandeja`, `leer`, `suscribir`… y los de la campana: `avisos`,
 * `crearAviso`, `resumenAvisos`…).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/notificaciones.md
 */
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ServerPlugin, ServerPluginRuntime } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { notificacionesServer } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/server.ts";
import type { VerbosAvisos, VerbosNotificaciones } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-notificaciones/schemas.ts";

/** `createServer(notificacionesServer, runtime)` con los verbos tipados (`services.alNotificar` y `enviarPush` opcionales). */
export function crearNotificaciones(runtime: ServerPluginRuntime): ServerPlugin & VerbosNotificaciones & VerbosAvisos { return createServer(notificacionesServer, runtime) as ServerPlugin & VerbosNotificaciones & VerbosAvisos; }
