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
import type { BusquedaRag, ControladorRag, DocumentoRag, IndexadoRag, ResultadoRag, ServicioEmbeddings } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/schemas.ts";
import { RE_ID_RAG, ZBuscarRag, ZIndexarRag, ZListarRag } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-rag/schemas.ts";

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

/** Junta dos filtros sin pisarse (los `$or` de uno no se comen el `$or` del otro). */
export function junta(a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> {
  const partes = [a, b].filter((x) => Object.keys(x).length);
  if (!partes.length) return {};
  return partes.length === 1 ? partes[0]! : { $and: partes };
}

/** El filtro de alcance: lo del usuario (o lo compartido), lo de la empresa y lo de la app. */
export function filtroAlcance(iusuario: string | null, iempresa: string | null, iapp: string | null): Record<string, unknown> {
  const partes: Record<string, unknown>[] = [];
  if (iusuario) partes.push({ $or: [{ iusuario }, { iusuario: { isNull: true } }] });
  if (iempresa) partes.push({ $or: [{ iempresa }, { iempresa: { isNull: true } }] });
  if (iapp) partes.push({ $or: [{ iapp }, { iapp: { isNull: true } }] });
  if (!partes.length) return {};
  return { $and: partes };
}

/** El filtro de tipos: los exactos y las familias (un tipo sin punto es el prefijo de una familia). */
export function filtroTipos(tipos: string[] | undefined): Record<string, unknown> {
  const { exactos, familias } = tiposDelFiltro(tipos);
  if (!exactos.length && !familias.length) return {};
  const partes: Record<string, unknown>[] = [];
  if (exactos.length) partes.push({ tipo: { in: exactos } });
  for (const f of familias) partes.push({ tipo: { startsWith: `${f}.` } });
  return { $or: partes };
}

/** El documento de una fila. */
export function documento(f: Record<string, unknown>): DocumentoRag {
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
export function idDeRag(valor: string): string {
  const id = String(valor).trim().toLowerCase();
  if (!RE_ID_RAG.test(id)) throw new ValidationError("El id del documento no es valido");
  return id;
}

/** Indexa un documento (o lo actualiza si ya hay uno con el mismo tipo y clave). */
export async function indexar(ctrl: ControladorRag, motor: ServicioEmbeddings | null, iempresa: string | null, input: unknown): Promise<IndexadoRag> {
  const d = validado(ZIndexarRag, input);
  const tipo = d.tipo.toLowerCase();
  const empresa = d.iempresa ?? iempresa;
  const existentes = await ctrl.query({ where: { tipo, clave: d.clave }, pageSize: 1 });
  const datos = { tipo, clave: d.clave, titulo: d.titulo, texto: d.texto, iusuario: d.iusuario ?? null, iempresa: empresa, iapp: d.iapp ?? null };
  let id = "";
  let creado = true;
  let cambio = true;
  if (existentes.length) {
    const f = existentes[0]!;
    id = String(f["idrag"] ?? "");
    cambio = String(f["texto"] ?? "") !== d.texto;
    await ctrl.put({ ...f, ...datos });
    creado = false;
  } else {
    const guardado = await ctrl.post({ ...datos, fhcre: new Date().toISOString() });
    id = String(guardado["idrag"] ?? "");
  }
  await vectorizar(motor, ctrl.entidad, id, d.texto, cambio);
  return { id, tipo, clave: d.clave, titulo: d.titulo, creado };
}

/** Vectoriza el documento (y olvida el vector anterior si el texto cambió). */
async function vectorizar(motor: ServicioEmbeddings | null, entidad: string, id: string, texto: string, cambio: boolean): Promise<void> {
  if (!motor || !id) return;
  if (cambio && motor.olvidar) await motor.olvidar(entidad, [id]);
  await motor.embeber({ items: [{ texto, entidad, id, tipo: "documento" }] });
}

/** Los documentos que se parecen a la pregunta (por significado), si hay motor de embeddings. */
async function porSignificado(motor: ServicioEmbeddings | null, entidad: string, q: string, limite: number): Promise<{ id: string; score: number }[]> {
  if (!motor) return [];
  const r = await motor.buscar({ q, entidades: [entidad], limite: limite * 4 });
  return (r.resultados ?? []).map((x) => ({ id: String(x.id), score: Number(x.score ?? 0) }));
}

/** Busca los documentos que responden a la pregunta y devuelve su texto. */
export async function buscar(ctrl: ControladorRag, motor: ServicioEmbeddings | null, iempresa: string | null, limiteDefecto: number, input: unknown): Promise<BusquedaRag> {
  const d = validado(ZBuscarRag, input);
  const limite = d.limite ?? limiteDefecto;
  const donde = junta(filtroAlcance(d.iusuario ?? null, d.iempresa ?? iempresa, d.iapp ?? null), filtroTipos(d.tipos));
  const textuales = await ctrl.query({ where: junta(donde, { $or: [{ titulo: { contains: d.q } }, { texto: { contains: d.q } }] }), orderBy: "-idrag", pageSize: limite });
  const vistos = new Map<string, ResultadoRag>();
  for (const f of textuales) {
    const doc = documento(f);
    vistos.set(doc.id, { ...doc, score: 1, origen: "texto" });
  }
  const semanticos = await porSignificado(motor, ctrl.entidad, d.q, limite);
  if (semanticos.length) {
    const ids = semanticos.map((s) => s.id);
    const filas = await ctrl.query({ where: junta(donde, { idrag: { in: ids } }), pageSize: limite * 4 });
    const puntajes = new Map(semanticos.map((s) => [s.id, s.score]));
    for (const f of filas) {
      const doc = documento(f);
      if (vistos.has(doc.id)) continue;
      vistos.set(doc.id, { ...doc, score: puntajes.get(doc.id) ?? 0, origen: "embedding" });
    }
  }
  return { q: d.q, semantica: semanticos.length > 0, resultados: [...vistos.values()].slice(0, limite) };
}

/** Los documentos del consumidor (con los filtros pedidos). */
export async function listar(ctrl: ControladorRag, iempresa: string | null, filtros: unknown): Promise<DocumentoRag[]> {
  const d = validado(ZListarRag, filtros ?? {});
  const donde = junta(filtroAlcance(d.iusuario ?? null, d.iempresa ?? iempresa, d.iapp ?? null), filtroTipos(d.tipo ? [d.tipo] : undefined));
  const filas = await ctrl.query({ where: donde, orderBy: "-idrag", pageSize: d.limite ?? 100 });
  return filas.map((f) => documento(f));
}

/** Olvida un documento (y lo saca del motor de embeddings). */
export async function olvidar(ctrl: ControladorRag, motor: ServicioEmbeddings | null, iempresa: string | null, id: string): Promise<{ id: string; olvidado: boolean }> {
  const clave = idDeRag(id);
  const guardado = await ctrl.get({ idrag: clave });
  if (!guardado) throw new NotFoundError("No existe ese documento");
  const visible = junta(filtroAlcance(null, iempresa, null), { idrag: clave });
  const alcance = await ctrl.query({ where: visible, pageSize: 1 });
  if (!alcance.length) throw new NotFoundError("No existe ese documento");
  await ctrl.delete({ idrag: clave });
  if (motor?.olvidar) await motor.olvidar(ctrl.entidad, [clave]);
  return { id: String(guardado["idrag"] ?? clave), olvidado: true };
}
