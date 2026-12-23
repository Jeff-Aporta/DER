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
import type { CarritoConfig, CarritoServicios, ContextoCarrito, EstadoCarrito, FiltrosCarrito } from "../schemas.ts";
import { CABECERA_APP_CARRITO, ESTADOS_CARRITO } from "../schemas.ts";

/** El contexto del plugin: lo que la logica necesita para trabajar (las dos tablas, la config y los servicios). */
export function contextoCarrito(p: ServerPlugin): ContextoCarrito {
  const cfg = (p.cfg ?? {}) as CarritoConfig;
  const servicios = (p.services ?? {}) as CarritoServicios;
  return {
    carritos: controladorDe(ctrl(p, "carritos")),
    lineas: controladorDe(ctrl(p, "lineas")),
    cfg,
    servicios,
  };
}

/** La app en la que se actua (la cabecera `x-app` o, si no, la de la sesion). */
export function appDe(i: ExtraRouteInput, ctx: ServerCtx): string {
  const cabecera = (i.request?.headers.get(CABECERA_APP_CARRITO) ?? "").trim();
  if (cabecera) return cabecera;
  const claims = (ctx.session?.claims ?? {}) as Record<string, unknown>;
  const deSesion = claims["iapp"];
  return typeof deSesion === "string" ? deSesion.trim() : "";
}

/** El actor de la peticion (el asesor): lo dice la sesion (y el consumidor lo pone en el cuerpo si hace falta). */
export function actorDe(ctx: ServerCtx): string {
  const claims = (ctx.session?.claims ?? {}) as Record<string, unknown>;
  for (const clave of ["sub", "iuusuario", "usuario"]) {
    const v = claims[clave];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
}

/** Los filtros de la URL (cliente, conversacion y estado), sin las claves vacias. */
export function filtrosDe(i: ExtraRouteInput): FiltrosCarrito {
  const filtros: FiltrosCarrito = {};
  const ichat = i.query.get("ichat");
  if (ichat) filtros.ichat = ichat;
  const icliente = i.query.get("icliente");
  if (icliente) filtros.icliente = icliente;
  const estado = i.query.get("estado");
  if (estado) {
    const encontrado = ESTADOS_CARRITO.find((e) => e === estado);
    if (encontrado) filtros.estado = encontrado as EstadoCarrito;
  }
  return filtros;
}
