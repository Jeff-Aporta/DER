/**
 * Perfiles de usuario embebidos (`embeddings_usuarios`): viven en la base PRINCIPAL, no caducan y solo pierden su vector si el
 * usuario pasa 720 días sin interacción (la fila y sus preferencias se conservan). Sirven para saber qué compra, consulta o
 * repite un usuario y a quién se parece: `perfil` guarda el vector del perfil y `similares` devuelve los N más cercanos por
 * coseno. Se escriben con SQL parametrizado sobre el controller de la base principal (la columna `vector` está oculta).
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/embeddings.md
 */
import { sql } from "kysely";
import { HttpError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { Raw, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { cfgDe, modelKey, embeberDirect, currentProjection, currentProjections } from "./cache.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { UpdateProfileInput, RowProfile, ReportUsers, ProfileResult, SimilarResult, SimilarUsersInput, SimilarUsuario } from "../schemas.ts";
import { TTL_USUARIO_DAYS } from "../schemas.ts";
import { encode, coseno, decode, normalizeL2, project } from "./vectors.ts";

const DAY_MS = 86_400_000;
const SAMPLE = 5;

/** Controller de los perfiles de usuario (base principal). */
function usersOf(p: ServerPlugin): ServerController<any> {
  const ctrl = p.controllers["usuarios"];
  if (!ctrl) throw new Error("embeddings: falta la entidad usuarios (base principal)");
  return ctrl;
}

/** Preferencias como objeto, venga ya parseado o como texto JSON. */
function preferencesOf(v: unknown): Record<string, unknown> | null {
  if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  if (typeof v === "string") {
    try {
      const j = JSON.parse(v) as unknown;
      return j && typeof j === "object" && !Array.isArray(j) ? j as Record<string, unknown> : null;
    } catch {
      return null;
    }
  }
  return null;
}

/** Fila del perfil de un usuario, o null. */
async function readProfile(p: ServerPlugin, iusuario: string): Promise<RowProfile | null> {
  const ctrl = usersOf(p);
  const col = (f: string) => ctrl.col(null, f);
  const r = await sql<RowProfile>`select ${col("iusuario")} as ${sql.id("iusuario")}, ${col("vector")} as ${sql.id("vector")}, ${col("dims")} as ${sql.id("dims")}, ${col("modelo")} as ${sql.id("modelo")}, ${col("preferencias")} as ${sql.id("preferencias")}, ${col("fhactualizado")} as ${sql.id("fhactualizado")}, ${col("fhinteraccion")} as ${sql.id("fhinteraccion")} from ${sql.table(ctrl.table)} where ${col("iusuario")} = ${iusuario}`.execute(p.db.kysely);
  const row = r.rows[0];
  if (!row) return null;
  return { ...row, dims: Number(row.dims), fhactualizado: row.fhactualizado ? String(row.fhactualizado) : null, fhinteraccion: row.fhinteraccion ? String(row.fhinteraccion) : null };
}

/** Vector del perfil: promedio de los textos (proyectado y normalizado) o el vector crudo del modelo, ya proyectado. */
async function vectorOfProfile(p: ServerPlugin, input: UpdateProfileInput): Promise<{ codificado: string; dims: number; modelo: string; iproyeccion: string }> {
  const key = modelKey(p, input.modelo);
  const m = cfgDe(p).modelos[key]!;
  const pr = await currentProjection(p, key);
  let proyectado: number[];
  if (input.vector) {
    if (input.vector.length !== m.dims) throw new ValidationError(`vector: se esperaban ${m.dims} dimensiones del modelo ${m.id} (llegaron ${input.vector.length})`);
    proyectado = project(input.vector, pr);
  } else {
    const r = await embeberDirect(p, input.textos ?? [], key);
    const suma = new Array<number>(r.dims).fill(0);
    for (const v of r.vectores) v.forEach((x, i) => (suma[i]! += x));
    proyectado = normalizeL2(suma);
  }
  return { codificado: encode(proyectado, pr.decimales), dims: pr.dims, modelo: pr.modelo, iproyeccion: pr.iproyeccion };
}

/** Crea o actualiza el perfil embebido de un usuario: vector (por textos o crudo), preferencias y marcas de tiempo. */
export async function updateProfile(p: ServerPlugin, input: UpdateProfileInput): Promise<ProfileResult> {
  const ctrl = usersOf(p);
  const col = (f: string) => ctrl.col(null, f);
  const table = sql.table(ctrl.table);
  const ahora = new Date();
  const interactua = input.interaccion ?? true;
  const previo = await readProfile(p, input.iusuario);
  const vector = input.textos !== undefined || input.vector !== undefined ? await vectorOfProfile(p, input) : null;
  const touchesVector = vector !== null;
  const sets: Raw[] = [sql`${col("fhactualizado")} = ${ctrl.toDb("fhactualizado", ahora)}`];
  if (vector) sets.push(sql`${col("vector")} = ${vector.codificado}`, sql`${col("dims")} = ${vector.dims}`, sql`${col("modelo")} = ${vector.modelo}`);
  if (input.preferencias !== undefined) sets.push(sql`${col("preferencias")} = ${ctrl.toDb("preferencias", input.preferencias)}`);
  if (interactua) sets.push(sql`${col("fhinteraccion")} = ${ctrl.toDb("fhinteraccion", ahora)}`);
  if (previo) await sql`update ${table} set ${sql.join(sets, sql`, `)} where ${col("iusuario")} = ${input.iusuario}`.execute(p.db.kysely);
  else await sql`insert into ${table} (${col("iusuario")}, ${col("vector")}, ${col("dims")}, ${col("modelo")}, ${col("preferencias")}, ${col("fhactualizado")}, ${col("fhinteraccion")}) values (${input.iusuario}, ${vector ? vector.codificado : null}, ${vector ? vector.dims : 0}, ${vector ? vector.modelo : null}, ${ctrl.toDb("preferencias", input.preferencias ?? null)}, ${ctrl.toDb("fhactualizado", ahora)}, ${interactua ? ctrl.toDb("fhinteraccion", ahora) : null})`.execute(p.db.kysely);
  const save = await readProfile(p, input.iusuario);
  return { iusuario: input.iusuario, modelo: save?.modelo ?? null, dims: save?.dims ?? 0, iproyeccion: touchesVector && vector ? vector.iproyeccion : null, actualizado: true, fhactualizado: save?.fhactualizado ?? ahora.toISOString(), fhinteraccion: save?.fhinteraccion ?? null };
}

/** Decimales con que se guardó el vector del perfil (los de su proyección; sin proyección conocida, float32). */
async function decimalesOf(p: ServerPlugin, modelo: string, dims: number): Promise<number | null> {
  const pr = (await currentProjections(p)).find((x) => x.modelo === modelo && x.dims === dims);
  return pr?.decimales ?? null;
}

/** Los N usuarios más parecidos al perfil dado por coseno (mismo modelo y dimensiones), con sus preferencias. */
export async function similarOfUsuario(p: ServerPlugin, input: SimilarUsersInput): Promise<SimilarResult> {
  const ctrl = usersOf(p);
  const col = (f: string) => ctrl.col(null, f);
  const yo = await readProfile(p, input.iusuario);
  if (!yo) throw new HttpError(404, `Usuario sin perfil embebido: ${input.iusuario}`);
  if (!yo.vector || !yo.modelo || !yo.dims) return { iusuario: input.iusuario, modelo: yo.modelo, dims: yo.dims, resultados: [] };
  if (input.modelo) {
    const Esperado = cfgDe(p).modelos[modelKey(p, input.modelo)]!.id;
    if (Esperado !== yo.modelo) return { iusuario: input.iusuario, modelo: yo.modelo, dims: yo.dims, resultados: [] };
  }
  const decimales = await decimalesOf(p, yo.modelo, yo.dims);
  const mío = decode(yo.vector, decimales);
  const rows = await sql<{ iusuario: string; vector: string; preferencias: unknown }>`select ${col("iusuario")} as ${sql.id("iusuario")}, ${col("vector")} as ${sql.id("vector")}, ${col("preferencias")} as ${sql.id("preferencias")} from ${sql.table(ctrl.table)} where ${col("modelo")} = ${yo.modelo} and ${col("dims")} = ${yo.dims} and ${col("vector")} is not null`.execute(p.db.kysely);
  const min = input.minimo ?? 0;
  const limit = input.limite ?? cfgDe(p).usuarios?.limiteSimilares ?? 10;
  const results: SimilarUsuario[] = [];
  for (const row of rows.rows) {
    const iusuario = String(row.iusuario);
    if (iusuario === input.iusuario) continue;
    const score = coseno(mío, decode(String(row.vector), decimales));
    if (score < min) continue;
    results.push({ iusuario, score, preferencias: preferencesOf(row.preferencias) });
  }
  results.sort((a, b) => b.score - a.score || a.iusuario.localeCompare(b.iusuario));
  return { iusuario: input.iusuario, modelo: yo.modelo, dims: yo.dims, resultados: results.slice(0, limit) };
}
/** @deprecated Renombrado a `similarOfUsuario` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const similaresDeUsuario = similarOfUsuario;


/**
 * Paso `usuarios` de la purga: a quien no interactúa hace `diasSinInteraccion` (720) se le retira el vector; la fila y sus
 * preferencias se conservan para poder recalcularlo cuando vuelva. `simular` cuenta sin tocar nada.
 */
export async function purgeProfiles(p: ServerPlugin, simulate: boolean): Promise<ReportUsers> {
  const ctrl = usersOf(p);
  const days = cfgDe(p).usuarios?.diasSinInteraccion ?? TTL_USUARIO_DAYS;
  const col = (f: string) => ctrl.col(null, f);
  const ultima = sql`coalesce(${col("fhinteraccion")}, ${col("fhactualizado")})`;
  const corte = new Date(Date.now() - days * DAY_MS);
  const donde = sql`${col("vector")} is not null and ${ultima} < ${ctrl.toDb("fhinteraccion", corte)}`;
  const rows = await sql<{ iusuario: string; ultima: string | null }>`select ${col("iusuario")} as ${sql.id("iusuario")}, ${ultima} as ${sql.id("ultima")} from ${sql.table(ctrl.table)} where ${donde}`.execute(p.db.kysely);
  const sample = rows.rows.slice(0, SAMPLE).map((f) => ({ iusuario: String(f.iusuario), fhinteraccion: f.ultima ? String(f.ultima) : null }));
  if (rows.rows.length && !simulate) await sql`update ${sql.table(ctrl.table)} set ${col("vector")} = null, ${col("dims")} = ${0}, ${col("modelo")} = null where ${donde}`.execute(p.db.kysely);
  return { dias: days, expirados: rows.rows.length, muestra: sample };
}
/** @deprecated Renombrado a `purgeProfiles` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const purgarPerfiles = purgeProfiles;


/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `updateProfile` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const actualizarPerfil = updateProfile;
