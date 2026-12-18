/**
 * Operaciones de la caché: proyección guardada, embeber con caché por huella, búsqueda (exacta primero, luego embeddings),
 * estadísticas y alimentación por cursor. Todo corre contra la base PROPIA de embeddings (`connection.ts`), no contra la principal. Todas las escrituras van troceadas: D1 admite 100 parámetros por sentencia, no tiene
 * transacciones y una escritura perdida de un contador no invalida el vector servido.
 * Una fila por referencia: dos registros con el mismo texto comparten huella y el modelo solo se llama una vez, pero cada uno tiene
 * su fila, así una regla por entidad borra exactamente lo suyo.
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/embeddings.md
 */
import { sql } from "kysely";
import { HttpError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { Raw, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { kyselyOf } from "./connection.ts";
import { controllerEn } from "./rules.ts";
import type { FeedingConfig, ProgressFeed, SearchInput, SearchCfg, SearchResult, KeyCounter, DeltaCounter, DocumentIndex, EmbeberResult, EmbeddingsConfig, StatisticsGroup, Statistics, IndexEmbeddings, ItemEmbeber, ItemResolved, ModeloCfg, ProviderEmbeddings, Projection, ResultSearch, TipoReference } from "../schemas.ts";
import { VERSION_PROJECTION } from "../schemas.ts";
import { coseno, encode, decode, fingerprintOf, normalizeText, project } from "./vectors.ts";

/** Elementos por sentencia: deja margen a los filtros fijos dentro del límite de 100 parámetros de D1. */
const TROZO = 80;
/** Columnas de una fila nueva de la caché. */
const COLUMNS = ["huella", "modelo", "dims", "iproyeccion", "tipo", "entidad", "id", "vector", "bytes", "hits", "fultimohit", "fcreado"];
/** Filas por INSERT (columnas × filas ≤ 100 parámetros). */
const ROWS_INSERT = 8;
/** Máximo de caracteres por texto si el modelo no lo define. */
const MAX_TEXT = 8000;

/** Configuración tipada del plugin. */
export function cfgDe(p: ServerPlugin): EmbeddingsConfig { return p.cfg as EmbeddingsConfig; }

/** Controller de la caché. */
export function cacheOf(p: ServerPlugin): ServerController<any> { return p.controllers["cache"]!; }
/** @deprecated Renombrado a `cacheOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const cacheDe = cacheOf;


/** Parte una lista en trozos. */
export function trozos<T>(list: T[], n: number = TROZO): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
  return out;
}

/** Clave del modelo pedido (por clave de cfg o por id del proveedor), o el defecto. */
export function modelKey(p: ServerPlugin, pedido?: string): string {
  const c = cfgDe(p);
  const defecto = c.modeloDefecto ?? Object.keys(c.modelos)[0]!;
  if (!pedido) return defecto;
  if (c.modelos[pedido]) return pedido;
  const key = Object.entries(c.modelos).find(([, m]) => m.id === pedido)?.[0];
  if (!key) throw new ValidationError(`Modelo desconocido: ${pedido}`);
  return key;
}

/** Proyección que describe la configuración de un modelo (determinista: mismo id en todo isolate). */
async function projectionOfCfg(m: ModeloCfg): Promise<Projection> {
  const r = m.reduccion;
  const method = r ? r.metodo ?? "aleatoria" : "ninguna";
  const dims = method === "ninguna" ? m.dims : r!.dims!;
  const decimales = r?.decimales ?? null;
  const semilla = method === "aleatoria" ? r?.semilla ?? 20261031 : 0;
  const iproyeccion = (await fingerprintOf(JSON.stringify([VERSION_PROJECTION, m.id, m.dims, dims, decimales, method, semilla]))).slice(0, 40);
  return { iproyeccion, modelo: m.id, dimsorigen: m.dims, dims, decimales, metodo: method, semilla, version: VERSION_PROJECTION };
}

/** Proyección vigente del modelo: la de la tabla (la crea la primera vez). Se memoiza por isolate. */
export async function currentProjection(p: ServerPlugin, key: string): Promise<Projection> {
  const memo = (p.state["proyecciones"] ??= {}) as Record<string, Projection>;
  if (memo[key]) return memo[key];
  const ctrl = p.controllers["proyecciones"]!;
  const deseada = await projectionOfCfg(cfgDe(p).modelos[key]!);
  const pojo = ctrl.pojo({ ...deseada, fcreado: new Date() });
  let row = await ctrl.get(pojo.pkOnly(), { include: {} });
  if (!row) row = await ctrl.post(pojo).catch(() => ctrl.get(pojo.pkOnly(), { include: {} }));
  if (!row) throw new Error(`No se pudo guardar la proyección de ${deseada.modelo}`);
  const j = row.toJSON() as Record<string, unknown>;
  const guardada: Projection = { iproyeccion: String(j["iproyeccion"]), modelo: String(j["modelo"]), dimsorigen: Number(j["dimsorigen"]), dims: Number(j["dims"]), decimales: j["decimales"] === null || j["decimales"] === undefined ? null : Number(j["decimales"]), metodo: j["metodo"] as Projection["metodo"], semilla: Number(j["semilla"]), version: Number(j["version"]) };
  memo[key] = guardada;
  return guardada;
}

/** Proyecciones vigentes de todos los modelos configurados. */
export async function currentProjections(p: ServerPlugin): Promise<Projection[]> {
  const out: Projection[] = [];
  for (const key of Object.keys(cfgDe(p).modelos)) out.push(await currentProjection(p, key));
  return out;
}

/** Suma a `embeddings_contadores`: UPDATE y, si no existía la fila, INSERT. */
export async function addCounter(p: ServerPlugin, key: KeyCounter, d: DeltaCounter): Promise<void> {
  const ctrl = p.controllers["contadores"]!;
  const ahora = ctrl.toDb("factualizado", new Date());
  const col = (f: string) => ctrl.col(null, f);
  const donde = sql`${col("modelo")} = ${key.modelo} and ${col("dims")} = ${key.dims} and ${col("tipo")} = ${key.tipo} and ${col("entidad")} = ${key.entidad}`;
  const r = await sql`update ${sql.table(ctrl.table)} set ${col("hits")} = ${col("hits")} + ${d.hits}, ${col("misses")} = ${col("misses")} + ${d.misses}, ${col("purgadas")} = ${col("purgadas")} + ${d.purgadas}, ${col("factualizado")} = ${ahora} where ${donde}`.execute(kyselyOf(p));
  if (Number(r.numAffectedRows ?? 0) > 0) return;
  await ctrl.post(ctrl.pojo({ ...key, ...d, factualizado: new Date() })).catch(() => null);
}
/** @deprecated Renombrado a `addCounter` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const sumarContador = addCounter;


/** Proveedor del modelo; 503 si no se inyectó. */
function providerOf(p: ServerPlugin, m: ModeloCfg): ProviderEmbeddings {
  const s = p.services?.[m.proveedor] as ProviderEmbeddings | undefined;
  if (!s) throw new HttpError(503, `Proveedor de embeddings no disponible: ${m.proveedor}`);
  return s;
}

/** Normaliza entradas a referencias con huella. Un `id` hace documento; sin `entidad` es consulta suelta. */
async function resolveItems(p: ServerPlugin, entradas: (string | ItemEmbeber)[], m: ModeloCfg): Promise<ItemResolved[]> {
  const minusculas = cfgDe(p).normalizacion?.minusculas ?? true;
  const tope = m.maxTexto ?? MAX_TEXT;
  const out: ItemResolved[] = [];
  for (const e of entradas) {
    const item: ItemEmbeber = typeof e === "string" ? { texto: e } : e;
    const text = normalizeText(item.texto, minusculas).slice(0, tope);
    if (!text) throw new ValidationError("Texto vacío");
    const id = item.id === undefined ? "" : String(item.id);
    const tipo: TipoReference = item.tipo ?? (id ? "documento" : "consulta");
    if (tipo === "documento" && (!id || !item.entidad)) throw new ValidationError("Un documento requiere entidad e id");
    if (tipo === "consulta" && id) throw new ValidationError("Una consulta no lleva id");
    out.push({ texto: text, huella: await fingerprintOf(text), tipo, entidad: item.entidad ?? "*", id });
  }
  return out;
}

const llaveRef = (i: { huella: string; tipo: string; entidad: string; id: string }): string => `${i.huella}|${i.tipo}|${i.entidad}|${i.id}`;

/** Filtro por modelo y proyección (también fija las dimensiones). */
function ofProjection(cache: ServerController<any>, pr: Projection): Raw {
  return sql`${cache.col("c", "modelo")} = ${pr.modelo} and ${cache.col("c", "dims")} = ${pr.dims} and ${cache.col("c", "iproyeccion")} = ${pr.iproyeccion}`;
}

/** Vector guardado por huella: la primera fila de cada huella pedida. */
async function readPorHuella(p: ServerPlugin, pr: Projection, huellas: string[]): Promise<Map<string, string>> {
  const cache = cacheOf(p);
  const table = sql.table(cache.table);
  const col = (f: string) => cache.col("c", f);
  const ids: number[] = [];
  for (const t of trozos(huellas)) {
    const r = await sql<{ icache: number }>`select min(${col("icache")}) as ${sql.id("icache")} from ${table} as c where ${col("huella")} in (${sql.join(t)}) and ${ofProjection(cache, pr)} group by ${col("huella")}`.execute(kyselyOf(p));
    ids.push(...r.rows.map((f) => Number(f.icache)));
  }
  const out = new Map<string, string>();
  for (const t of trozos(ids)) {
    const r = await sql<{ huella: string; vector: string }>`select ${col("huella")} as ${sql.id("huella")}, ${col("vector")} as ${sql.id("vector")} from ${table} as c where ${col("icache")} in (${sql.join(t)})`.execute(kyselyOf(p));
    for (const f of r.rows) out.set(f.huella, f.vector);
  }
  return out;
}

/** Filas que ya existen para estas referencias: llave → icache. */
async function readReferences(p: ServerPlugin, pr: Projection, items: ItemResolved[]): Promise<Map<string, number>> {
  const cache = cacheOf(p);
  const col = (f: string) => cache.col("c", f);
  const out = new Map<string, number>();
  const groups = Map.groupBy(items, (i) => `${i.tipo}|${i.entidad}`);
  for (const grupo of groups.values()) {
    for (const t of trozos(grupo, 40)) {
      const r = await sql<{ icache: number; huella: string; id: string }>`select ${col("icache")} as ${sql.id("icache")}, ${col("huella")} as ${sql.id("huella")}, ${col("id")} as ${sql.id("id")} from ${sql.table(cache.table)} as c where ${col("tipo")} = ${t[0]!.tipo} and ${col("entidad")} = ${t[0]!.entidad} and ${col("huella")} in (${sql.join(t.map((i) => i.huella))}) and ${col("id")} in (${sql.join(t.map((i) => i.id))}) and ${ofProjection(cache, pr)}`.execute(kyselyOf(p));
      for (const f of r.rows) out.set(llaveRef({ huella: f.huella, tipo: t[0]!.tipo, entidad: t[0]!.entidad, id: f.id }), Number(f.icache));
    }
  }
  return out;
}

/** INSERT sin fallar si otro request ganó la misma referencia (la caché admite carreras). */
function insertarRows(cache: ServerController<any>, rows: unknown[][]): Raw {
  const motor = cache.engine.name;
  const verb = motor === "mysql" ? sql`insert ignore into` : sql`insert into`;
  const cols = sql.join(COLUMNS.map((c) => cache.col(null, c)));
  const values = sql.join(rows.map((f) => sql`(${sql.join(f)})`));
  const conflict = motor === "sqlite" || motor === "pg" ? sql`on conflict do nothing` : sql``;
  return sql`${verb} ${sql.table(cache.table)} (${cols}) values ${values} ${conflict}`;
}

/** Vectores de los textos que nadie tiene, por lotes del modelo. */
async function callModelo(p: ServerPlugin, m: ModeloCfg, pr: Projection, textos: Map<string, string>): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!textos.size) return out;
  const provider = providerOf(p, m);
  for (const batch of trozos([...textos.entries()], m.lote ?? 32)) {
    const crudos = await provider.embeber(batch.map(([, t]) => t), m.id);
    if (crudos.length !== batch.length) throw new HttpError(502, "El proveedor devolvió otro número de vectores");
    batch.forEach(([huella], i) => {
      const crudo = crudos[i]!;
      if (crudo.length !== m.dims) throw new HttpError(502, `El proveedor devolvió ${crudo.length} dimensiones (se esperaban ${m.dims})`);
      out.set(huella, encode(project(crudo, pr), pr.decimales));
    });
  }
  return out;
}

