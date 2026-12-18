/**
 * Motor de reglas de purga: valida cada regla contra la definición de las entidades y la compila a un predicado parametrizado
 * sobre la caché (alias `c`). La caché vive en OTRA base que las entidades, así que el cruce con `donde`/`huerfanos` no es un
 * join: `crossing.ts` resuelve los ids contra la base principal y los materializa en una tabla temporal que este módulo referencia.
 * Los identificadores salen del metadata de los controllers (`sql.ref`, `sql.table`) y los valores van como parámetros.
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/embeddings.md
 */
import { sql } from "kysely";
import type { ColumnDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { Database } from "@Jeff-Aporta/DER/src/02-controllers/server/database.ts";
import { findController } from "@Jeff-Aporta/DER/src/02-controllers/server/database.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { Raw } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { Alcance, Condition, Projection, RulePurge } from "../schemas.ts";

const DAY_MS = 86_400_000;
const COMPARA: Record<string, string> = { eq: "=", ne: "<>", lt: "<", lte: "<=", gt: ">", gte: ">=" };
const NUMERICOS: readonly string[] = ["int", "bigint", "float", "decimal"];
const DATES: readonly string[] = ["date", "datetime", "time"];

/** Controller de la entidad `plural` en ESTA base (la principal), o null. */
export function controllerEn(db: Database, plural: string): ServerController<any> | null {
  return db.controllers.find((c) => c.entity.pluralPath.join("/") === plural) ?? null;
}

/** Fecha `dias` antes de `ahora`. */
function hace(ahora: Date, days: number): Date { return new Date(ahora.getTime() - days * DAY_MS); }

/** Errores de un valor frente al tipo de su columna. */
function errorOfValue(c: Condition, column: ColumnDef): string | null {
  if (c.op === "masDeDias") return DATES.includes(column.type) ? null : `masDeDias requiere una columna de fecha ("${c.columna}" es ${column.type})`;
  if (c.op === "nulo" || c.op === "noNulo") return null;
  if (column.type === "bool" && !["eq", "ne"].includes(c.op)) return `"${c.columna}" es bool: solo eq y ne`;
  for (const v of Array.isArray(c.valor) ? c.valor : [c.valor]) {
    if (column.type === "bool" && typeof v !== "boolean") return `"${c.columna}" espera un booleano`;
    if (NUMERICOS.includes(column.type) && typeof v !== "number") return `"${c.columna}" espera un número`;
    if (DATES.includes(column.type) && (typeof v !== "string" || Number.isNaN(Date.parse(v)))) return `"${c.columna}" espera una fecha ISO`;
    if (["string", "text", "uuid"].includes(column.type) && typeof v !== "string") return `"${c.columna}" espera un texto`;
  }
  return null;
}

/** Errores de una regla contra las entidades de `db`: entidad, pk simple, columnas persistidas, visibles y de tipo comparable. */
export function errorsAgainstEntities(r: RulePurge, db: Database): string[] {
  const cruza = !!r.donde || !!r.huerfanos;
  const entity = r.alcance?.entidad;
  if (!cruza || !entity) return [];
  const ctrl = controllerEn(db, entity);
  if (!ctrl) return [`Regla "${r.nombre}": ${findController(entity) ? `la entidad "${entity}" vive en otra base` : `entidad desconocida "${entity}"`}`];
  const { pks, columns } = ctrl.entity.meta;
  const errors: string[] = [];
  if (pks.length !== 1) errors.push(`Regla "${r.nombre}": "${entity}" tiene pk compuesta`);
  else if (![...NUMERICOS.slice(0, 2), "string", "text", "uuid"].includes(columns[pks[0]!]?.type ?? "")) errors.push(`Regla "${r.nombre}": la pk de "${entity}" no es entera ni de texto`);
  for (const c of r.donde ?? []) {
    const column = columns[c.columna];
    if (!column || column.virtual) errors.push(`Regla "${r.nombre}": "${c.columna}" no es una columna persistida de "${entity}"`);
    else if (ctrl.isHidden(c.columna)) errors.push(`Regla "${r.nombre}": "${c.columna}" es una columna oculta`);
    else if (column.type === "json") errors.push(`Regla "${r.nombre}": "${c.columna}" es json y no es comparable`);
    else {
      const e = errorOfValue(c, column);
      if (e) errors.push(`Regla "${r.nombre}": ${e}`);
    }
  }
  return errors;
}

/** Filtro de alcance sobre la caché. */
function partsOfAlcance(a: Alcance | undefined, cache: ServerController<any>): Raw[] {
  const out: Raw[] = [];
  if (a?.entidad) out.push(sql`${cache.col("c", "entidad")} = ${a.entidad}`);
  if (a?.tipo) out.push(sql`${cache.col("c", "tipo")} = ${a.tipo}`);
  if (a?.modelo) out.push(sql`${cache.col("c", "modelo")} = ${a.modelo}`);
  return out;
}

/** Condición sobre la entidad referida (alias `e`), con sus valores ya convertidos al motor de la base principal. */
export function conditionOf(ctrl: ServerController<any>, c: Condition, ahora: Date): Raw {
  const ref = ctrl.col("e", c.columna);
  if (c.op === "nulo") return sql`${ref} is null`;
  if (c.op === "noNulo") return sql`${ref} is not null`;
  if (c.op === "masDeDias") return sql`${ref} < ${ctrl.toDb(c.columna, hace(ahora, c.valor as number))}`;
  if (c.op === "in") return sql`${ref} in (${sql.join((c.valor as (string | number)[]).map((v) => ctrl.toDb(c.columna, v)))})`;
  return sql`${ref} ${sql.raw(COMPARA[c.op]!)} ${ctrl.toDb(c.columna, c.valor)}`;
}

/** Último uso de una fila: su último hit o, si nunca tuvo, su creación. */
function lastUso(cache: ServerController<any>): Raw {
  return sql`coalesce(${cache.col("c", "fultimohit")}, ${cache.col("c", "fcreado")})`;
}

/** Predicado de una regla ya validada. `cruce`: el que armó `crossing.ts` con los ids resueltos contra la base principal. */
export function predicateRule(r: RulePurge, cache: ServerController<any>, ahora: Date, crossing?: Raw): Raw {
  const parts = partsOfAlcance(r.alcance, cache);
  if (r.sinHitsDias !== undefined) parts.push(sql`${lastUso(cache)} < ${cache.toDb("fcreado", hace(ahora, r.sinHitsDias))}`);
  if (r.edadDias !== undefined) parts.push(sql`${cache.col("c", "fcreado")} < ${cache.toDb("fcreado", hace(ahora, r.edadDias))}`);
  if (r.hitsMenorQue !== undefined) parts.push(sql`${cache.col("c", "hits")} < ${r.hitsMenorQue}`);
  if (crossing) parts.push(crossing);
  if (!parts.length) return sql`1 = 1`;
  return sql`(${sql.join(parts, sql` and `)})`;
}
/** @deprecated Renombrado a `predicateRule` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const predicadoRegla = predicateRule;


/** Predicado del tiempo general: sin uso en `dias`, salvo los alcances de las reglas con `excluirDeGeneral`. */
export function predicateGeneral(days: number, rules: RulePurge[], cache: ServerController<any>, ahora: Date): Raw {
  const fuera = rules.filter((r) => r.excluirDeGeneral).map((r) => partsOfAlcance(r.alcance, cache));
  const parts: Raw[] = [sql`${lastUso(cache)} < ${cache.toDb("fcreado", hace(ahora, days))}`];
  for (const a of fuera) parts.push(a.length ? sql`not (${sql.join(a, sql` and `)})` : sql`1 = 0`);
  return sql`(${sql.join(parts, sql` and `)})`;
}
/** @deprecated Renombrado a `predicateGeneral` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const predicadoGeneral = predicateGeneral;


/** Predicado de filas de una proyección que ya no es la vigente de su modelo (no sirven: su espacio cambió). */
export function predicateObsoletas(current: Projection[], cache: ServerController<any>): Raw {
  if (!current.length) return sql`1 = 0`;
  return sql`(${sql.join(current.map((p) => sql`(${cache.col("c", "modelo")} = ${p.modelo} and ${cache.col("c", "iproyeccion")} <> ${p.iproyeccion})`), sql` or `)})`;
}
/** @deprecated Renombrado a `predicateObsoletas` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const predicadoObsoletas = predicateObsoletas;


/** Orden de desalojo: lo menos usado primero. */
export function orderLru(cache: ServerController<any>): Raw {
  return sql`${lastUso(cache)} asc, ${cache.col("c", "icache")} asc`;
}
/** @deprecated Renombrado a `orderLru` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ordenLru = orderLru;


/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `errorsAgainstEntities` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const erroresContraEntidades = errorsAgainstEntities;
/** @deprecated Renombrado a `conditionOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const condicionDe = conditionOf;
