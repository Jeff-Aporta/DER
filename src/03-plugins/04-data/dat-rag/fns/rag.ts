/**
 * Catálogo de funciones (plugin `rag`) — la LÓGICA del plugin: el tipo con familia, los filtros de alcance y las
 * operaciones del índice (indexar, buscar, listar y olvidar). Sin base de datos propia ni HTTP: las operaciones trabajan
 * sobre el controller que les pasa el server (que lo cablea).
 *
 * - El tipo: `familia.clase`; el filtro acepta el tipo exacto o el prefijo de familia (`usr` trae `usr.preferencia`…).
 * - El alcance: aísla por dimensión (lo del usuario o lo compartido, lo de la empresa, lo de la app).
 * - Indexar: idempotente por (tipo, clave): volver a indexar lo ACTUALIZA.
 * - El id: lo genera el motor y es su número en BASE 36 (`1`, `2`… `z`, `10`…); es el que viaja por la URL
 *   (`DELETE rag/documento/{id}`) y el que indexa el motor de embeddings (texto).
 * - Buscar: primero lo que contiene la consulta y después lo que se parece (si el consumidor inyectó el motor).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/rag.md
 */
import type { z } from "zod";
import { NotFoundError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { zodMessage } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";
import type { SearchRag, ControllerRag, DocumentRag, IndexadoRag, ResultRag, ServiceEmbeddings } from "../schemas.ts";
import { RE_ID_RAG, ZSearchRag, ZIndexarRag, ZListRag } from "../schemas.ts";

/**
 * El prefijo de familia de un tipo (`usr.preferencia` → `usr`); null si el tipo no trae familia.
 */
export function familyOf(tipo: string): string | null {
  const i = String(tipo ?? "").indexOf(".");
  return i > 0 ? String(tipo).slice(0, i) : null;
}
/** @deprecated Renombrado a `familyOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const familiaDe = familyOf;


/**
 * Los tipos que pide un filtro: los exactos y las familias (un valor sin punto es una familia).
 */
export function tiposOfFilter(tipos: string[] | undefined): { exactos: string[]; familias: string[] } {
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
/** @deprecated Renombrado a `tiposOfFilter` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const tiposDelFiltro = tiposOfFilter;


/** Junta dos filtros sin pisarse (los `$or` de uno no se comen el `$or` del otro). */
export function junta(a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> {
  const parts = [a, b].filter((x) => Object.keys(x).length);
  if (!parts.length) return {};
  return parts.length === 1 ? parts[0]! : { $and: parts };
}

/** El filtro de alcance: lo del usuario (o lo compartido), lo de la empresa y lo de la app. */
export function filterAlcance(iusuario: string | null, iempresa: string | null, iapp: string | null): Record<string, unknown> {
  const parts: Record<string, unknown>[] = [];
  if (iusuario) parts.push({ $or: [{ iusuario }, { iusuario: { isNull: true } }] });
  if (iempresa) parts.push({ $or: [{ iempresa }, { iempresa: { isNull: true } }] });
  if (iapp) parts.push({ $or: [{ iapp }, { iapp: { isNull: true } }] });
  if (!parts.length) return {};
  return { $and: parts };
}
/** @deprecated Renombrado a `filterAlcance` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const filtroAlcance = filterAlcance;


/** El filtro de tipos: los exactos y las familias (un tipo sin punto es el prefijo de una familia). */
export function filterTipos(tipos: string[] | undefined): Record<string, unknown> {
  const { exactos, familias } = tiposOfFilter(tipos);
  if (!exactos.length && !familias.length) return {};
  const parts: Record<string, unknown>[] = [];
  if (exactos.length) parts.push({ tipo: { in: exactos } });
  for (const f of familias) parts.push({ tipo: { startsWith: `${f}.` } });
  return { $or: parts };
}
/** @deprecated Renombrado a `filterTipos` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const filtroTipos = filterTipos;


/** El documento de una fila. */
export function document(f: Record<string, unknown>): DocumentRag {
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
/** @deprecated Renombrado a `document` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const documento = document;


/** Valida con un Zod y lanza 400 con el detalle. */
function validado<T>(zod: z.ZodType<T>, v: unknown): T {
  const r = zod.safeParse(v);
  if (!r.success) throw new ValidationError(zodMessage(r.error));
  return r.data;
}

/**
 * El id de un documento tal como lo genera el motor: su número en BASE 36 (`1`, `2`… `z`, `10`…), en minúsculas.
 * Lo que no tiene ese formato no es un id (400).
 */
export function idOfRag(value: string): string {
  const id = String(value).trim().toLowerCase();
  if (!RE_ID_RAG.test(id)) throw new ValidationError("El id del documento no es valido");
  return id;
}
/** @deprecated Renombrado a `idOfRag` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const idDeRag = idOfRag;


/** Indexa un documento (o lo actualiza si ya hay uno con el mismo tipo y clave). */
export async function indexar(ctrl: ControllerRag, motor: ServiceEmbeddings | null, iempresa: string | null, input: unknown): Promise<IndexadoRag> {
  const d = validado(ZIndexarRag, input);
  const tipo = d.tipo.toLowerCase();
  const company = d.iempresa ?? iempresa;
  const existentes = await ctrl.query({ where: { tipo, clave: d.clave }, pageSize: 1 });
  const data = { tipo, clave: d.clave, titulo: d.titulo, texto: d.texto, iusuario: d.iusuario ?? null, iempresa: company, iapp: d.iapp ?? null };
  let id = "";
  let creado = true;
  let change = true;
  if (existentes.length) {
    const f = existentes[0]!;
    id = String(f["idrag"] ?? "");
    change = String(f["texto"] ?? "") !== d.texto;
    await ctrl.put({ ...f, ...data });
    creado = false;
  } else {
    const save = await ctrl.post({ ...data, fhcre: new Date().toISOString() });
    id = String(save["idrag"] ?? "");
  }
  await vectorizar(motor, ctrl.entidad, id, d.texto, change);
  return { id, tipo, clave: d.clave, titulo: d.titulo, creado };
}

/** Vectoriza el documento (y olvida el vector anterior si el texto cambió). */
async function vectorizar(motor: ServiceEmbeddings | null, entity: string, id: string, text: string, change: boolean): Promise<void> {
  if (!motor || !id) return;
  if (change && motor.olvidar) await motor.olvidar(entity, [id]);
  await motor.embeber({ items: [{ texto: text, entidad: entity, id, tipo: "documento" }] });
}

/** Los documentos que se parecen a la pregunta (por significado), si hay motor de embeddings. */
async function porSignificado(motor: ServiceEmbeddings | null, entity: string, q: string, limit: number): Promise<{ id: string; score: number }[]> {
  if (!motor) return [];
  const r = await motor.buscar({ q, entidades: [entity], limite: limit * 4 });
  return (r.resultados ?? []).map((x) => ({ id: String(x.id), score: Number(x.score ?? 0) }));
}

/** Busca los documentos que responden a la pregunta y devuelve su texto. */
export async function search(ctrl: ControllerRag, motor: ServiceEmbeddings | null, iempresa: string | null, limitDefault: number, input: unknown): Promise<SearchRag> {
  const d = validado(ZSearchRag, input);
  const limit = d.limite ?? limitDefault;
  const donde = junta(filterAlcance(d.iusuario ?? null, d.iempresa ?? iempresa, d.iapp ?? null), filterTipos(d.tipos));
  const textuales = await ctrl.query({ where: junta(donde, { $or: [{ titulo: { contains: d.q } }, { texto: { contains: d.q } }] }), orderBy: "-idrag", pageSize: limit });
  const vistos = new Map<string, ResultRag>();
  for (const f of textuales) {
    const doc = document(f);
    vistos.set(doc.id, { ...doc, score: 1, origen: "texto" });
  }
  const semanticos = await porSignificado(motor, ctrl.entidad, d.q, limit);
  if (semanticos.length) {
    const ids = semanticos.map((s) => s.id);
    const rows = await ctrl.query({ where: junta(donde, { idrag: { in: ids } }), pageSize: limit * 4 });
    const puntajes = new Map(semanticos.map((s) => [s.id, s.score]));
    for (const f of rows) {
      const doc = document(f);
      if (vistos.has(doc.id)) continue;
      vistos.set(doc.id, { ...doc, score: puntajes.get(doc.id) ?? 0, origen: "embedding" });
    }
  }
  return { q: d.q, semantica: semanticos.length > 0, resultados: [...vistos.values()].slice(0, limit) };
}
/** @deprecated Renombrado a `search` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const buscar = search;


/** Los documentos del consumidor (con los filtros pedidos). */
export async function listar(ctrl: ControllerRag, iempresa: string | null, filters: unknown): Promise<DocumentRag[]> {
  const d = validado(ZListRag, filters ?? {});
  const donde = junta(filterAlcance(d.iusuario ?? null, d.iempresa ?? iempresa, d.iapp ?? null), filterTipos(d.tipo ? [d.tipo] : undefined));
  const rows = await ctrl.query({ where: donde, orderBy: "-idrag", pageSize: d.limite ?? 100 });
  return rows.map((f) => document(f));
}

/** Olvida un documento (y lo saca del motor de embeddings). */
export async function olvidar(ctrl: ControllerRag, motor: ServiceEmbeddings | null, iempresa: string | null, id: string): Promise<{ id: string; olvidado: boolean }> {
  const key = idOfRag(id);
  const save = await ctrl.get({ idrag: key });
  if (!save) throw new NotFoundError("No existe ese documento");
  const visible = junta(filterAlcance(null, iempresa, null), { idrag: key });
  const alcance = await ctrl.query({ where: visible, pageSize: 1 });
  if (!alcance.length) throw new NotFoundError("No existe ese documento");
  await ctrl.delete({ idrag: key });
  if (motor?.olvidar) await motor.olvidar(ctrl.entidad, [key]);
  return { id: String(save["idrag"] ?? key), olvidado: true };
}