/** Vectores proyectados de unos textos SIN pasar por la caché (perfil de usuario): llama al proveedor y los proyecta igual. */
export async function embeberDirect(p: ServerPlugin, textos: string[], modelo?: string): Promise<{ modelo: string; dims: number; iproyeccion: string; vectores: number[][] }> {
  const key = modelKey(p, modelo);
  const m = cfgDe(p).modelos[key]!;
  const pr = await currentProjection(p, key);
  const provider = providerOf(p, m);
  const vectores: number[][] = [];
  for (const batch of trozos(textos, m.lote ?? 32)) {
    const crudos = await provider.embeber(batch, m.id);
    if (crudos.length !== batch.length) throw new HttpError(502, "El proveedor devolvió otro número de vectores");
    for (const crudo of crudos) {
      if (crudo.length !== m.dims) throw new HttpError(502, `El proveedor devolvió ${crudo.length} dimensiones (se esperaban ${m.dims})`);
      vectores.push(project(crudo, pr));
    }
  }
  return { modelo: pr.modelo, dims: pr.dims, iproyeccion: pr.iproyeccion, vectores };
}
/** @deprecated Renombrado a `embeberDirect` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const embeberDirecto = embeberDirect;


/**
 * Embeber con caché: un hit incrementa y devuelve sin llamar al modelo. Una referencia nueva de un texto conocido copia el vector
 * (cuenta hit). Una referencia documento con otro texto pierde su fila anterior.
 */
