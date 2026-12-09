/**
 * fns/servidor.ts (plugin de calificaciones) — la fábrica del plugin armado: `createServer(calificacionesServer,
 * runtime)` con los verbos tipados. Sin lógica de negocio: aquí sólo se cablea.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/calificaciones.md
 */
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ServerPlugin, ServerPluginRuntime } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { VerbosCalificaciones } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-calificaciones/schemas.ts";
import { calificacionesServer } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-calificaciones/server.ts";

/** `createServer(calificacionesServer, runtime)` con los verbos tipados: calificar, resumen (varias), calificadores. */
export function crearCalificaciones(runtime: ServerPluginRuntime): ServerPlugin & VerbosCalificaciones {
  return createServer(calificacionesServer, runtime) as ServerPlugin & VerbosCalificaciones;
}
