/**
 * Plugin `rag` (server): el índice compartido de recuperación.
 *
 * - INDEXAR un documento (`POST rag/documento`) es idempotente por (tipo, clave): si ya hay uno, lo actualiza. El
 *   texto es el CONTEXTO: lo que se recupera después.
 * - BUSCAR (`POST rag/buscar`) devuelve el texto recuperado: primero lo que coincide con la pregunta (por texto) y
 *   después lo que se parece (por significado, si el consumidor inyectó el motor de embeddings). Los filtros son por
 *   TIPO (exacto o prefijo de familia: `usr` trae `usr.preferencia`, `usr.interaccion`…) y por ALCANCE.
 * - El alcance aísla: un documento con `iusuario` sólo sale para ese usuario; uno sin alcance es compartido.
 * - OLVIDAR (`DELETE rag/documento/{id}`) saca el documento del índice (y del motor de embeddings).
 *
 * ```ts
 * const rag = createServer(ragServer, { db, cfg: { limite: 10 }, services: { embeddings: emb, contexto } });
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/rag.md
 */
import { mcp } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/mcp.ts";
import { NotFoundError, Obj, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { unique } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ahora, ctrl, fila, validado } from "@Jeff-Aporta/DER/src/03-plugins/common/tablas.ts";
import { type BusquedaRag, type ConfigRag, type DocumentoRag, type IndexadoRag, type ResultadoRag, type ServicioEmbeddings, ENTIDAD_RAG, ZBuscarRag, ZIndexarRag, ZListarRag, ZRagConfig, tiposDelFiltro } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/schemas.ts";
import { ragPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/index.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/index.ts";

/** Configuración con los defaults aplicados. */
function cfg(p: ServerPlugin): ConfigRag {
  return (p.cfg ?? {}) as ConfigRag;
}

/** La empresa activa (del servicio `contexto` del consumidor o de la cabecera `x-empresa`). */
async function empresaDe(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<string | null> {
  const svc = p.services?.["contexto"] as ((req: Request, sesion: unknown) => Promise<{ iempresa?: string | null }> | { iempresa?: string | null }) | undefined;
  if (svc) {
    const r = await svc(i.request, ctx.session);
    if (r?.iempresa) return String(r.iempresa);
  }
  const cabecera = i.request.headers.get("x-empresa");
  return cabecera ? String(cabecera).trim().slice(0, 40) : null;
}

/** Junta dos filtros sin pisarse (los `$or` de uno no se comen el `$or` del otro). */
function junta(a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> {
  const partes = [a, b].filter((x) => Object.keys(x).length);
  if (!partes.length) return {};
  return partes.length === 1 ? partes[0]! : { $and: partes };
}

/** El filtro de alcance: lo del usuario (o lo compartido), lo de la empresa y lo de la app. */
function filtroAlcance(iusuario: string | null, iempresa: string | null, iapp: string | null): Record<string, unknown> {
  const partes: Record<string, unknown>[] = [];
  if (iusuario) partes.push({ $or: [{ iusuario }, { iusuario: { isNull: true } }] });
  if (iempresa) partes.push({ $or: [{ iempresa }, { iempresa: { isNull: true } }] });
  if (iapp) partes.push({ $or: [{ iapp }, { iapp: { isNull: true } }] });
  if (!partes.length) return {};
  return { $and: partes };
}

/** El filtro de tipos: los exactos y las familias (un tipo sin punto es el prefijo de una familia). */
function filtroTipos(tipos: string[] | undefined): Record<string, unknown> {
  const { exactos, familias } = tiposDelFiltro(tipos);
  if (!exactos.length && !familias.length) return {};
  const partes: Record<string, unknown>[] = [];
  if (exactos.length) partes.push({ tipo: { in: exactos } });
  for (const f of familias) partes.push({ tipo: { startsWith: `${f}.` } });
  return { $or: partes };
}

/** El documento de una fila. */
function documento(f: Record<string, unknown>): DocumentoRag {
  return {
    id: String(f["idrag"] ?? ""),
    tipo: String(f["tipo"] ?? ""),
    clave: String(f["clave"] ?? ""),
    titulo: String(f["titulo"] ?? ""),
    texto: String(f["texto"] ?? ""),
    iusuario: f["iusuario"] == null ? null : String(f["iusuario"]),
    iempresa: f["iempresa"] == null ? null : String(f["iempresa"]),
    iapp: f["iapp"] == null ? null : String(f["iapp"]),
    fhcre: f["fhcre"] == null ? null : String(f["fhcre"]),
  };
}

/** El motor de embeddings que inyectó el consumidor (si lo hubo). */
function motorDe(p: ServerPlugin): ServicioEmbeddings | null {
  const svc = p.services?.["embeddings"] as Partial<ServicioEmbeddings> | undefined;
  if (!svc || typeof svc.buscar !== "function" || typeof svc.embeber !== "function") return null;
  return svc as ServicioEmbeddings;
}

/** Vectoriza el documento (y olvida el vector anterior si el texto cambió). */
async function vectorizar(p: ServerPlugin, id: string, texto: string, cambio: boolean): Promise<void> {
  const svc = motorDe(p);
  if (!svc || !id) return;
  if (cambio && svc.olvidar) await svc.olvidar(ENTIDAD_RAG, [id]);
  await svc.embeber({ items: [{ texto, entidad: ENTIDAD_RAG, id, tipo: "documento" }] });
}

/** Indexa un documento (o lo actualiza si ya hay uno con el mismo tipo y clave). */
async function indexar(p: ServerPlugin, iempresa: string | null, input: unknown): Promise<IndexadoRag> {
  const d = validado<{ tipo: string; clave: string; titulo: string; texto: string; iusuario?: string | null | undefined; iempresa?: string | null | undefined; iapp?: string | null | undefined }>(ZIndexarRag, input);
  const tipo = d.tipo.toLowerCase();
  const c = ctrl(p, "documentos");
  const empresa = d.iempresa ?? iempresa;
  const existentes = await c.query({ where: { tipo, clave: d.clave }, pageSize: 1 } as never);
  const datos = { tipo, clave: d.clave, titulo: d.titulo, texto: d.texto, iusuario: d.iusuario ?? null, iempresa: empresa, iapp: d.iapp ?? null };
  let id = "";
  let creado = true;
  let cambio = true;
  if (existentes.length) {
    const f = fila(existentes[0]) as Record<string, unknown>;
    id = String(f["idrag"] ?? "");
    cambio = String(f["texto"] ?? "") !== d.texto;
    await c.put(c.pojo({ ...f, ...datos }));
    creado = false;
  } else {
    const guardado = await c.post(c.pojo({ ...datos, fhcre: ahora() }));
    id = String((fila(guardado) as Record<string, unknown>)["idrag"] ?? "");
  }
  await vectorizar(p, id, d.texto, cambio);
  return { id, tipo, clave: d.clave, titulo: d.titulo, creado };
}

/** Los documentos que se parecen a la pregunta (por significado), si hay motor de embeddings. */
async function porSignificado(p: ServerPlugin, q: string, limite: number): Promise<{ id: string; score: number }[]> {
  const svc = motorDe(p);
  if (!svc) return [];
  const r = await svc.buscar({ q, entidades: [ENTIDAD_RAG], limite: limite * 4 });
  return (r.resultados ?? []).map((x) => ({ id: String(x.id), score: Number(x.score ?? 0) }));
}

/** Busca los documentos que responden a la pregunta y devuelve su texto. */
async function buscar(p: ServerPlugin, iempresa: string | null, input: unknown): Promise<BusquedaRag> {
  const d = validado<{ q: string; tipos?: string[] | undefined; iusuario?: string | null | undefined; iempresa?: string | null | undefined; iapp?: string | null | undefined; limite?: number | undefined }>(ZBuscarRag, input);
  const limite = d.limite ?? cfg(p).limite ?? 10;
  const donde = junta(filtroAlcance(d.iusuario ?? null, d.iempresa ?? iempresa, d.iapp ?? null), filtroTipos(d.tipos));
  const c = ctrl(p, "documentos");
  const textuales = await c.query({ where: junta(donde, { $or: [{ titulo: { contains: d.q } }, { texto: { contains: d.q } }] }), orderBy: "-idrag", pageSize: limite } as never);
  const vistos = new Map<string, ResultadoRag>();
  for (const x of textuales) {
    const doc = documento(fila(x) as Record<string, unknown>);
    vistos.set(doc.id, { ...doc, score: 1, origen: "texto" });
  }
  const semanticos = await porSignificado(p, d.q, limite);
  if (semanticos.length) {
    const ids = semanticos.map((s) => s.id);
    const filas = await c.query({ where: junta(donde, { idrag: { in: ids } }), pageSize: limite * 4 } as never);
    const puntajes = new Map(semanticos.map((s) => [s.id, s.score]));
    for (const x of filas) {
      const doc = documento(fila(x) as Record<string, unknown>);
      if (vistos.has(doc.id)) continue;
      vistos.set(doc.id, { ...doc, score: puntajes.get(doc.id) ?? 0, origen: "embedding" });
    }
  }
  return { q: d.q, semantica: semanticos.length > 0, resultados: [...vistos.values()].slice(0, limite) };
}

/** Los documentos del consumidor (con los filtros pedidos). */
async function listar(p: ServerPlugin, iempresa: string | null, filtros: unknown): Promise<DocumentoRag[]> {
  const d = validado<{ tipo?: string | undefined; iusuario?: string | null | undefined; iempresa?: string | null | undefined; iapp?: string | null | undefined; limite?: number | undefined }>(ZListarRag, filtros ?? {});
  const donde = junta(filtroAlcance(d.iusuario ?? null, d.iempresa ?? iempresa, d.iapp ?? null), filtroTipos(d.tipo ? [d.tipo] : undefined));
  const c = ctrl(p, "documentos");
  const filas = await c.query({ where: donde, orderBy: "-idrag", pageSize: d.limite ?? 100 } as never);
  return filas.map((x: unknown) => documento(fila(x) as Record<string, unknown>));
}

/** Olvida un documento (y lo saca del motor de embeddings). */
async function olvidar(p: ServerPlugin, iempresa: string | null, id: string): Promise<{ id: string; olvidado: boolean }> {
  const numero = Number(id);
  if (!Number.isInteger(numero)) throw new ValidationError("El id del documento no es valido");
  const c = ctrl(p, "documentos");
  const guardado = await c.get(c.pojo({ idrag: numero }), { include: {} } as never);
  if (!guardado) throw new NotFoundError("No existe ese documento");
  const f = fila(guardado) as Record<string, unknown>;
  const visible = junta(filtroAlcance(null, iempresa, null), { idrag: numero });
  const alcance = await c.query({ where: visible, pageSize: 1 } as never);
  if (!alcance.length) throw new NotFoundError("No existe ese documento");
  await c.delete(c.pojo({ idrag: numero }));
  const svc = motorDe(p);
  if (svc?.olvidar) await svc.olvidar(ENTIDAD_RAG, [numero]);
  return { id: String(f["idrag"] ?? id), olvidado: true };
}

/** JSON del server del índice de recuperación: indexar, buscar, listar y olvidar. */
export const ragServer: ServerPluginDef = Obj.insert(ragPlugin, {
  mcp,
  cfg: ZRagConfig,
  entities: {
    documentos: {
      indexes: [{ columns: ["tipo", "clave"], unique, name: "ux_dat_rag_documentos_tipo_clave" }, { columns: ["iusuario"], name: "ix_dat_rag_documentos_usuario" }, { columns: ["iempresa"], name: "ix_dat_rag_documentos_empresa" }],
    },
  },
  irregularPaths: {
    indexar: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<IndexadoRag> {
        return await indexar(this, await empresaDe(this, i, ctx), i.body);
      },
    },
    buscar: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<BusquedaRag> {
        return await buscar(this, await empresaDe(this, i, ctx), i.body);
      },
    },
    listar: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<DocumentoRag[]> {
        const filtros = {
          tipo: i.query.get("tipo") ?? undefined,
          iusuario: i.query.get("iusuario") ?? undefined,
          iempresa: i.query.get("iempresa") ?? undefined,
          iapp: i.query.get("iapp") ?? undefined,
          limite: Number(i.query.get("limite")) || undefined,
        };
        return await listar(this, await empresaDe(this, i, ctx), filtros);
      },
    },
    olvidar: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ id: string; olvidado: boolean }> {
        return await olvidar(this, await empresaDe(this, i, ctx), (i.params["id"] ?? "").trim());
      },
    },
  },
  /** Verbos de codigo (lo que usa el servidor sin HTTP). */
  setup(this: ServerPlugin) {
    this["indexarRag"] = (iempresa: string | null, input: unknown) => indexar(this, iempresa, input);
    this["buscarRag"] = (iempresa: string | null, input: unknown) => buscar(this, iempresa, input);
    this["listarRag"] = (iempresa: string | null, filtros: unknown) => listar(this, iempresa, filtros);
    this["olvidarRag"] = (iempresa: string | null, id: string) => olvidar(this, iempresa, id);
  },
}) as ServerPluginDef;
