/**
 * fns/fabrica.ts (plugin de reacciones) — la FÁBRICA del plugin de server: `createServer(reaccionesServer, runtime)` con los
 * verbos tipados (`reaccionar`, `cambiar`, `quitar`, `resumen`, `votantes`, `catalogo`).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/reacciones.md
 */
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ServerPlugin, ServerPluginRuntime } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { reaccionesServer } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/server.ts";
import type { VerbosReacciones } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/schemas.ts";

/** `createServer(reaccionesServer, runtime)` con los verbos tipados: reaccionar, cambiar, quitar, resumen, votantes y catálogo. */
export function crearReacciones(runtime: ServerPluginRuntime): ServerPlugin & VerbosReacciones { return createServer(reaccionesServer, runtime) as ServerPlugin & VerbosReacciones; }
