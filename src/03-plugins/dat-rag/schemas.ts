/**
 * Tipos y Zod del plugin `rag`: el índice COMPARTIDO de recuperación (el texto que un asistente recupera para
 * contestar).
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

/** Un documento del índice: su texto (el contexto), su tipo con prefijo y su alcance. */
export type DocumentoRag = { id: string; tipo: string; clave: string; titulo: string; texto: string; iusuario: string | null; iempresa: string | null; iapp: string | null; fhcre: string | null };

/** Lo que devuelve la indexación de un documento. */
export type IndexadoRag = { id: string; tipo: string; clave: string; titulo: string; creado: boolean };

/** Un documento recuperado, con su puntaje y de dónde salió. */
export type ResultadoRag = { id: string; tipo: string; clave: string; titulo: string; texto: string; score: number; origen: "texto" | "embedding" };

/** Lo que devuelve la búsqueda: el texto recuperado, de más a menos relevante. */
export type BusquedaRag = { q: string; semantica: boolean; resultados: ResultadoRag[] };

/** Configuración del plugin: cuántos resultados trae la búsqueda por defecto. */
export type ConfigRag = { limite?: number | undefined };

/** El motor de embeddings que inyecta el consumidor (el plugin `dat-embeddings`): vectoriza, busca y olvida. */
export type ServicioEmbeddings = { embeber(input: { items: { texto: string; entidad?: string | undefined; id?: string | number | undefined; tipo?: string | undefined }[] }): Promise<unknown>; buscar(input: { q: string; entidades?: string[] | undefined; limite?: number | undefined }): Promise<{ resultados?: { entidad: string; id: string; score: number }[] | undefined }>; olvidar?(entidad: string, ids: (string | number)[]): Promise<unknown> };

/** El tipo de un documento: `familia.clase` (la familia es el prefijo). */
export const ZTipoRag = z.string().trim().min(3).max(60).regex(/^[a-z0-9][a-z0-9_-]*\.[a-z0-9][a-z0-9_-]*$/, "el tipo se escribe familia.clase (la familia es el prefijo)");

/** Zod de la configuración del plugin. */
export const ZRagConfig = z.strictObject({ limite: z.number().int().min(1).max(50).default(10) });

/** Zod del alta (o la actualización) de un documento. */
export const ZIndexarRag = z.strictObject({ tipo: ZTipoRag, clave: z.string().trim().min(1).max(200), titulo: z.string().trim().max(200).default(""), texto: z.string().trim().min(1).max(20000), iusuario: z.string().trim().max(120).nullish(), iempresa: z.string().trim().max(40).nullish(), iapp: z.string().trim().max(40).nullish() });

/** Zod de la búsqueda: la pregunta, los tipos (exactos o prefijos de familia) y el alcance. */
export const ZBuscarRag = z.strictObject({ q: z.string().trim().min(1).max(2000), tipos: z.array(z.string().trim().min(1).max(60)).max(20).optional(), iusuario: z.string().trim().max(120).nullish(), iempresa: z.string().trim().max(40).nullish(), iapp: z.string().trim().max(40).nullish(), limite: z.number().int().min(1).max(50).optional() });

/** Zod de los filtros del listado. */
export const ZListarRag = z.strictObject({ tipo: z.string().trim().min(1).max(60).optional(), iusuario: z.string().trim().max(120).nullish(), iempresa: z.string().trim().max(40).nullish(), iapp: z.string().trim().max(40).nullish(), limite: z.number().int().min(1).max(500).optional() });

/** El nombre de la entidad en el motor de embeddings (la plural de la entidad del plugin). */
export const ENTIDAD_RAG = "rag/documentos";

/**
 * El prefijo de familia de un tipo (`usr.preferencia` → `usr`); null si el tipo no trae familia.
 */
export function familiaDe(tipo: string): string | null {
  const i = String(tipo ?? "").indexOf(".");
  return i > 0 ? String(tipo).slice(0, i) : null;
}

/**
 * Los tipos que pide un filtro: los exactos y las familias (un valor sin punto es una familia).
 */
export function tiposDelFiltro(tipos: string[] | undefined): { exactos: string[]; familias: string[] } {
  const exactos: string[] = [];
  const familias: string[] = [];
  for (const t of tipos ?? []) {
    const v = String(t).trim().toLowerCase();
    if (!v) continue;
    if (v.includes(".")) exactos.push(v);
    else familias.push(v);
  }
  return { exactos, familias };
}