export async function embeberConCache(p: ServerPlugin, entradas: (string | ItemEmbeber)[], modelo?: string): Promise<EmbeberResult> {
  const key = modelKey(p, modelo);
  const m = cfgDe(p).modelos[key]!;
  const pr = await currentProjection(p, key);
  const cache = cacheOf(p);
  const items = await resolveItems(p, entradas, m);
  const unicos = [...new Map(items.map((i) => [llaveRef(i), i])).values()];
  const guardados = await readPorHuella(p, pr, [...new Set(items.map((i) => i.huella))]);
  const existentes = await readReferences(p, pr, unicos);
  const faltan = new Map(unicos.filter((i) => !guardados.has(i.huella)).map((i) => [i.huella, i.texto]));
  const nuevos = await callModelo(p, m, pr, faltan);
  const ahora = new Date();
  const repetir = new Set<number>();
  const rows: unknown[][] = [];
  const deltas = new Map<string, DeltaCounter & KeyCounter>();
  const pending = new Set(faltan.keys());
  for (const i of unicos) {
    const vector = guardados.get(i.huella) ?? nuevos.get(i.huella)!;
    const yaThis = existentes.get(llaveRef(i));
    const esMiss = pending.delete(i.huella);
    const d = deltas.get(`${i.tipo}|${i.entidad}`) ?? { modelo: pr.modelo, dims: pr.dims, tipo: i.tipo, entidad: i.entidad, hits: 0, misses: 0, purgadas: 0 };
    deltas.set(`${i.tipo}|${i.entidad}`, d);
    if (esMiss) d.misses++;
    else d.hits++;
    if (yaThis !== undefined) repetir.add(yaThis);
    else rows.push([i.huella, pr.modelo, pr.dims, pr.iproyeccion, i.tipo, i.entidad, i.id, vector, vector.length, esMiss ? 0 : 1, esMiss ? null : cache.toDb("fultimohit", ahora), cache.toDb("fcreado", ahora)]);
  }
  await withdrawTextPrevious(p, unicos.filter((i) => i.tipo === "documento" && !existentes.has(llaveRef(i))), pr);
  for (const t of trozos(rows, ROWS_INSERT)) await insertarRows(cache, t).execute(kyselyOf(p));
  const col = (f: string) => cache.col(null, f);
  for (const t of trozos([...repetir])) await sql`update ${sql.table(cache.table)} set ${col("hits")} = ${col("hits")} + 1, ${col("fultimohit")} = ${cache.toDb("fultimohit", ahora)} where ${col("icache")} in (${sql.join(t)})`.execute(kyselyOf(p));
  for (const d of deltas.values()) await addCounter(p, { modelo: d.modelo, dims: d.dims, tipo: d.tipo, entidad: d.entidad }, { hits: d.hits, misses: d.misses, purgadas: 0 });
  const vectores = items.map((i) => decode(guardados.get(i.huella) ?? nuevos.get(i.huella)!, pr.decimales));
  const hits = [...deltas.values()].reduce((n, d) => n + d.hits, 0);
  const misses = [...deltas.values()].reduce((n, d) => n + d.misses, 0);
  return { modelo: pr.modelo, dims: pr.dims, iproyeccion: pr.iproyeccion, vectores, hits, misses };
}

