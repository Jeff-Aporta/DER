/**
 * lu/server.ts (plugin de reacciones) — el PUENTE entre el server y la lógica: el controller de la tabla de
 * reacciones (filas planas), el contexto (la configuración y la app activa), el usuario de la sesión y el aviso hacia
 * las notificaciones. Sin reglas de negocio: aquí sólo se cablea.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/reacciones.md
 */
import type { ExtraRouteInput, ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ctrl, row } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { HEADER_APP } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-apps/index.ts";
import { reactionOf } from "./reactions.ts";
import type { ReactionsController, ReactionsContext, ReactionEvent, ReactionsConfig, ReactionResult, ReactionsServices } from "../schemas.ts";
import { ZReactionsConfig } from "../schemas.ts";

/** El controller de reacciones como lo ve la lógica: filas planas y sin relaciones. */
export function reactionsController(p: ServerPlugin): ReactionsController {
  const c = ctrl(p, "reacciones");
  return {
    get: async (key, _ctx) => {
      const r = await c.get(c.pojo(key), { include: {} });
      return r ? reactionOf(row(r)) : null;
    },
    post: async (data) => reactionOf(row(await c.post(c.pojo(data)))),
    delete: async (key) => {
      const r = await c.delete(c.pojo(key));
      return r ? reactionOf(row(r)) : null;
    },
    query: async (query, _ctx) => {
      const limit = c.entity.maxPageSize;
      const { where, ...rest } = query;
      const q = { ...rest, ...(where === undefined ? {} : { where }), pageSize: Math.min(query.pageSize ?? limit, limit) };
      const rs = await c.query(q, { include: {} });
      return rs.map((r) => reactionOf(row(r)));
    },
  };
}

/** La configuración del plugin (la validó `createServer`): el catálogo por app y la política de reacciones. */
function cfgOfReactions(p: ServerPlugin): ReactionsConfig { return ZReactionsConfig.parse(p.cfg ?? {}); }

/** La app activa: la que resuelve el consumidor (`services.contexto`), la cabecera de la app o la sesión. */
async function iappOfReactions(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<string | null> {
  const services = (p.services ?? {}) as ReactionsServices;
  if (services.contexto) {
    const r = await services.contexto(i.request, ctx.session ?? null);
    const ofService = r?.iapp ? String(r.iapp).trim() : "";
    if (ofService) return ofService;
  }
  const ofHeader = (i.request.headers.get(HEADER_APP) ?? "").trim();
  if (ofHeader) return ofHeader;
  const ofSession = ctx.session?.claims?.["iapp"];
  const claim = ofSession ? String(ofSession).trim() : "";
  return claim || null;
}

/** El contexto de la lógica: la configuración y la app activa. */
export async function reactionsContext(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ReactionsContext> {
  return { cfg: cfgOfReactions(p), iapp: await iappOfReactions(p, i, ctx) };
}

/** El contexto de la lógica sin petición (los verbos del servidor): la configuración y la app que le digan. */
export function reactionsVerbContext(p: ServerPlugin, iapp: string | null): ReactionsContext {
  return { cfg: cfgOfReactions(p), iapp: iapp };
}

/** Quien reacciona es la sesión (el front no inventa el `iusuario`). */
export function reactionsUserOf(ctx: ServerCtx): string { return ctx.session?.id ? String(ctx.session.id) : ""; }

/** Avisa hacia las notificaciones (el consumidor cablea `services.alReaccionar` con su campana). */
export async function notifyReaction(p: ServerPlugin, context: ReactionsContext, usuario: string, result: ReactionResult, tdespacio: string, iref: string): Promise<void> {
  const hook = ((p.services ?? {}) as ReactionsServices).alReaccionar;
  if (!hook) return;
  const event: ReactionEvent = { tipo: result.accion, tdespacio, iref, iusuario: usuario, reaccion: result.reaccion ?? "", emoji: result.emoji ?? "", anterior: result.anterior, iapp: context.iapp };
  try {
    await hook(event);
  } catch {
    // la reacción ya está guardada: que falle el aviso no puede deshacerla (y no se responde con error).
  }
}

/** `createServer(reactionsServer, runtime)` con los verbos tipados: reaccionar, cambiar, quitar, resumen, votantes y catálogo. */
export { createReactions } from "./factory.ts";

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `reactionsController` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const controllerOfReactions = reactionsController
/** @deprecated Renombrado a `controllerOfReactions` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const controladorDeReacciones = controllerOfReactions;
;
/** @deprecated Renombrado a `reactionsContext` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const contextOfReactions = reactionsContext
/** @deprecated Renombrado a `contextOfReactions` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const contextoDeReacciones = contextOfReactions;
;
/** @deprecated Renombrado a `reactionsVerbContext` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const contextOfVerbReactions = reactionsVerbContext
/** @deprecated Renombrado a `contextOfVerbReactions` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const contextoDeVerboReacciones = contextOfVerbReactions;
;
/** @deprecated Renombrado a `reactionsUserOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const usuarioOfReactions = reactionsUserOf
/** @deprecated Renombrado a `usuarioOfReactions` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const usuarioDeReacciones = usuarioOfReactions;
;
/** @deprecated Renombrado a `notifyReaction` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const notifyReaccion = notifyReaction
/** @deprecated Renombrado a `notifyReaccion` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const avisarReaccion = notifyReaccion;
;
