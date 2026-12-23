/**
 * fns/fabrica.ts (plugin de carrito) — la FÁBRICA del plugin de server: `createServer(carritosServer, runtime)` con los
 * verbos tipados (`consultaCarrito`, `agregarLinea`, `confirmarCarrito`, `cobrarCarrito`…; los servicios del
 * consumidor: `producto`, `busqueda`, `promociones`, `sala` y `alCambio`).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ServerPlugin, ServerPluginRuntime } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { carritosServer } from "../server.ts";
import type { VerbosCarrito } from "../schemas.ts";

/** `createServer(carritosServer, runtime)` con los verbos tipados (services: producto, busqueda, promociones, sala, alCambio). */
export function crearCarritos(runtime: ServerPluginRuntime): ServerPlugin & VerbosCarrito {
  return createServer(carritosServer, runtime) as ServerPlugin & VerbosCarrito;
}