/** Un documento cuyo texto cambió deja de servir con la huella anterior. */
async function withdrawTextPrevious(p: ServerPlugin, items: ItemResolved[], pr: Projection): Promise<void> {
  const cache = cacheOf(p);
  const col = (f: string) => cache.col(null, f);
  for (const grupo of Map.groupBy(items, (i) => i.entidad).values()) {
    for (const t of trozos(grupo)) await sql`delete from ${sql.table(cache.table)} where ${col("tipo")} = ${"documento"} and ${col("entidad")} = ${t[0]!.entidad} and ${col("modelo")} = ${pr.modelo} and ${col("id")} in (${sql.join(t.map((i) => i.id))})`.execute(kyselyOf(p));
  }
}

/** Indexa documentos: embebe con caché y, si hay índice externo con `subir`, los sube. */
export async function indexarDocuments(p: ServerPlugin, docs: (ItemEmbeber & { metadata?: Record<string, unknown> | undefined })[], modelo?: string): Promise<EmbeberResult> {
  // las props opcionales sin valor NO se escriben (con `exactOptionalPropertyTypes` no admiten `undefined`).
  const r = await embeberConCache(p, docs.map(({ texto: text, entidad: entity, id }) => ({ texto: text, ...(entity === undefined ? {} : { entidad: entity }), ...(id === undefined ? {} : { id }), tipo: "documento" as const })), modelo);
  const index = indexOf(p);
  if (index?.subir && docs.length) await index.subir(docs.map((d, i): DocumentIndex => ({ entidad: d.entidad!, id: String(d.id), vector: r.vectores[i]!, metadata: d.metadata })));
  return r;
}
/** @deprecated Renombrado a `indexarDocuments` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const indexarDocumentos = indexarDocuments;


/** Olvida referencias: borra sus filas y las saca del índice externo. */
export async function olvidarDocuments(p: ServerPlugin, entity: string, ids: (string | number)[]): Promise<number> {
  const cache = cacheOf(p);
  const col = (f: string) => cache.col(null, f);
  let deleted = 0;
  for (const t of trozos(ids.map(String))) {
    const r = await sql`delete from ${sql.table(cache.table)} where ${col("tipo")} = ${"documento"} and ${col("entidad")} = ${entity} and ${col("id")} in (${sql.join(t)})`.execute(kyselyOf(p));
    deleted += Number(r.numAffectedRows ?? 0);
  }
  const index = indexOf(p);
  if (index?.borrar && ids.length) await index.borrar(ids.map((id) => ({ entidad: entity, id: String(id) })));
  return deleted;
}
/** @deprecated Renombrado a `olvidarDocuments` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const olvidarDocumentos = olvidarDocuments;


/** Índice externo configurado, o null (búsqueda local). Sus `dims` deben coincidir con la proyección del modelo por defecto. */
function indexOf(p: ServerPlugin): IndexEmbeddings | null {
  const name = cfgDe(p).busqueda?.indice;
  return name ? (p.services?.[name] as IndexEmbeddings | undefined) ?? null : null;
}

