/**
 * fns/migration.ts (plugin de reacciones) — la MIGRACION de la tabla de reacciones: antes la PK era
 * (tdespacio, iref, iusuario) (una sola reacción por persona) y ahora incluye el TIPO (una persona puede dejar
 * varias según la app). La migración recrea la tabla con la PK nueva y copia las filas (su reacción es el código:
 * el mismo valor que había, y sin catálogo el código es el propio emoji).
 *
 * Es idempotente: si la tabla ya tiene la PK nueva no hace nada. Para saberlo inserta dos sondas con la misma
 * (tdespacio, iref, iusuario) y distinto tipo: con la PK vieja la segunda choca, con la nueva caben las dos.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/reacciones.md
 */
import { sql } from "kysely";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ctrl } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { FIELDS_REACCION, PROBE_MIGRACION } from "../schemas.ts";

/** Borra las sondas que hubiera dejado una corrida anterior. */
async function cleanSondas(exec: ServerPlugin["db"]["kysely"], table: string): Promise<void> {
  await sql`delete from ${sql.table(table)} where ${sql.ref("tdespacio")} = ${PROBE_MIGRACION} and ${sql.ref("iref")} = ${PROBE_MIGRACION} and ${sql.ref("iusuario")} = ${PROBE_MIGRACION}`.execute(exec);
}

/**
 * ¿La tabla tiene la PK VIEJA (sin el tipo)? Se comprueba con dos sondas: con la PK vieja la segunda choca.
 * Si la PK es la nueva, las sondas se borran y se devuelve false.
 */
async function pkVieja(exec: ServerPlugin["db"]["kysely"], table: string): Promise<boolean> {
  await cleanSondas(exec, table);
  const cols = FIELDS_REACCION.map((c) => sql.ref(c));
  const insercion = (tipo: string) => sql`insert into ${sql.table(table)} (${sql.join(cols, sql`, `)}) values (${PROBE_MIGRACION}, ${PROBE_MIGRACION}, ${PROBE_MIGRACION}, ${tipo})`.execute(exec);
  await insercion(`${PROBE_MIGRACION}a`);
  try {
    await insercion(`${PROBE_MIGRACION}b`);
  } catch {
    return true;
  }
  await cleanSondas(exec, table);
  return false;
}

/** Recrea la tabla de reacciones con la PK nueva y copia las filas que había. Devuelve cuántas copió. */
export async function migrateReactionsPk(p: ServerPlugin): Promise<number> {
  const c = ctrl(p, "reacciones");
  const exec = c.db.kysely;
  const table = c.table;
  const exists = (await exec.introspection.getTables()).some((t) => t.name === table);
  if (!exists) return 0;
  if (!(await pkVieja(exec, table))) return 0;
  await cleanSondas(exec, table);
  const copia = `${table}_migra`;
  await sql`drop table if exists ${sql.table(copia)}`.execute(exec);
  await sql`create table ${sql.table(copia)} as select * from ${sql.table(table)}`.execute(exec);
  const contadas = await sql<{ n: number }>`select count(*) as ${sql.id("n")} from ${sql.table(copia)}`.execute(exec);
  const total = Number(contadas.rows[0]?.n ?? 0);
  await sql`drop table ${sql.table(table)}`.execute(exec);
  await c.seed({ propagate: false });
  const cols = FIELDS_REACCION.map((c2) => sql.ref(c2));
  await sql`insert into ${sql.table(table)} (${sql.join(cols, sql`, `)}) select ${sql.join(cols, sql`, `)} from ${sql.table(copia)}`.execute(exec);
  await sql`drop table ${sql.table(copia)}`.execute(exec);
  return total;
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `migrateReactionsPk` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const migraPkReactions = migrateReactionsPk
/** @deprecated Renombrado a `migraPkReactions` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const migraPkReacciones = migraPkReactions;
;
