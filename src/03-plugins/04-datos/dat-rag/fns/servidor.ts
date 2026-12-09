/**
 * fns/servidor.ts (plugin `rag`) — el CABLEADO del servidor: la configuración, el controller de documentos como lo ve la
 * lógica, el motor de embeddings y la empresa activa. Sin estado: recibe el plugin armado.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/rag.md
 */
import type { ExtraRouteInput, ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ctrl, fila } from "@Jeff-Aporta/DER/src/03-plugins/00-common/tablas.ts";
import { buscar, indexar, listar, olvidar } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/fns/logica.ts";
import type { BusquedaRag, ConfigRag, ControladorRag, DocumentoRag, IndexadoRag, ServicioEmbeddings } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/schemas.ts";
import { LIMITE_RAG_DEFECTO } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/schemas.ts";

/** Configuración con los defaults aplicados. */
export function cfgDe(p: ServerPlugin): ConfigRag { return (p.cfg ?? {}) as ConfigRag; }

/** El controller de documentos como lo ve la lógica: filas planas y sin relaciones. */
export function controladorDe(p: ServerPlugin): ControladorRag {
  const c = ctrl(p, "documentos");
  return {
    get: async (clave) => {
      const r = await c.get(c.pojo(clave), { include: {} });
      return r ? fila(r) : null;
    },
    post: async (datos) => fila(await c.post(c.pojo(datos))),
    put: async (datos) => fila(await c.put(c.pojo(datos))),
    delete: async (clave) => {
      await c.delete(c.pojo(clave));
    },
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

/** `POST rag/documento`: indexa un documento (o lo actualiza si ya hay uno con el mismo tipo y clave). */
export async function indexarEn(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<IndexadoRag> {
  return indexar(controladorDe(p), motorDe(p), await empresaDe(p, i, ctx), i.body);
}

/** `POST rag/buscar`: los documentos que responden a la pregunta, con su texto. */
export async function buscarEn(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<BusquedaRag> {
  return buscar(controladorDe(p), motorDe(p), await empresaDe(p, i, ctx), cfgDe(p).limite ?? LIMITE_RAG_DEFECTO, i.body);
}

/** `GET rag/documentos?tipo=&iusuario=&iempresa=&iapp=`: los documentos del consumidor. */
export async function listarEn(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<DocumentoRag[]> {
  const filtros = {
    tipo: i.query.get("tipo") ?? undefined,
    iusuario: i.query.get("iusuario") ?? undefined,
    iempresa: i.query.get("iempresa") ?? undefined,
    iapp: i.query.get("iapp") ?? undefined,
    limite: Number(i.query.get("limite")) || undefined,
  };
  return listar(controladorDe(p), await empresaDe(p, i, ctx), filtros);
}

/** `DELETE rag/documento/{id}`: olvida un documento (ya no se recupera). */
export async function olvidarEn(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ id: string; olvidado: boolean }> {
  return olvidar(controladorDe(p), motorDe(p), await empresaDe(p, i, ctx), (i.params["id"] ?? "").trim());
}