/** Coseno sobre los documentos de la caché: sirve sin Vectorize y compatible con D1, acotado por `maxCandidatos`. */
async function searchLocal(p: ServerPlugin, pr: Projection, vector: number[], entities: string[] | null, b: SearchCfg): Promise<ResultSearch[]> {
  const cache = cacheOf(p);
  const col = (f: string) => cache.col("c", f);
  const filter = entities ? sql`and ${col("entidad")} in (${sql.join(entities)})` : sql``;
  const page = cache.engine.page(b.maxCandidatos ?? 2000, undefined) ?? sql``;
  const r = await sql<{ entidad: string; id: string; vector: string }>`select ${col("entidad")} as ${sql.id("entidad")}, ${col("id")} as ${sql.id("id")}, ${col("vector")} as ${sql.id("vector")} from ${sql.table(cache.table)} as c where ${col("tipo")} = ${"documento"} and ${ofProjection(cache, pr)} ${filter} order by ${col("icache")} desc ${page}`.execute(kyselyOf(p));
  return r.rows.map((f) => ({ entidad: f.entidad, id: f.id, score: coseno(vector, decode(f.vector, pr.decimales)), origen: "embedding" as const }));
}

/** Pk única de una entidad para cruzar resultados. */
function pkOf(ctrl: ServerController<any>): string {
  const pk = ctrl.entity.meta.pks[0];
  if (!pk || ctrl.entity.meta.pks.length !== 1) throw new ValidationError(`"${ctrl.entity.pluralPath.join("/")}" no tiene pk simple`);
  return pk;
}

