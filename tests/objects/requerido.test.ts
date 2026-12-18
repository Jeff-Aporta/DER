/**
 * La bandera `requerido` (constante `true` de `src/00-common/flags.ts`): el schema la TRADUCE a `nullable: false`
 * (metadata, Zod de insert y DDL) y `requerido` junto a `nullable: true` es error de definición.
 */
import { assertEquals, assertRejects, assertThrows } from "@std/assert";
import { pk, required } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import { defineEntity, defineSchema, pojoOf, schemaMeta, zodOf } from "@Jeff-Aporta/DER/src/01-objects/index.ts";
import { ServerController, sql } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";

const schema = defineSchema({
  columns: {
    id: { type: "string", pk },
    nombre: { type: "string", length: 40, requerido: required },
    nota: { type: "string" },
  },
});

Deno.test("requerido: la bandera se traduce a nullable: false", () => {
  const meta = schemaMeta(schema);
  assertEquals(meta.column("nombre").nullable, false);
  assertEquals(meta.column("nombre").requerido, true);
  assertEquals(meta.column("nota").nullable, undefined);
});

Deno.test("requerido: el Zod de insert lo exige (y el nulo no pasa)", () => {
  const z = zodOf(pojoOf(schema));
  assertEquals(z.insert.safeParse({ id: "1" }).success, false);
  assertEquals(z.insert.safeParse({ id: "1", nombre: null }).success, false);
  assertEquals(z.insert.safeParse({ id: "1", nombre: "Ana" }).success, true);
});

Deno.test("requerido: la tabla se crea con NOT NULL", async () => {
  const db = sqliteDatabase();
  try {
    const entity = defineEntity({ schema, singular: "requerido", plural: "requeridos" });
    const ctrl = new ServerController(entity, { db, table: "requeridos" });
    await ctrl.seedTable();
    await assertRejects(() => sql`insert into requeridos (id, nombre) values ('1', null)`.execute(db.kysely));
    await sql`insert into requeridos (id, nombre) values ('1', 'Ana')`.execute(db.kysely);
    const { rows } = await sql<{ n: number }>`select count(*) as n from requeridos`.execute(db.kysely);
    assertEquals(rows[0]?.n, 1);
  } finally {
    await db.destroy();
  }
});

Deno.test("requerido: junto a nullable: true es error de definición", () => {
  const contradictorio = defineSchema({ columns: { id: { type: "string", pk }, nombre: { type: "string", requerido: required, nullable: true } } });
  assertThrows(() => schemaMeta(contradictorio), Error, "requerido implica nullable: false");
});
