/**
 * schemas.ts (plugin `rag`) — tipos (uno por línea), contratos Zod y constantes: el índice COMPARTIDO de recuperación
 * (el texto que un asistente recupera para contestar).
 *
 * Un documento es un texto con un TIPO y un ALCANCE. El tipo se escribe `familia.clase` y la familia es el PREFIJO
 * (`usr.preferencia`, `usr.interaccion`, `cat.producto`): así se recupera toda una familia con un solo filtro y cada
 * app habla el mismo idioma. El alcance dice de quién es el documento (`iusuario`, `iempresa`, `iapp`): lo que no
 * tiene alcance es compartido por todos.
 *
 * El plugin NO vectoriza por su cuenta: si el consumidor le inyecta el motor de embeddings (el plugin
 * `dat-embeddings`), la búsqueda es por significado; sin él, la búsqueda es por texto. En los dos casos lo que
 * devuelve la búsqueda es el TEXTO del documento (el contexto), no sólo una referencia.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/rag.md
 */
import { z } from "zod";
import type { McpPluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Un documento del índice: su texto (el contexto), su tipo con prefijo y su alcance. */
export type DocumentRag = { id: string; tipo: string; clave: string; titulo: string; texto: string; iusuario: string | null; iempresa: string | null; iapp: string | null; fhcre: string | null };
/** @deprecated Renombrado a `DocumentRag` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type DocumentoRag = DocumentRag;


/** Lo que devuelve la indexación de un documento. */
export type IndexadoRag = { id: string; tipo: string; clave: string; titulo: string; creado: boolean };

/** Un documento recuperado, con su puntaje y de dónde salió. */
export type ResultRag = { id: string; tipo: string; clave: string; titulo: string; texto: string; score: number; origen: "texto" | "embedding" };
/** @deprecated Renombrado a `ResultRag` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ResultadoRag = ResultRag;


/** Lo que devuelve la búsqueda: el texto recuperado, de más a menos relevante. */
export type SearchRag = { q: string; semantica: boolean; resultados: ResultRag[] };
/** @deprecated Renombrado a `SearchRag` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type BusquedaRag = SearchRag;


/** Configuración del plugin: cuántos resultados trae la búsqueda por defecto. */
export type ConfigRag = { limite?: number};

/** El motor de embeddings que inyecta el consumidor (el plugin `dat-embeddings`): vectoriza, busca y olvida. */
export type ServiceEmbeddings = { embeber(input: { items: { texto: string; entidad?: string; id?: string | number; tipo?: string}[] }): Promise<unknown>; buscar(input: { q: string; entidades?: string[]; limite?: number}): Promise<{ resultados?: { entidad: string; id: string; score: number }[]}>; olvidar?(entity: string, ids: (string | number)[]): Promise<unknown> };
/** @deprecated Renombrado a `ServiceEmbeddings` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ServicioEmbeddings = ServiceEmbeddings;


/** El tipo de un documento: `familia.clase` (la familia es el prefijo). */
export const ZTipoRag = z.string().trim().min(3).max(60).regex(/^[a-z0-9][a-z0-9_-]*\.[a-z0-9][a-z0-9_-]*$/, "el tipo se escribe familia.clase (la familia es el prefijo)");

/** Zod de la configuración del plugin. */
export const ZRagConfig = z.strictObject({ limite: z.number().int().min(1).max(50).default(10) });

/** Zod del alta (o la actualización) de un documento. */
export const ZIndexarRag = z.strictObject({ tipo: ZTipoRag, clave: z.string().trim().min(1).max(200), titulo: z.string().trim().max(200).default(""), texto: z.string().trim().min(1).max(20000), iusuario: z.string().trim().max(120).nullish(), iempresa: z.string().trim().max(40).nullish(), iapp: z.string().trim().max(40).nullish() });

/** Zod de la búsqueda: la pregunta, los tipos (exactos o prefijos de familia) y el alcance. */
export const ZSearchRag = z.strictObject({ q: z.string().trim().min(1).max(2000), tipos: z.array(z.string().trim().min(1).max(60)).max(20).optional(), iusuario: z.string().trim().max(120).nullish(), iempresa: z.string().trim().max(40).nullish(), iapp: z.string().trim().max(40).nullish(), limite: z.number().int().min(1).max(50).optional() })
/** @deprecated Renombrado a `ZSearchRag` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZBuscarRag = ZSearchRag;
;

/** Zod de los filtros del listado. */
export const ZListRag = z.strictObject({ tipo: z.string().trim().min(1).max(60).optional(), iusuario: z.string().trim().max(120).nullish(), iempresa: z.string().trim().max(40).nullish(), iapp: z.string().trim().max(40).nullish(), limite: z.number().int().min(1).max(500).optional() })
/** @deprecated Renombrado a `ZListRag` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZListarRag = ZListRag;
;

/**
 * Lo que la lógica del plugin necesita del controller de documentos (el server se lo pasa). Es un contrato propio:
 * así `fns/` no depende del servidor y la misma lógica sirve para cualquier motor. Las filas son planas. La `entidad` es
 * el plural de la entidad tal y como lo declara el def del plugin (la etiqueta en el motor de embeddings).
 */
export type ControllerRag = { entidad: string; get(pk: Record<string, unknown>): Promise<Record<string, unknown> | null>; post(fila: Record<string, unknown>): Promise<Record<string, unknown>>; put(fila: Record<string, unknown>): Promise<Record<string, unknown>>; delete(pk: Record<string, unknown>): Promise<void>; query(query: Record<string, unknown>): Promise<Record<string, unknown>[]> };
/** @deprecated Renombrado a `ControllerRag` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ControladorRag = ControllerRag;



/**
 * El formato del id de un documento: el número de su secuencia en BASE 36 (`1`, `2`… `9`, `a`… `z`, `10`…). Lo
 * genera el motor (no lo manda el cliente) y es el que viaja por la URL (`DELETE rag/documento/{id}`).
 */
export const RE_ID_RAG = /^[0-9a-z]+$/i;

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_RAG: McpPluginDef = {
  entidades: [],
  acciones: [],
  procedimientos: ["indexar", "buscar", "listar", "olvidar"],
  descripciones: {
    indexar: "Indexa un documento (o lo actualiza, si ya hay uno del mismo tipo y clave).",
    buscar: "Los documentos que responden a la pregunta, con su texto.",
    listar: "Los documentos del consumidor (por tipo, usuario, empresa o app).",
    olvidar: "Olvida un documento (ya no se recupera).",
  },
};
