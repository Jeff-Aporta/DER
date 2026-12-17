/**
 * fns/context.ts (plugin de atención) — el PUENTE con el server: los controllers reales, el almacén que usa la
 * lógica, la sesión (quién es y en qué empresa) y el límite de la query. La lógica vive en `fns/logic.ts`; el
 * `server.ts` sólo cablea.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/atencion.md
 */
import type { ExtraRouteInput, ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ctrl, fila } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { AttentionStore, AttentionServices, AttentionController } from "../schemas.ts";
import { LIMITE_ATENCION_POR_DEFECTO, SIN_INCLUDE_ATENCION } from "../schemas.ts";

/** El controlador de una entidad con el CONTRATO que usa la lógica (filas planas, sin relaciones). */
function controladorDeAtencion(p: ServerPlugin, entidad: string): AttentionController {
  const c = ctrl(p, entidad);
  return {
    get: async (clave) => {
      const r = await c.get(c.pojo(clave), SIN_INCLUDE_ATENCION);
      return r ? fila(r) : null;
    },
    post: async (f) => fila(await c.post(c.pojo(f))),
    put: async (f) => {
      const r = await c.put(c.pojo(f));
      return r ? fila(r) : null;
    },
    delete: async (clave) => {
      const r = await c.delete(c.pojo(clave));
      return r ? fila(r) : null;
    },
    query: async (consulta) => {
      const { where, ...resto } = consulta;
      const q = { ...resto, ...(where === undefined ? {} : { where }) };
      return (await c.query(q, SIN_INCLUDE_ATENCION)).map((f) => fila(f));
    },
  };
}

/** El almacén que la lógica usa: los controllers de las entidades, el estado, la config y los servicios del consumidor. */
export function attentionStore(p: ServerPlugin): AttentionStore {
  const controllers: Record<string, AttentionController> = {};
  for (const entidad of Object.keys(p.controllers)) controllers[entidad] = controladorDeAtencion(p, entidad);
  return { controllers, state: p.state, cfg: p.cfg, services: p.services as AttentionServices | undefined };
}

/** La sesión HTTP resuelta por el consumidor; sin `services.contexto` las rutas protegidas no pueden decidir la empresa. */
export function attentionContext(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ iusuario: string; iempresa: string }> {
  const f = (p.services as AttentionServices | undefined)?.contexto;
  if (!f) throw new Error("El plugin atencion necesita el servicio `contexto` (sesión → { iusuario, iempresa })");
  return Promise.resolve(f(i.request, ctx.session)).then((c) => ({ iusuario: String(c.iusuario ?? ""), iempresa: String(c.iempresa ?? "") }));
}

/** El límite de la query (`limite`), con su valor por defecto. */
export function attentionLimit(i: ExtraRouteInput, def = LIMITE_ATENCION_POR_DEFECTO): number { return Number(i.query.get("limite") ?? def) || def; }

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `attentionStore` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const almacenDeAtencion = attentionStore;
/** @deprecated Renombrado a `attentionContext` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const contextoDeAtencion = attentionContext;
/** @deprecated Renombrado a `attentionLimit` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const limiteDeAtencion = attentionLimit;
