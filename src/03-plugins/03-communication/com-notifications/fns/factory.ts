/**
 * fns/factory.ts (plugin de notificaciones) — la FÁBRICA del plugin de server: `createServer(notificationsServer,
 * runtime)` con los verbos tipados (`notificar`, `bandeja`, `leer`, `suscribir`… y los de la campana: `avisos`,
 * `crearAviso`, `resumenAvisos`…).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/notificaciones.md
 */
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ServerPlugin, ServerPluginRuntime } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { notificationsServer } from "../server.ts";
import type { VerbosAvisos, NotificationsVerbs } from "../schemas.ts";

/** `createServer(notificationsServer, runtime)` con los verbos tipados (`services.alNotificar` y `enviarPush` opcionales). */
export function createNotifications(runtime: ServerPluginRuntime): ServerPlugin & NotificationsVerbs & VerbosAvisos { return createServer(notificationsServer, runtime) as ServerPlugin & NotificationsVerbs & VerbosAvisos; }

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `createNotifications` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const crearNotificaciones = createNotifications;
