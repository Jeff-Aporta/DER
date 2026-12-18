/**
 * Plugin `rag`: el índice compartido de recuperación (lo que un asistente recupera para contestar).
 *
 * - Una tabla (`dat_rag_documentos`) con un documento por fila: su TEXTO (el contexto), su tipo con prefijo
 *   (`familia.clase`: `usr.preferencia`, `cat.producto`…) y su alcance (`iusuario`, `iempresa`, `iapp`).
 * - El `id` del documento lo genera el motor y es su número en BASE 36 (`1`, `2`… `z`, `10`…): es el que viaja por
 *   la URL (`DELETE rag/documento/{id}`) y el que indexa el motor de embeddings.
 * - Indexar es idempotente por (tipo, clave): volver a indexar el mismo documento lo ACTUALIZA, no lo duplica.
 * - Buscar devuelve el texto recuperado (no sólo una referencia), por texto y —si el consumidor inyectó el motor de
 *   embeddings— por significado. Los filtros son por tipo (exacto o prefijo de familia) y por alcance.
 * - Es TRANSVERSAL: no sabe de usuarios ni de catálogos; lo particular de cada app son sus tipos y su alcance.
 *
 * ```ts
 * const rag = createClient(ragPlugin, { baseUrl: "/api" });
 * await rag.indexar({ tipo: "usr.preferencia", clave: "idioma", texto: "Prefiere que le hablen en español" });
 * const { resultados } = await rag.buscar({ q: "como le gusta que le hablen", tipos: ["usr"] });
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/rag.md
 */
import { b36, list, nonNullable, pk } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { BASE_HIDDEN } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { SearchRag, DocumentRag, IndexadoRag } from "./schemas.ts";
import { ZSearchRag, ZIndexarRag } from "./schemas.ts";

export * from "./schemas.ts";
export * from "./fns/rag.ts";

/** JSON transversal del índice de recuperación: los documentos y sus rutas. */
export const ragPlugin: PluginDef = {
  name: "rag",
  description: "El índice compartido de recuperación: guarda documentos con su texto y los busca por texto y, si hay motor de embeddings, por significado, para que un asistente conteste con contexto. Es transversal: lo particular de cada app son sus tipos y su alcance.",
  singular: "rag",
  plural: "rag/s",
  // %documento -> rag/documento (el documento, en singular)
  alias: { documento: "@documentos#singular" },
  entities: {
    documentos: {
      name: "@name.documento",
      description: "Un documento del índice: su texto (el contexto que se recupera), su tipo con prefijo de familia (`usr.preferencia`, `cat.producto`) y su alcance. Indexar es idempotente por tipo y clave.",
      singular: "@singular/documento",
      plural: "@plural/documentos",
      table: "dat_rag_documentos",
      ...BASE_HIDDEN,
      schema: {
        description: "Documentos indexados, uno por fila, con su texto, su tipo y su alcance por usuario, empresa y app.",
        columns: {
          idrag: { type: "string", pk, b36, length: 40, listar: list, description: "Id del documento: lo genera el motor como número en base 36; viaja por la URL y lo usa el motor de embeddings." },
          tipo: { type: "string", length: 60, nonNullable, listar: list, description: "Tipo del documento con prefijo de familia (`familia.clase`); sirve para filtrar por tipo exacto o por familia." },
          clave: { type: "string", length: 200, nonNullable, listar: list, description: "Clave del documento dentro de su tipo; junto con el tipo identifica el documento al reindexarlo." },
          titulo: { type: "string", length: 200, listar: list, description: "Título opcional del documento; también se busca por texto." },
          texto: { type: "text", nonNullable, description: "Texto del documento: el contexto que se devuelve al buscar." },
          iusuario: { type: "string", length: 120, listar: list, description: "Usuario al que pertenece el documento, si el alcance es de usuario." },
          iempresa: { type: "string", length: 40, listar: list, description: "Empresa a la que pertenece el documento, si el alcance es de empresa." },
          iapp: { type: "string", length: 40, listar: list, description: "App a la que pertenece el documento, si el alcance es de app." },
          fhcre: { type: "datetime", listar: list, description: "Fecha y hora en que se indexó el documento." },
        },
      },
    },
  },
  irregularPaths: {
    indexar: {
      description: "`POST rag/documento`: indexa un documento o lo actualiza si ya hay uno con el mismo tipo y clave.",
      method: "POST",
      path: "%documento",
      security: "protected",
      zod: ZIndexarRag,
      returns: "json",
      action: {
        /** `POST rag/documento`: indexa un documento (o lo actualiza si ya hay uno con el mismo tipo y clave). */
        fn: function indexar(this: ClientPlugin, input: { tipo: string; clave: string; titulo?: string; texto: string; iusuario?: string | null; iempresa?: string | null; iapp?: string | null}): Promise<IndexadoRag> {
          return this.call<IndexadoRag>("indexar", input);
        },
      },
    },
    buscar: {
      description: "`POST rag/s/buscar`: los documentos que responden a la pregunta, con su texto, por texto y por significado si hay motor de embeddings.",
      method: "POST",
      path: "@plural/buscar",
      security: "protected",
      zod: ZSearchRag,
      returns: "json",
      action: {
        /** `POST rag/s/buscar`: los documentos que responden a la pregunta, con su texto. */
        fn: function buscar(this: ClientPlugin, input: { q: string; tipos?: string[]; iusuario?: string | null; iempresa?: string | null; iapp?: string | null; limite?: number}): Promise<SearchRag> {
          return this.call<SearchRag>("buscar", input);
        },
      },
    },
    listar: {
      description: "`GET rag/s/documentos`: los documentos del consumidor, filtrables por tipo y alcance.",
      method: "GET",
      path: "@documentos#plural",
      security: "protected",
      returns: "json",
      action: {
        /** `GET rag/s/documentos?tipo=&iusuario=&iempresa=&iapp=`: los documentos del consumidor. */
        fn: function listar(this: ClientPlugin, filters?: { tipo?: string; iusuario?: string | null; iempresa?: string | null; iapp?: string | null; limite?: number}): Promise<DocumentRag[]> {
          return this.call<DocumentRag[]>("listar", filters);
        },
      },
    },
    olvidar: {
      description: "`DELETE rag/documento/{id}`: olvida un documento para que ya no se recupere.",
      method: "DELETE",
      path: "%documento/{id}",
      security: "protected",
      returns: "json",
      action: {
        /** `DELETE rag/documento/{id}`: olvida un documento (ya no se recupera). */
        fn: function olvidar(this: ClientPlugin, id: string): Promise<{ id: string; olvidado: boolean }> {
          return this.call<{ id: string; olvidado: boolean }>("olvidar", undefined, { id });
        },
      },
    },
  },
};