/** Valor de pk con el tipo de la columna. */
function valuePk(ctrl: ServerController<any>, id: string): string | number {
  const tipo = ctrl.entity.meta.columns[pkOf(ctrl)]!.type;
  return tipo === "int" || tipo === "bigint" ? Number(id) : id;
}

/** Coincidencias de texto por las columnas declaradas: igualdad sin mayúsculas = exacta; contenida = contiene. */
async function coincidenciasExactas(p: ServerPlugin, q: string, entities: string[] | null, i: SearchInput, limit: number): Promise<ResultSearch[]> {
  const out: ResultSearch[] = [];
  const buscado = q.toLocaleLowerCase();
  for (const [entity, columns] of Object.entries(cfgDe(p).busqueda?.exactas ?? {})) {
    if (entities && !entities.includes(entity)) continue;
    const ctrl = controllerEn(p.db, entity);
    if (!ctrl) throw new ValidationError(`busqueda.exactas: entidad desconocida "${entity}"`);
    const pk = pkOf(ctrl);
    const filter = i.filtros?.[entity];
    const where = { $and: [...(filter ? [filter] : []), { $or: columns.map((c) => ({ [c]: { contains: q } })) }] };
    const rows = await ctrl.query({ where, pageSize: limit * 2, include: {} });
    for (const f of rows) {
      const j = f.toJSON() as Record<string, unknown>;
      const exacta = columns.some((c) => String(j[c] ?? "").toLocaleLowerCase() === buscado);
      out.push({ entidad: entity, id: String(j[pk]), score: 1, origen: exacta ? "exacta" : "contiene" });
    }
  }
  return out;
}

/** Documentos cuyo texto completo es exactamente la consulta (misma huella). */
async function coincidenciasHuella(p: ServerPlugin, huella: string, pr: Projection, entities: string[] | null): Promise<ResultSearch[]> {
  const cache = cacheOf(p);
  const col = (f: string) => cache.col("c", f);
  const filter = entities ? sql`and ${col("entidad")} in (${sql.join(entities)})` : sql``;
  const r = await sql<{ entidad: string; id: string }>`select ${col("entidad")} as ${sql.id("entidad")}, ${col("id")} as ${sql.id("id")} from ${sql.table(cache.table)} as c where ${col("tipo")} = ${"documento"} and ${col("huella")} = ${huella} and ${ofProjection(cache, pr)} ${filter}`.execute(kyselyOf(p));
  return r.rows.map((f) => ({ entidad: f.entidad, id: f.id, score: 1, origen: "exacta" as const }));
}

/** Aplica `filtros` por entidad a resultados que no pasaron por la entidad (huella y embeddings): sin esto se saltaría el filtro de un inquilino. */
async function applyFilters(p: ServerPlugin, results: ResultSearch[], filters: SearchInput["filtros"]): Promise<ResultSearch[]> {
  if (!filters) return results;
  const permitidos = new Set<string>();
  for (const [entity, grupo] of Map.groupBy(results, (r) => r.entidad)) {
    const filter = filters[entity];
    if (!filter) {
      for (const r of grupo) permitidos.add(`${entity}:${r.id}`);
      continue;
    }
    const ctrl = controllerEn(p.db, entity);
    if (!ctrl) continue;
    const pk = pkOf(ctrl);
    for (const t of trozos(grupo)) {
      const rows = await ctrl.query({ where: { $and: [filter, { [pk]: { in: t.map((r) => valuePk(ctrl, r.id)) } }] }, pageSize: t.length, include: {} });
      for (const f of rows) permitidos.add(`${entity}:${String((f.toJSON() as Record<string, unknown>)[pk])}`);
    }
  }
  return results.filter((r) => permitidos.has(`${r.entidad}:${r.id}`));
}

const RANGO: Record<ResultSearch["origen"], number> = { exacta: 0, contiene: 1, embedding: 2 };

