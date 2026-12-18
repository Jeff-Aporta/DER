/**
 * fns/on-error.ts (plugin `errores`) — el `onError` del router para los consumidores que lo usan en vez del middleware
 * global del plugin: registra en `errores` los fallos del server (≥ 500).
 *
 * Los 4xx son del usuario (no se reportan). Nunca lanza.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { RouteInfo, ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { HTTP_SERVER } from "../schemas.ts";
import { causeOf, stackOf } from "./middleware.ts";

/** `RouterOptions.onError` que registra solo los fallos del server (≥ 500): `createRouter(ctrls, { onError: onErrorRegistrando(errores) })`. */
export function onErrorRegistering(p: ServerPlugin, apporigin = "server"): (error: unknown, req: Request, info?: RouteInfo, ctx?: Partial<ServerCtx>) => void {
  return (error, req, info, ctx) => {
    const status = error instanceof HttpError ? error.status : HTTP_SERVER;
    if (status < HTTP_SERVER) return;
    const ctrl = info?.entity ? p.router?.controllers.find((c) => c.entity.name === info.entity) : undefined;
    void p["registrarFallo"]({
      metodo: req.method,
      ruta: new URL(req.url).pathname,
      status,
      mensaje: error instanceof Error ? error.message : String(error),
      causa: causeOf(error),
      apporigin,
      stack: stackOf(error),
      controller: info?.entity ?? null,
      schema: ctrl?.entity.table ?? null,
      entrada: ctx?.body ?? null,
      usuario: ctx?.session?.id != null ? String(ctx.session.id) : null,
    });
  };
}
/** @deprecated Renombrado a `onErrorRegistering` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const onErrorRegistrando = onErrorRegistering;

