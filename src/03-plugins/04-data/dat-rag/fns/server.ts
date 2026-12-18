/**
 * Catálogo del lado servidor (plugin `rag`): la configuración con sus defaults, el controller de documentos como lo ve
 * la lógica (filas planas y sin relaciones), el motor de embeddings que inyectó el consumidor y la empresa activa (del
 * servicio `contexto` del consumidor o de la cabecera `x-empresa`). El server cablea y aquí queda la lógica.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/rag.md
 */
import type { ExtraRouteInput, ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ctrl, row } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { ConfigRag, ControllerRag, ServiceEmbeddings } from "../schemas.ts";

/** Configuración con los defaults aplicados. */
export function cfg(p: ServerPlugin): ConfigRag { return (p.cfg ?? {}) as ConfigRag; }

/** El controller de documentos como lo ve la lógica: filas planas y sin relaciones. */
export function controllerOf(p: ServerPlugin): ControllerRag {
  const c = ctrl(p, "documentos");
  return {
    entidad: c.entity.pluralPath.join("/"),
    get: async (key) => {
      const r = await c.get(c.pojo(key), { include: {} });
      return r ? row(r) : null;
    },
    post: async (data) => row(await c.post(c.pojo(data))),
    put: async (data) => row(await c.put(c.pojo(data))),
    delete: async (key) => { await c.delete(c.pojo(key)); },
    query: async (query) => {
      const limit = c.entity.maxPageSize;
      const q = { ...query, pageSize: Math.min(Number(query["pageSize"] ?? limit), limit) };
      const rs = await c.query(q, { include: {} });
      return rs.map((r) => row(r));
    },
  };
}

/** El motor de embeddings que inyectó el consumidor (si lo hubo). */
export function motorDe(p: ServerPlugin): ServiceEmbeddings | null {
  const svc = p.services?.["embeddings"] as Partial<ServiceEmbeddings> | undefined;
  if (!svc || typeof svc.buscar !== "function" || typeof svc.embeber !== "function") return null;
  return svc as ServiceEmbeddings;
}

/** La empresa activa (del servicio `contexto` del consumidor o de la cabecera `x-empresa`). */
export async function empresaDe(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<string | null> {
  const svc = p.services?.["contexto"] as ((req: Request, session: unknown) => Promise<{ iempresa?: string | null }> | { iempresa?: string | null }) | undefined;
  if (svc) {
    const r = await svc(i.request, ctx.session);
    if (r?.iempresa) return String(r.iempresa);
  }
  const header = i.request.headers.get("x-empresa");
  return header ? String(header).trim().slice(0, 40) : null;
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `controllerOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const controladorDe = controllerOf;
