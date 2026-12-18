/**
 * Migraciones de esquema: el paso que hace que un consumidor que sube de SHA NO pierda datos.
 *
 * Hay dos clases:
 *
 * 1. **Renombre** (`ALTER TABLE … RENAME`): la tabla nueva tiene las MISMAS columnas que la vieja, solo cambia el
 *    nombre (por el prefijo de dominio). Es idempotente: si la vieja no existe, no hace nada; si la nueva ya
 *    existe, tampoco (la vieja se descarta a mano, nunca se pisa la nueva). Cada renombre queda **registrado**
 *    en `sis_migracion_estado` (estado previo: tabla vieja, tabla nueva y nº de filas) y se puede **revertir**
 *    con `revertirRenombres`.
 * 2. **Migración de datos**: la tabla nueva tiene otro ESQUEMA (el plugin se consolidó). Se crea la tabla nueva con
 *    el esquema actual, se copian las filas con el mapeo de columnas y se borra la vieja.
 *
 * El renombre lo aplica el ROUTER antes de sembrar (`aplicarRenombres`): la lista la declara cada PLUGIN (su `def`:
 * `renombres`), porque el núcleo no conoce los nombres de tabla de ningún plugin concreto. La migración de datos la
 * aplica el CONTROLLER de la tabla nueva, que es quien sabe su esquema (`migrarDatos`): el mapeo lo declara la
 * ENTIDAD (su plugin: `migraciones`).
 *
 * ```ts
 * const router = createRouter(ctrls, { basePath: "/api", plugins: [auth, permisos] });
 * await router.seed();   // renombra lo viejo y migra los datos antes de crear el esquema nuevo
 * ```
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/servidor.md
 */
import type { Kysely } from "kysely";
import { sql } from "kysely";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import { registeredControllers } from "@Jeff-Aporta/DER/src/02-controllers/server/database.ts";
import { sequenceOf } from "@Jeff-Aporta/DER/src/00-common/sequences.ts";
import type { MigrationState, B36Migration } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { DataMigration, TableRename } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Las migraciones de datos que declara la entidad (las aporta su plugin: el núcleo no las conoce). */
function migracionesOf(ctrl: ServerController<any>): readonly DataMigration[] {
  return ctrl.config.migraciones ?? [];
}

/** ¿Existe la tabla en esta base? */
export async function existsTable(exec: Kysely<any>, table: string): Promise<boolean> {
  const tables = await exec.introspection.getTables();
  return tables.some((t) => t.name === table);
}

/**
 * Aplica los RENOMBRES: `ALTER TABLE vieja RENAME TO nueva`, sólo si la vieja existe y la nueva no. Idempotente:
 * llamarlo dos veces no hace nada la segunda vez, y si la nueva ya existe (base ya migrada) la vieja se deja como
 * está (nunca se pisa lo nuevo).
 *
 * Cada renombre queda **registrado** en `sis_migracion_estado` (estado previo: qué tabla era, cuál quedó y cuántas
 * filas tenía), para que la migración se pueda **revertir** con `revertirRenombres`.
 */
export async function applyRenames(exec: Kysely<any>, renames: readonly TableRename[]): Promise<string[]> {
  const hechas: string[] = [];
  for (const r of renames) {
    if (r.de === r.a) continue;
    if (!(await existsTable(exec, r.de))) continue;
    if (await existsTable(exec, r.a)) continue;
    const rows = await contarRows(exec, r.de);
    await sql`alter table ${sql.table(r.de)} rename to ${sql.table(r.a)}`.execute(exec);
    await registerRenombre(exec, r.de, r.a, rows);
    hechas.push(`${r.de} -> ${r.a}`);
  }
  return hechas;
}

/** La tabla donde queda el ESTADO PREVIO de las migraciones (qué tabla era, cuál quedó y cuántas filas tenía). */
export const TABLE_STATE_MIGRACION = "sis_migracion_estado";

/** Crea la tabla del estado previo si no existe (tipos universales: `text` e `int`). */
async function asegurarTableState(exec: Kysely<any>): Promise<void> {
  await sql`create table if not exists ${sql.table(TABLE_STATE_MIGRACION)} (id text primary key, fecha text not null, de text not null, a text not null, filas int not null)`.execute(exec);
}

