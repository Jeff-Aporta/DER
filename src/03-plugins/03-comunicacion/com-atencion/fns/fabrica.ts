/**
 * fns/fabrica.ts (plugin de atención) — la FÁBRICA del plugin de server: `createServer(atencionServer, runtime)` con
 * los verbos tipados (`registrarCanal`, `registrarEntrante`, `registrarSaliente`, `enviar`, `proponer`, `setMode`…).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/atencion.md
 */
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ServerPlugin, ServerPluginRuntime } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { atencionServer } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/server.ts";
import type { VerbosAtencion } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-atencion/schemas.ts";

/** `createServer(atencionServer, runtime)` con los verbos tipados (`services`: `contexto`, `entregar`, `alMensaje`). */
export function crearAtencion(runtime: ServerPluginRuntime): ServerPlugin & VerbosAtencion { return createServer(atencionServer, runtime) as ServerPlugin & VerbosAtencion; }
