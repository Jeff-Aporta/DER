/**
 * fns/context.ts (plugin de atención) — el PUENTE con el server: los controllers reales, el almacén que usa la
 * lógica, la sesión (quién es y en qué empresa) y el límite de la query. La lógica vive en `fns/logic.ts`; el
 * `server.ts` sólo cablea.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/atencion.md
 */
import type { ExtraRouteInput, ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ctrl, row } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { AttentionStore, AttentionServices, AttentionController } from "../schemas.ts";
import { LIMIT_ATTENTION_POR_DEFAULT, WITHOUT_INCLUDE_ATTENTION } from "../schemas.ts";

/** El controlador de una entidad con el CONTRATO que usa la lógica (filas planas, sin relaciones). */
function controllerOfAttention(p: ServerPlugin, entity: string): AttentionController {
  const c = ctrl(p, entity);
  return {
    get: async (key) => {
      const r = await c.get(c.pojo(key), WITHOUT_INCLUDE_ATTENTION);
      return r ? row(r) : null;
    },
    post: async (f) => row(await c.post(c.pojo(f))),
    put: async (f) => {
      const r = await c.put(c.pojo(f));
      return r ? row(r) : null;
    },
    delete: async (key) => {
      const r = await c.delete(c.pojo(key));
      return r ? row(r) : null;
    },
    query: async (query) => {
      const { where, ...rest } = query;
      const q = { ...rest, ...(where === undefined ? {} : { where }) };
      return (await c.query(q, WITHOUT_INCLUDE_ATTENTION)).map((f) => row(f));
    },
  };
}

/** El almacén que la lógica usa: los controllers de las entidades, el estado, la config y los servicios del consumidor. */
export function attentionStore(p: ServerPlugin): AttentionStore {
  const controllers: Record<string, AttentionController> = {};
  for (const entity of Object.keys(p.controllers)) controllers[entity] = controllerOfAttention(p, entity);
  return { controllers, state: p.state, cfg: p.cfg, services: p.services as AttentionServices | undefined };
}

/** La sesión HTTP resuelta por el consumidor; sin `services.contexto` las rutas protegidas no pueden decidir la empresa. */
export function attentionContext(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ iusuario: string; iempresa: string }> {
  const f = (p.services as AttentionServices | undefined)?.contexto;
  if (!f) throw new Error("El plugin atencion necesita el servicio `contexto` (sesión → { iusuario, iempresa })");
  return Promise.resolve(f(i.request, ctx.session)).then((c) => ({ iusuario: String(c.iusuario ?? ""), iempresa: String(c.iempresa ?? "") }));
}

/** El límite de la query (`limite`), con su valor por defecto. */
export function attentionLimit(i: ExtraRouteInput, def = LIMIT_ATTENTION_POR_DEFAULT): number { return Number(i.query.get("limite") ?? def) || def; }

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `attentionStore` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const storageOfAttention = attentionStore
/** @deprecated Renombrado a `storageOfAttention` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const almacenDeAtencion = storageOfAttention;
;
/** @deprecated Renombrado a `attentionContext` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const contextOfAttention = attentionContext
/** @deprecated Renombrado a `contextOfAttention` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const contextoDeAtencion = contextOfAttention;
;
/** @deprecated Renombrado a `attentionLimit` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const limitOfAttention = attentionLimit
/** @deprecated Renombrado a `limitOfAttention` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const limiteDeAtencion = limitOfAttention;
;