/** Cuenta las filas de una tabla (0 si no existe). */
async function contarRows(exec: Kysely<any>, table: string): Promise<number> {
  if (!(await existsTable(exec, table))) return 0;
  const { rows } = await sql<{ n: number }>`select count(*) as ${sql.id("n")} from ${sql.table(table)}`.execute(exec);
  return Number(rows[0]?.n ?? 0);
}

/** Registra el estado previo de un renombre (para poder revertirlo). */
async function registerRenombre(exec: Kysely<any>, of: string, a: string, rows: number): Promise<void> {
  await asegurarTableState(exec);
  const id = `renombre:${of}->${a}`;
  await sql`delete from ${sql.table(TABLE_STATE_MIGRACION)} where ${sql.id("id")} = ${id}`.execute(exec);
  await sql`insert into ${sql.table(TABLE_STATE_MIGRACION)} (id, fecha, de, a, filas) values (${id}, ${new Date().toISOString()}, ${of}, ${a}, ${rows})`.execute(exec);
}

/** El estado previo registrado (los renombres hechos, del más reciente al más antiguo). */
export async function migrationsState(exec: Kysely<any>): Promise<MigrationState[]> {
  if (!(await existsTable(exec, TABLE_STATE_MIGRACION))) return [];
  const { rows } = await sql<MigrationState>`select * from ${sql.table(TABLE_STATE_MIGRACION)} order by ${sql.id("fecha")} desc`.execute(exec);
  return rows;
}

/**
 * REVIERTE los renombres registrados (del más reciente al más antiguo): la tabla nueva vuelve a llamarse como la
 * vieja. Es idempotente y no pisa nada: si el nombre viejo ya existe, el renombre se deja como está.
 */
export async function revertRenames(exec: Kysely<any>): Promise<string[]> {
  const hechas: string[] = [];
  for (const e of await migrationsState(exec)) {
    if (!(await existsTable(exec, e.a))) continue;
    if (await existsTable(exec, e.de)) continue;
    await sql`alter table ${sql.table(e.a)} rename to ${sql.table(e.de)}`.execute(exec);
    await sql`delete from ${sql.table(TABLE_STATE_MIGRACION)} where ${sql.id("id")} = ${e.id}`.execute(exec);
    hechas.push(`${e.a} -> ${e.de}`);
  }
  return hechas;
}

/**
 * Copia los datos de la tabla vieja a la nueva (que el controller ya creó con su esquema) y borra la vieja.
 * La copia va fila a fila con el mapeo de la migración; las columnas que el mapeo no menciona se dejan a null.
 */
export async function migrarData(ctrl: ServerController<any>, vieja: string, exec: Kysely<any> = ctrl.db.kysely): Promise<number> {
  const migracion = migracionesOf(ctrl).find((m) => m.de === vieja);
  if (!migracion) return 0;
  const { rows } = await sql<Record<string, unknown>>`select * from ${sql.table(vieja)}`.execute(exec);
  let copiadas = 0;
  for (const row of rows) {
    const data = migracion.copiar(row);
    await ctrl.post(ctrl.pojo(data));
    copiadas++;
  }
  await sql`drop table ${sql.table(vieja)}`.execute(exec);
  return copiadas;
}


/** Las tablas VIEJAS de las que hay que migrar los datos a esta (si existen y la nueva todavia no). */
export async function oldTablesOf(ctrl: ServerController<any>, exec: Kysely<any> = ctrl.db.kysely): Promise<string[]> {
  const migraciones = migracionesOf(ctrl);
  if (!migraciones.length) return [];
  if (await existsTable(exec, ctrl.table)) return [];
  const old: string[] = [];
  for (const m of migraciones) if (await existsTable(exec, m.de)) old.push(m.de);
  return old;
}


// ===================================================================================== migración de pk a base 36

/** ¿El tipo declarado de la columna es de texto? */
function esText(tipo: string | undefined): boolean {
  if (!tipo) return false;
  const t = tipo.toLowerCase();
  return t.includes("text") || t.includes("char");
}

/** El DDL de una tabla en SQLite (`sqlite_master.sql`): `null` si no existe. */
async function ddlOfTable(exec: Kysely<any>, table: string): Promise<string | null> {
  const { rows } = await sql<{ sql: string | null }>`select sql from sqlite_master where type = 'table' and name = ${table}`.execute(exec);
  return rows[0]?.sql ?? null;
}

