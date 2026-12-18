/**
 * fns/server.ts (plugin `pagos`) — el CABLEADO que la lógica necesita: el CONTEXTO del plugin (las dos tablas con
 * filas planas, la configuración, los adaptadores del proveedor y el aviso del consumidor) y la fábrica con los verbos
 * tipados.
 *
 * Vive en `fns/` (y no en `server.ts`) porque es LÓGICA de construcción: la lógica del plugin no sabe de SQL ni de
 * controllers; habla con el `ContextoPagos` que aquí se arma.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md
 */
import type { ExtraRouteInput, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { controllerOf } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { ctrl } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { adaptersOf } from "./providers.ts";
import type { ContextPayments, PaymentsConfig, PaymentsServices } from "../schemas.ts";

/** El contexto del plugin: lo que la lógica necesita para trabajar (las tablas, la config y el aviso). */
export function contextPayments(p: ServerPlugin): ContextPayments {
  const cfg = (p.cfg ?? {}) as PaymentsConfig;
  const services = (p.services ?? {}) as PaymentsServices;
  return {
    intentos: controllerOf(ctrl(p, "intentos")),
    eventos: controllerOf(ctrl(p, "eventos")),
    cfg,
    adaptadores: adaptersOf(cfg),
    avisar: services.alCambiarEstado ?? null,
  };
}
/** @deprecated Renombrado a `contextPayments` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const contextoPagos = contextPayments;


/** La petición tal y como la ve el webhook del proveedor (el cuerpo tal cual y la URL de la ruta). */
export function requestPara(i: ExtraRouteInput): Request {
  const body = typeof i.body === "string" ? i.body : JSON.stringify(i.body ?? {});
  return new Request(i.request.url, { method: "POST", headers: i.request.headers, body: body });
}
