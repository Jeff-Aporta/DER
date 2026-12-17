/**
 * Catálogo del lado servidor (plugin `cuturl`): la configuración con sus defaults, el controller de enlaces como lo ve
 * la lógica (filas planas y sin relaciones) y la empresa activa (del servicio `contexto` del consumidor o de la cabecera
 * `x-empresa`). El server cablea y aquí queda la lógica.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/cuturl.md
 */
import type { ExtraRouteInput, ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ctrl, fila } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { ConfigUrl, CuturlController } from "../schemas.ts";

/** Configuración con los defaults aplicados. */
export function cfg(p: ServerPlugin): ConfigUrl { return (p.cfg ?? {}) as ConfigUrl; }

/** El controller de enlaces como lo ve la lógica: filas planas y sin relaciones. */
export function controllerOf(p: ServerPlugin): CuturlController {
  const c = ctrl(p, "urls");
  return {
    get: async (pk) => {
      const r = await c.get(c.pojo(pk), { include: {} });
      return r ? fila(r) : null;
    },
    post: async (datos) => fila(await c.post(c.pojo(datos))),
    put: async (datos) => fila(await c.put(c.pojo(datos))),
    delete: async (pk) => { await c.delete(c.pojo(pk)); },
    query: async (consulta) => {
      const limite = c.entity.maxPageSize;
      const q = { ...consulta, pageSize: Math.min(Number(consulta["pageSize"] ?? limite), limite) };
      const rs = await c.query(q, { include: {} });
      return rs.map((r) => fila(r));
    },
  };
}

/** La empresa activa (del servicio `contexto` del consumidor o de la cabecera `x-empresa`). */
export async function empresaDe(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<string | null> {
  const svc = p.services?.["contexto"] as ((req: Request, sesion: unknown) => Promise<{ iempresa?: string | null }> | { iempresa?: string | null }) | undefined;
  if (svc) {
    const r = await svc(i.request, ctx.session);
    if (r?.iempresa) return String(r.iempresa);
  }
  const cabecera = i.request.headers.get("x-empresa");
  return cabecera ? String(cabecera).trim().slice(0, 40) : null;
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `controllerOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const controladorDe = controllerOf;
