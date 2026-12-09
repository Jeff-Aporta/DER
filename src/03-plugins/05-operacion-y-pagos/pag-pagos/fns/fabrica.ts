/**
 * fns/fabrica.ts (plugin de pagos) — la FÁBRICA del plugin de server: `createServer(pagosServer, runtime)` con los verbos
 * tipados (`crearIntento`, `consultaIntento`, `verificarPago`, `listarPagos`, `simular`…; `services.alCambiarEstado`).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md
 */
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ServerPlugin, ServerPluginRuntime } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { pagosServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/server.ts";
import type { VerbosPagos } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/pag-pagos/schemas.ts";

/** `createServer(pagosServer, runtime)` con los verbos tipados (services: alCambiarEstado). */
export function crearPagos(runtime: ServerPluginRuntime): ServerPlugin & VerbosPagos { return createServer(pagosServer, runtime) as ServerPlugin & VerbosPagos; }
