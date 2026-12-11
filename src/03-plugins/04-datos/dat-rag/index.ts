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
import { b36, listar, nonNullable, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { BASE_OCULTA } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { BusquedaRag, DocumentoRag, IndexadoRag } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/schemas.ts";
import { ZBuscarRag, ZIndexarRag } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/schemas.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/fns/rag.ts";

/** JSON transversal del índice de recuperación: los documentos y sus rutas. */
export const ragPlugin: PluginDef = {
  name: "rag",
  singular: "rag",
  plural: "rag/s",
  // %documento -> rag/documento (el documento, en singular)
  alias: { documento: "@documentos#singular" },
  entities: {
    documentos: {
      name: "@name.documento",
      singular: "@singular/documento",
      plural: "@plural/documentos",
      table: "dat_rag_documentos",
      ...BASE_OCULTA,
      schema: {
        columns: {
          idrag: { type: "string", pk, b36, length: 40, listar },
          tipo: { type: "string", length: 60, nonNullable, listar },
          clave: { type: "string", length: 200, nonNullable, listar },
          titulo: { type: "string", length: 200, listar },
          texto: { type: "text", nonNullable },
          iusuario: { type: "string", length: 120, listar },
          iempresa: { type: "string", length: 40, listar },
          iapp: { type: "string", length: 40, listar },
          fhcre: { type: "datetime", listar },
        },
      },
    },
  },
  irregularPaths: {
    indexar: {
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
      method: "POST",
      path: "@plural/buscar",
      security: "protected",
      zod: ZBuscarRag,
      returns: "json",
      action: {
        /** `POST rag/s/buscar`: los documentos que responden a la pregunta, con su texto. */
        fn: function buscar(this: ClientPlugin, input: { q: string; tipos?: string[]; iusuario?: string | null; iempresa?: string | null; iapp?: string | null; limite?: number}): Promise<BusquedaRag> {
          return this.call<BusquedaRag>("buscar", input);
        },
      },
    },
    listar: {
      method: "GET",
      path: "@documentos#plural",
      security: "protected",
      returns: "json",
      action: {
        /** `GET rag/s/documentos?tipo=&iusuario=&iempresa=&iapp=`: los documentos del consumidor. */
        fn: function listar(this: ClientPlugin, filtros?: { tipo?: string; iusuario?: string | null; iempresa?: string | null; iapp?: string | null; limite?: number}): Promise<DocumentoRag[]> {
          return this.call<DocumentoRag[]>("listar", filtros);
        },
      },
    },
    olvidar: {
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