/** Cambia en el DDL el tipo declarado de una columna (`iproducto integer` → `iproducto text`). */
function tiparColumn(ddl: string, col: string, tipo: string): string {
  const re = new RegExp(`(\\b${col}\\s+)([A-Za-z]+)`, "i");
  return ddl.replace(re, `$1${tipo}`);
}

/** Quita el `autoincrement` de un DDL de SQLite: sólo es válido en una `integer primary key`. */
function withoutAutoincrement(ddl: string): string { return ddl.replace(/\s+autoincrement\b/gi, ""); }

/** Cambia en el DDL el nombre de la tabla (sólo la primera mención: la de la creación). */
function renombrarEnDdl(ddl: string, of: string, a: string): string {
  const i = ddl.search(/create\s+table/i);
  if (i < 0) return ddl;
  const j = ddl.slice(i).search(new RegExp(`\\b${of}\\b`, "i"));
  if (j < 0) return ddl;
  const pos = i + j;
  return ddl.slice(0, pos) + a + ddl.slice(pos + of.length);
}

/** Los nombres de las columnas de una tabla (introspección). */
async function columnsOf(exec: Kysely<any>, table: string): Promise<string[]> {
  const tables = await exec.introspection.getTables();
  const t = tables.find((x) => x.name === table);
  return t ? t.columns.map((c) => c.name) : [];
}

/** El tipo declarado de una columna (`undefined` si la tabla no existe). */
async function tipoOfColumn(exec: Kysely<any>, table: string, col: string): Promise<string | undefined> {
  const tables = await exec.introspection.getTables();
  const t = tables.find((x) => x.name === table);
  return t?.columns.find((c) => c.name === col)?.dataType;
}

/**
 * Convierte una columna numérica en una columna de TEXTO con los ids en base 36 (`n` → `n.toString(36)`), con el
 * mapa de la conversión (valor viejo → valor nuevo). En PostgreSQL/MySQL/MSSQL cambia el tipo de la columna; en
 * SQLite/D1 (tipos dinámicos) RECREA la tabla, porque una columna `integer` guardaría `"10"` como número.
 */
async function convertirColumnAB36(
  ctrl: ServerController<any>,
  field: string,
  map: Map<string, string>,
  exec: Kysely<any>,
): Promise<number> {
  const table = ctrl.table;
  const col = ctrl.dbCol(field);
  const motor = ctrl.engine.name;
  const { rows } = await sql<Record<string, unknown>>`select * from ${sql.table(table)}`.execute(exec);
  if (!rows.length) return 0;
  if (motor === "sqlite") return recrearTableSqlite(ctrl, field, map, exec);
  if (motor === "mysql") await sql.raw(`alter table ${table} modify column ${col} text`).execute(exec);
  else if (motor === "mssql") await sql.raw(`alter table ${table} alter column ${col} nvarchar(400)`).execute(exec);
  else {
    // en PostgreSQL la columna puede tener el default de la secuencia (serial): se quita antes de cambiar el tipo
    try {
      await sql.raw(`alter table ${table} alter column ${col} drop default`).execute(exec);
    } catch {
      // la columna no tiene default: se sigue
    }
    await sql.raw(`alter table ${table} alter column ${col} type text using ${col}::text`).execute(exec);
  }
  for (const row of rows) {
    const old = String(row[col] ?? "");
    const nuevo = map.get(old);
    if (nuevo === undefined) continue;
    await sql`update ${sql.table(table)} set ${sql.id(col)} = ${nuevo} where ${sql.id(col)} = ${old}`.execute(exec);
  }
  return rows.length;
}

/**
 * Recrea una tabla de SQLite con la columna en TEXTO y los valores convertidos (SQLite no cambia el tipo de una
 * columna: hay que rehacer la tabla). Los índices de la tabla se pierden: los rehace el controller después.
 */
