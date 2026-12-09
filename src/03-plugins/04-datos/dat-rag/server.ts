/**
 * Plugin `rag` (server): el índice compartido de recuperación. Aquí NO hay lógica: la lógica vive en `fns/` (el tipo
 * con familia, los filtros de alcance y las operaciones de indexar, buscar, listar y olvidar); este fichero CABLEA
 * (los handlers de las rutas y los verbos).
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
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { unique } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ragPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/index.ts";
import { buscar, indexar, listar, olvidar } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/fns/logica.ts";
import { buscarEn, cfgDe, controladorDe, indexarEn, listarEn, motorDe, olvidarEn } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/fns/servidor.ts";
import { LIMITE_RAG_DEFECTO, MCP_RAG, ZRagConfig } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/index.ts";

/** JSON del server del índice de recuperación: indexar, buscar, listar y olvidar. */
export const ragServer: ServerPluginDef = Obj.insert(ragPlugin, {
  mcp: MCP_RAG,
  cfg: ZRagConfig,
  entities: {
    documentos: {
      indexes: [{ columns: ["tipo", "clave"], unique, name: "ux_dat_rag_documentos_tipo_clave" }, { columns: ["iusuario"], name: "ix_dat_rag_documentos_usuario" }, { columns: ["iempresa"], name: "ix_dat_rag_documentos_empresa" }],
    },
  },
  irregularPaths: {
    indexar: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) { return indexarEn(this, i, ctx); },
    },
    buscar: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) { return buscarEn(this, i, ctx); },
    },
    listar: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) { return listarEn(this, i, ctx); },
    },
    olvidar: {
      handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx) { return olvidarEn(this, i, ctx); },
    },
  },
  /** Verbos de codigo (lo que usa el servidor sin HTTP). */
  setup(this: ServerPlugin) {
    this["indexarRag"] = (iempresa: string | null, input: unknown) => indexar(controladorDe(this), motorDe(this), iempresa, input);
    this["buscarRag"] = (iempresa: string | null, input: unknown) => buscar(controladorDe(this), motorDe(this), iempresa, cfgDe(this).limite ?? LIMITE_RAG_DEFECTO, input);
    this["listarRag"] = (iempresa: string | null, filtros: unknown) => listar(controladorDe(this), iempresa, filtros);
    this["olvidarRag"] = (iempresa: string | null, id: string) => olvidar(controladorDe(this), motorDe(this), iempresa, id);
  },
}) as ServerPluginDef;