/** Búsqueda: exacta primero (columnas y huella), luego contenida y al final embeddings. Sin proveedor degrada a texto. */
export async function searchConPriority(p: ServerPlugin, i: SearchInput): Promise<SearchResult> {
  const b = cfgDe(p).busqueda ?? {};
  const limit = i.limite ?? b.limite ?? 10;
  const entities = i.entidades ?? null;
  const key = modelKey(p, i.modelo);
  const m = cfgDe(p).modelos[key]!;
  const pr = await currentProjection(p, key);
  const [item] = await resolveItems(p, [i.q], m);
  const candidatos = await coincidenciasExactas(p, i.q, entities, i, limit);
  candidatos.push(...(await coincidenciasHuella(p, item!.huella, pr, entities)));
  const available = !!p.services?.[m.proveedor] || (await readPorHuella(p, pr, [item!.huella])).size > 0;
  if (available) {
    const entity = entities?.length === 1 ? entities[0]! : "*";
    const r = await embeberConCache(p, [{ texto: i.q, entidad: entity, tipo: "consulta" }], key);
    const index = indexOf(p);
    if (index?.dims !== undefined && index.dims !== pr.dims) throw new HttpError(500, `El índice tiene ${index.dims} dimensiones y la proyección ${pr.dims}`);
    const hallados = index ? (await index.buscar(r.vectores[0]!, { topK: limit * 4, entidades: entities, filtro: i.filtroIndice })).map((c) => ({ ...c, origen: "embedding" as const })) : await searchLocal(p, pr, r.vectores[0]!, entities, b);
    const minScore = b.minScore ?? 0;
    candidatos.push(...hallados.filter((c) => c.score >= minScore).sort((x, y) => y.score - x.score).slice(0, limit * 4));
  }
  const filtrados = await applyFilters(p, candidatos, i.filtros);
  const mejor = new Map<string, ResultSearch>();
  for (const r of filtrados) {
    const k = `${r.entidad}:${r.id}`;
    const previo = mejor.get(k);
    if (!previo || RANGO[r.origen] < RANGO[previo.origen]) mejor.set(k, r);
  }
  const results = [...mejor.values()].sort((x, y) => RANGO[x.origen] - RANGO[y.origen] || y.score - x.score).slice(0, limit);
  return { q: i.q, semantica: available, resultados: results };
}
/** @deprecated Renombrado a `searchConPriority` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const buscarConPrioridad = searchConPriority;


/** Grupo de estadística desde números crudos. */
function grupo(rows: number, bytes: number, hits: number, misses: number, purgadas: number): StatisticsGroup {
  return { filas: rows, bytes, hits, misses, purgadas, tasa: hits + misses ? hits / (hits + misses) : 0 };
}

/** Estadísticas: tamaño actual por modelo y referencia, hits y misses acumulados de los contadores. */
export async function statistics(p: ServerPlugin): Promise<Statistics> {
  const cache = cacheOf(p);
  const cont = p.controllers["contadores"]!;
  const c = (f: string) => cache.col("c", f);
  const n = (f: string) => cont.col("n", f);
  const tam = await sql<{ modelo: string; dims: number; tipo: string; entidad: string; filas: number; bytes: number }>`select ${c("modelo")} as ${sql.id("modelo")}, ${c("dims")} as ${sql.id("dims")}, ${c("tipo")} as ${sql.id("tipo")}, ${c("entidad")} as ${sql.id("entidad")}, count(*) as ${sql.id("filas")}, sum(${c("bytes")}) as ${sql.id("bytes")} from ${sql.table(cache.table)} as c group by ${c("modelo")}, ${c("dims")}, ${c("tipo")}, ${c("entidad")}`.execute(kyselyOf(p));
  const acu = await sql<{ modelo: string; dims: number; tipo: string; entidad: string; hits: number; misses: number; purgadas: number }>`select ${n("modelo")} as ${sql.id("modelo")}, ${n("dims")} as ${sql.id("dims")}, ${n("tipo")} as ${sql.id("tipo")}, ${n("entidad")} as ${sql.id("entidad")}, ${n("hits")} as ${sql.id("hits")}, ${n("misses")} as ${sql.id("misses")}, ${n("purgadas")} as ${sql.id("purgadas")} from ${sql.table(cont.table)} as n`.execute(kyselyOf(p));
  const modelos = new Map<string, [string, number, number[]]>();
  const refs = new Map<string, [string, string, number[]]>();
  const add = (m: string, dims: number, tipo: string, entity: string, v: number[]) => {
    const kM = `${m}|${dims}`;
    const kR = `${tipo}|${entity}`;
    const eM = modelos.get(kM) ?? [m, Number(dims), [0, 0, 0, 0, 0]];
    const eR = refs.get(kR) ?? [tipo, entity, [0, 0, 0, 0, 0]];
    v.forEach((x, i) => {
      eM[2][i]! += x;
      eR[2][i]! += x;
    });
    modelos.set(kM, eM);
    refs.set(kR, eR);
  };
  for (const f of tam.rows) add(f.modelo, f.dims, f.tipo, f.entidad, [Number(f.filas), Number(f.bytes ?? 0), 0, 0, 0]);
  for (const f of acu.rows) add(f.modelo, f.dims, f.tipo, f.entidad, [0, 0, Number(f.hits), Number(f.misses), Number(f.purgadas)]);
  const total = [0, 0, 0, 0, 0];
  for (const [, , v] of modelos.values()) v.forEach((x, i) => (total[i]! += x));
  const create = (v: number[]) => grupo(v[0]!, v[1]!, v[2]!, v[3]!, v[4]!);
  return { total: create(total), porModelo: [...modelos.values()].map(([modelo, dims, v]) => ({ modelo, dims, ...create(v) })), porReferencia: [...refs.values()].map(([tipo, entity, v]) => ({ tipo, entidad: entity, ...create(v) })) };
}
/** @deprecated Renombrado a `statistics` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const estadisticas = statistics;


/** Texto de un registro según su alimentación: `Etiqueta: valor` de las columnas con contenido. */
function textOf(row: Record<string, unknown>, a: FeedingConfig): string {
  const parts: string[] = [];
  for (const c of a.columnas) {
    const v = row[c];
    if (v === null || v === undefined || String(v).trim() === "") continue;
    parts.push(a.etiquetas?.[c] ? `${a.etiquetas[c]}: ${String(v)}` : String(v));
  }
  return parts.join(". ");
}

