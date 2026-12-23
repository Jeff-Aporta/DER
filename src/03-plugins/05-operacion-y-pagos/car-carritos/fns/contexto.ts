/**
 * fns/contexto.ts (plugin `carritos`) — el PUENTE con el server: los controllers de las dos tablas con filas planas, la
 * configuracion, los servicios del consumidor, la app en la que se actua (la cabecera `x-app` o la sesion) y el actor
 * (el asesor que confirmo o cobro). La logica vive en `fns/logica.ts`; el `server.ts` solo cablea.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import type { ExtraRouteInput, ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { controladorDe, ctrl } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { CartConfig, CartFilters, CartServices, CartState, CartContext } from "../schemas.ts";
import { APP_HEADER_NAME, CART_STATES } from "../schemas.ts";

/** El contexto del plugin: lo que la logica necesita para trabajar (las dos tablas, la config y los servicios). */
export function cartContext(p: ServerPlugin): CartContext {
  const cfg = (p.cfg ?? {}) as CartConfig;
  const servicios = (p.services ?? {}) as CartServices;
  return {
    carritos: controladorDe(ctrl(p, "carritos")),
    lineas: controladorDe(ctrl(p, "lineas")),
    cfg,
    servicios,
  };
}

/** La app en la que se actua (la cabecera `x-app` o, si no, la de la sesion). */
export function appOf(i: ExtraRouteInput, ctx: ServerCtx): string {
  const header = (i.request?.headers.get(APP_HEADER_NAME) ?? "").trim();
  if (header) return header;
  const claims = (ctx.session?.claims ?? {}) as Record<string, unknown>;
  const fromSession = claims["iapp"];
  return typeof fromSession === "string" ? fromSession.trim() : "";
}

/** El actor de la peticion (el asesor): lo dice la sesion (y el consumidor lo pone en el cuerpo si hace falta). */
export function actorOf(ctx: ServerCtx): string {
  const claims = (ctx.session?.claims ?? {}) as Record<string, unknown>;
  for (const key of ["sub", "iuusuario", "usuario"]) {
    const v = claims[key];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
}

/** Los filtros de la URL (cliente, conversacion y estado), sin las claves vacias. */
export function filtersOf(i: ExtraRouteInput): CartFilters {
  const filters: CartFilters = {};
  const ichat = i.query.get("ichat");
  if (ichat) filters.ichat = ichat;
  const icliente = i.query.get("icliente");
  if (icliente) filters.icliente = icliente;
  const state = i.query.get("estado");
  if (state) {
    const found = CART_STATES.find((s) => s === state);
    if (found) filters.estado = found as CartState;
  }
  return filters;
}
