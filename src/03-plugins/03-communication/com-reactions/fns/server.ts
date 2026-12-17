/**
 * lu/server.ts (plugin de reacciones) — el PUENTE entre el server y la lógica: el controller de la tabla de
 * reacciones (filas planas), el contexto (la configuración y la app activa), el usuario de la sesión y el aviso hacia
 * las notificaciones. Sin reglas de negocio: aquí sólo se cablea.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/reacciones.md
 */
import type { ExtraRouteInput, ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ctrl, fila } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { CABECERA_APP } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-apps/index.ts";
import { reactionOf } from "./reactions.ts";
import type { ReactionsController, ReactionsContext, ReactionEvent, ReactionsConfig, ReactionResult, ReactionsServices } from "../schemas.ts";
import { ZReactionsConfig } from "../schemas.ts";

/** El controller de reacciones como lo ve la lógica: filas planas y sin relaciones. */
export function reactionsController(p: ServerPlugin): ReactionsController {
  const c = ctrl(p, "reacciones");
  return {
    get: async (clave, _ctx) => {
      const r = await c.get(c.pojo(clave), { include: {} });
      return r ? reactionOf(fila(r)) : null;
    },
    post: async (datos) => reactionOf(fila(await c.post(c.pojo(datos)))),
    delete: async (clave) => {
      const r = await c.delete(c.pojo(clave));
      return r ? reactionOf(fila(r)) : null;
    },
    query: async (consulta, _ctx) => {
      const limite = c.entity.maxPageSize;
      const { where, ...resto } = consulta;
      const q = { ...resto, ...(where === undefined ? {} : { where }), pageSize: Math.min(consulta.pageSize ?? limite, limite) };
      const rs = await c.query(q, { include: {} });
      return rs.map((r) => reactionOf(fila(r)));
    },
  };
}

/** La configuración del plugin (la validó `createServer`): el catálogo por app y la política de reacciones. */
function cfgDeReacciones(p: ServerPlugin): ReactionsConfig { return ZReactionsConfig.parse(p.cfg ?? {}); }

/** La app activa: la que resuelve el consumidor (`services.contexto`), la cabecera de la app o la sesión. */
async function iappDeReacciones(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<string | null> {
  const servicios = (p.services ?? {}) as ReactionsServices;
  if (servicios.contexto) {
    const r = await servicios.contexto(i.request, ctx.session ?? null);
    const delServicio = r?.iapp ? String(r.iapp).trim() : "";
    if (delServicio) return delServicio;
  }
  const deCabecera = (i.request.headers.get(CABECERA_APP) ?? "").trim();
  if (deCabecera) return deCabecera;
  const deSesion = ctx.session?.claims?.["iapp"];
  const claim = deSesion ? String(deSesion).trim() : "";
  return claim || null;
}

/** El contexto de la lógica: la configuración y la app activa. */
export async function reactionsContext(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ReactionsContext> {
  return { cfg: cfgDeReacciones(p), iapp: await iappDeReacciones(p, i, ctx) };
}

/** El contexto de la lógica sin petición (los verbos del servidor): la configuración y la app que le digan. */
export function reactionsVerbContext(p: ServerPlugin, iapp: string | null): ReactionsContext {
  return { cfg: cfgDeReacciones(p), iapp: iapp };
}

/** Quien reacciona es la sesión (el front no inventa el `iusuario`). */
export function reactionsUserOf(ctx: ServerCtx): string { return ctx.session?.id ? String(ctx.session.id) : ""; }

/** Avisa hacia las notificaciones (el consumidor cablea `services.alReaccionar` con su campana). */
export async function notifyReaction(p: ServerPlugin, contexto: ReactionsContext, usuario: string, resultado: ReactionResult, tdespacio: string, iref: string): Promise<void> {
  const hook = ((p.services ?? {}) as ReactionsServices).alReaccionar;
  if (!hook) return;
  const evento: ReactionEvent = { tipo: resultado.accion, tdespacio, iref, iusuario: usuario, reaccion: resultado.reaccion ?? "", emoji: resultado.emoji ?? "", anterior: resultado.anterior, iapp: contexto.iapp };
  try {
    await hook(evento);
  } catch {
    // la reacción ya está guardada: que falle el aviso no puede deshacerla (y no se responde con error).
  }
}

/** `createServer(reactionsServer, runtime)` con los verbos tipados: reaccionar, cambiar, quitar, resumen, votantes y catálogo. */
export { createReactions } from "./factory.ts";

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `reactionsController` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const controladorDeReacciones = reactionsController;
/** @deprecated Renombrado a `reactionsContext` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const contextoDeReacciones = reactionsContext;
/** @deprecated Renombrado a `reactionsVerbContext` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const contextoDeVerboReacciones = reactionsVerbContext;
/** @deprecated Renombrado a `reactionsUserOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const usuarioDeReacciones = reactionsUserOf;
/** @deprecated Renombrado a `notifyReaction` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const avisarReaccion = notifyReaction;