async function recrearTableSqlite(
  ctrl: ServerController<any>,
  field: string,
  map: Map<string, string>,
  exec: Kysely<any>,
): Promise<number> {
  const table = ctrl.table;
  const col = ctrl.dbCol(field);
  const ddl = await ddlOfTable(exec, table);
  if (!ddl) throw new Error(`migración b36: no se encuentra el DDL de "${table}"`);
  const tmp = `${table}_b36_tmp`;
  await sql.raw(`drop table if exists ${tmp}`).execute(exec);
  const newDdl = withoutAutoincrement(tiparColumn(renombrarEnDdl(ddl, table, tmp), col, "text"));
  await sql.raw(newDdl).execute(exec);
  const cols = await columnsOf(exec, table);
  const { rows } = await sql<Record<string, unknown>>`select * from ${sql.table(table)}`.execute(exec);
  for (const row of rows) {
    const old = String(row[col] ?? "");
    const value = map.get(old) ?? old;
    const columns = sql.join(cols.map((c) => sql.id(c)));
    const values = sql.join(cols.map((c) => (c === col ? sql`${value}` : sql`${row[c] ?? null}`)));
    await sql`insert into ${sql.table(tmp)} (${columns}) values (${values})`.execute(exec);
  }
  try {
    await sql.raw("pragma foreign_keys = off").execute(exec);
  } catch {
    // D1 no permite el pragma: se sigue (la migración es de una base ya existente)
  }
  await sql.raw(`drop table ${table}`).execute(exec);
  await sql.raw(`alter table ${tmp} rename to ${table}`).execute(exec);
  try {
    await sql.raw("pragma foreign_keys = on").execute(exec);
  } catch {
    // sin pragma no hay nada que restaurar
  }
  return rows.length;
}

/**
 * Las columnas FK que apuntan a la pk `campo` de esta entidad (en los controllers de la MISMA base): la tabla y el
 * campo local (el que guarda la referencia).
 */
function fksOfPk(ctrl: ServerController<any>, field: string): { tabla: string; campo: string }[] {
  const out: { tabla: string; campo: string }[] = [];
  for (const other of registeredControllers()) {
    if (other.db !== ctrl.db) continue;
    for (const [rel, def] of Object.entries(other.entity.meta.relations)) {
      let target: ServerController<any> | undefined;
      try {
        target = other.relationController(rel);
      } catch {
        continue;
      }
      if (!target || target.table !== ctrl.table) continue;
      // `on` va del padre al hijo: la llave es la columna del padre (la pk) y el valor la del hijo (la FK)
      const apunta = Object.entries(def.on).find(([parent]) => parent === field);
      if (!apunta) continue;
      out.push({ tabla: other.table, campo: apunta[1] });
    }
  }
  return out;
}

/**
 * MIGRA la pk de la entidad a base 36 (sin pérdida): el número `n` pasa a `n.toString(36)` (biyectivo: el mismo
 * número, otra base), las FKs que la apuntan siguen vivas y la secuencia continúa desde el máximo. Es IDEMPOTENTE:
 * si la tabla ya tiene la columna interna de la secuencia (la marca de la migración), no se vuelve a tocar.
 */
export async function migrarPkAB36(ctrl: ServerController<any>, exec: Kysely<any> = ctrl.db.kysely): Promise<B36Migration> {
  const field = ctrl.b36Field();
  const empty: B36Migration = { tabla: ctrl.table, columna: ctrl.dbCol(field ?? ""), filas: 0, cambiada: false };
  if (!field) return empty;
  if (!(await existsTable(exec, ctrl.table))) return empty;
  const interna = ctrl.b36Col(field);
  const yaMigrada = (await columnsOf(exec, ctrl.table)).includes(interna);
  const tipo = await tipoOfColumn(exec, ctrl.table, ctrl.dbCol(field));
  if (yaMigrada && esText(tipo)) {
    // ya está migrada: no se toca (ni se escribe: en cada arranque no hay escrituras)
    const maximo = await maxB36(ctrl, exec);
    return { tabla: ctrl.table, columna: ctrl.dbCol(field), filas: maximo, cambiada: false };
  }
  // el mapa: el número viejo → su id en base 36
  const { rows } = await sql<Record<string, unknown>>`select * from ${sql.table(ctrl.table)}`.execute(exec);
  const map = new Map<string, string>();
  let maximo = 0;
  for (const row of rows) {
    const old = Number(row[ctrl.dbCol(field)]);
    if (!Number.isFinite(old)) continue;
    map.set(String(old), old.toString(36));
    if (old > maximo) maximo = old;
  }
  const col = ctrl.dbCol(field);
  await convertirColumnAB36(ctrl, field, map, exec);
  // las FKs que la apuntan: los mismos números, en base 36
  for (const fk of fksOfPk(ctrl, field)) {
    const hijo = registeredControllers().find((c) => c.table === fk.tabla);
    if (!hijo) continue;
    await convertirColumnAB36(hijo, fk.campo, map, exec);
  }
  // la columna interna con la secuencia numérica (el orden) y el relleno
  const columns = await columnsOf(exec, ctrl.table);
  if (!columns.includes(interna)) {
    await sql.raw(`alter table ${ctrl.table} add column ${interna} bigint`).execute(exec);
  }
  await rellenarSecuenciaB36(ctrl, exec);
  await ctrl.ensureSequences(exec);
  await advanceSecuencia(ctrl, field, maximo, exec);
  await ctrl.ensureIndexes(ctrl.resolvedIndexes(), exec);
  await ctrl.ensureIndexes(ctrl.requestedIndexes(), exec);
  return { tabla: ctrl.table, columna: col, filas: rows.length, cambiada: true };
}