/** Una tanda de una entidad desde su cursor guardado; el cursor no retrocede: lo editado se reindexa con `indexar`. */
export async function feedEntity(p: ServerPlugin, entity: string, batch: number | undefined, reiniciar: boolean | undefined): Promise<ProgressFeed> {
  const a = cfgDe(p).alimentacion?.[entity];
  if (!a) throw new ValidationError(`Sin alimentación configurada para "${entity}"`);
  const ctrl = controllerEn(p.db, entity);
  if (!ctrl) throw new ValidationError(`Entidad desconocida "${entity}"`);
  const pk = pkOf(ctrl);
  const cursores = p.controllers["cursores"]!;
  const llave = cursores.pojo({ entidad: entity });
  const save = reiniciar ? null : await cursores.get(llave.pkOnly(), { include: {} });
  const cursor = save ? (save.toJSON() as Record<string, unknown>)["cursor"] as string | null : null;
  const tam = batch ?? a.lote ?? 50;
  const where = { $and: [...(a.donde ? [a.donde] : []), ...(cursor === null ? [] : [{ [pk]: { gt: valuePk(ctrl, cursor) } }])] };
  const rows = await ctrl.query({ where, orderBy: pk, pageSize: tam, include: {} });
  const docs = rows.map((f) => f.toJSON() as Record<string, unknown>).map((j) => ({ id: String(j[pk]), texto: textOf(j, a) }));
  const conText = docs.filter((d) => d.texto);
  const r = conText.length ? await indexarDocuments(p, conText.map((d) => ({ texto: d.texto, entidad: entity, id: d.id }))) : { hits: 0, misses: 0 };
  const siguiente = docs.at(-1)?.id ?? cursor;
  const row = cursores.pojo({ entidad: entity, cursor: siguiente, factualizado: new Date() });
  if (await cursores.get(llave.pkOnly(), { include: {} })) await cursores.put(row);
  else await cursores.post(row);
  return { entidad: entity, procesados: docs.length, hits: r.hits, misses: r.misses, cursor: siguiente, terminado: rows.length < tam };
}
/** @deprecated Renombrado a `feedEntity` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const alimentarEntidad = feedEntity;


/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `modelKey` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const keyModelo = modelKey
/** @deprecated Renombrado a `keyModelo` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const claveModelo = keyModelo;
;
/** @deprecated Renombrado a `currentProjection` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const projectionCurrent = currentProjection
/** @deprecated Renombrado a `projectionCurrent` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const proyeccionVigente = projectionCurrent;
;
/** @deprecated Renombrado a `currentProjections` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const projectionsCurrent = currentProjections
/** @deprecated Renombrado a `projectionsCurrent` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const proyeccionesVigentes = projectionsCurrent;
;
