/**
 * fns/factory.ts (plugin de pagos) — la FÁBRICA del plugin de server: `createServer(paymentsServer, runtime)` con los verbos
 * tipados (`createIntent`, `queryIntent`, `verificarPago`, `listPayments`, `simular`…; `services.alCambiarEstado`).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md
 */
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ServerPlugin, ServerPluginRuntime } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { paymentsServer } from "../server.ts";
import type { VerbsPayments } from "../schemas.ts";

/** `createServer(paymentsServer, runtime)` con los verbos tipados (services: alCambiarEstado). */
export function createPayments(runtime: ServerPluginRuntime): ServerPlugin & VerbsPayments { return createServer(paymentsServer, runtime) as ServerPlugin & VerbsPayments; }

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `createPayments` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const crearPagos = createPayments;
