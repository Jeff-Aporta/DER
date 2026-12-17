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
import { ctrl, fila } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { ConfigRag, ControladorRag, ServicioEmbeddings } from "../schemas.ts";

/** Configuración con los defaults aplicados. */
export function cfg(p: ServerPlugin): ConfigRag { return (p.cfg ?? {}) as ConfigRag; }

/** El controller de documentos como lo ve la lógica: filas planas y sin relaciones. */
export function controllerOf(p: ServerPlugin): ControladorRag {
  const c = ctrl(p, "documentos");
  return {
    entidad: c.entity.pluralPath.join("/"),
    get: async (clave) => {
      const r = await c.get(c.pojo(clave), { include: {} });
      return r ? fila(r) : null;
    },
    post: async (datos) => fila(await c.post(c.pojo(datos))),
    put: async (datos) => fila(await c.put(c.pojo(datos))),
    delete: async (clave) => { await c.delete(c.pojo(clave)); },
    query: async (consulta) => {
      const limite = c.entity.maxPageSize;
      const q = { ...consulta, pageSize: Math.min(Number(consulta["pageSize"] ?? limite), limite) };
      const rs = await c.query(q, { include: {} });
      return rs.map((r) => fila(r));
    },
  };
}

/** El motor de embeddings que inyectó el consumidor (si lo hubo). */
export function motorDe(p: ServerPlugin): ServicioEmbeddings | null {
  const svc = p.services?.["embeddings"] as Partial<ServicioEmbeddings> | undefined;
  if (!svc || typeof svc.buscar !== "function" || typeof svc.embeber !== "function") return null;
  return svc as ServicioEmbeddings;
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