/** Rellena la columna interna de la pk b36 con el número de su id en base 36. */
async function rellenarSecuenciaB36(ctrl: ServerController<any>, exec: Kysely<any>): Promise<void> {
  const field = ctrl.b36Field();
  if (!field) return;
  const col = ctrl.dbCol(field);
  const interna = ctrl.b36Col(field);
  const { rows } = await sql<{ v: unknown }>`select ${sql.id(col)} as ${sql.id("v")} from ${sql.table(ctrl.table)}`.execute(exec);
  for (const r of rows) {
    const n = typeof r.v === "number" ? r.v : parseInt(String(r.v), 36);
    if (!Number.isFinite(n)) continue;
    await sql`update ${sql.table(ctrl.table)} set ${sql.id(interna)} = ${n} where ${sql.id(col)} = ${r.v}`.execute(exec);
  }
}

/** El número mayor de la secuencia de una pk b36 (0 si no hay filas). */
async function maxB36(ctrl: ServerController<any>, exec: Kysely<any>): Promise<number> {
  const field = ctrl.b36Field();
  if (!field) return 0;
  const { rows } = await sql<{ v: unknown }>`select ${sql.id(ctrl.dbCol(field))} as ${sql.id("v")} from ${sql.table(ctrl.table)}`.execute(exec);
  let max = 0;
  for (const r of rows) {
    const n = typeof r.v === "number" ? r.v : parseInt(String(r.v), 36);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return max;
}

/**
 * Avanza la secuencia de una columna para que el siguiente valor NO choque con los ids migrados (los ids viejos
 * venian de la misma secuencia: si no se avanza, el primer alta nueva repetiria uno).
 */
async function advanceSecuencia(ctrl: ServerController<any>, field: string, min: number, exec: Kysely<any> = ctrl.db.kysely): Promise<void> {
  if (min <= 0) return;
  const name = ctrl.sequenceName(field);
  try {
    await ctrl.engine.setValue(exec, name, min);
  } catch {
    // si el motor no lo permite, se deja como estaba: el valor quemado en la base manda
  }
}

/**
 * Avanza las secuencias de la tabla al maximo ya quemado (tras una migracion): los ids viejos venian de la misma
 * secuencia, asi que el primer alta nueva repetiria uno.
 */
export async function advanceSecuencias(ctrl: ServerController<any>, exec: Kysely<any> = ctrl.db.kysely): Promise<void> {
  for (const f of ctrl.entity.meta.persisted) {
    const def = sequenceOf(f, ctrl.entity.meta.column(f));
    if (!def) continue;
    const base = def.base ?? 10;
    // el ancho del patron (`{n:6}`): solo cuentan los valores de ese ancho (los ids opacos NO son de la secuencia)
    const ancho = /\{n:(\d+)\}/.exec(def.pattern ?? "")?.[1];
    const { rows } = await sql<{ v: unknown }>`select ${sql.id(ctrl.dbCol(f))} as ${sql.id("v")} from ${sql.table(ctrl.table)}`.execute(exec);
    let max = 0;
    for (const r of rows) {
      if (typeof r.v !== "string") continue;
      if (ancho && r.v.length !== Number(ancho)) continue;
      const n = parseInt(r.v, base);
      if (Number.isFinite(n) && n > max) max = n;
    }
    if (max > 0) await advanceSecuencia(ctrl, f, max, exec);
  }
}
