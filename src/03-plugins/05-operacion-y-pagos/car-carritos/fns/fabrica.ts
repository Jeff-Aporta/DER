/**
 * fns/fabrica.ts (plugin de carrito) — la FÁBRICA del plugin de server: `createServer(cartServer, runtime)` con los
 * verbos tipados (`getCart`, `addLine`, `confirmCart`, `chargeCart`…; los servicios del
 * consumidor: `producto`, `busqueda`, `promociones`, `sala` y `alCambio`).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ServerPlugin, ServerPluginRuntime } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { cartServer } from "../server.ts";
import type { CartVerbs } from "../schemas.ts";

/** `createServer(cartServer, runtime)` con los verbos tipados (services: producto, busqueda, promociones, sala, alCambio). */
export function createCartServer(runtime: ServerPluginRuntime): ServerPlugin & CartVerbs {
  return createServer(cartServer, runtime) as ServerPlugin & CartVerbs;
}
