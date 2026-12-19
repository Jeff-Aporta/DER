/**
 * syncSchema: sincroniza la tabla con el POJO (inventario de getters/setters) en ambos motores:
 * agrega columnas, conserva valores, migra con la fila anterior y por DEFECTO conserva lo que sobra
 * (sólo `keepExtra: false` elimina las columnas que el POJO ya no tiene).
 */
import { assertEquals, assertRejects } from "@std/assert";
import { pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { Database } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { ServerController, sql } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { pgliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/pglite.ts";
import { defineEntity, defineSchema, Pojo } from "@Jeff-Aporta/DER/index.ts";
import { ProductoEntity } from "@Jeff-Aporta/DER/agents/labs/examples/domain.ts";

const ENGINES: [string, () => Database][] = [["sqlite", () => sqliteDatabase()], ["pg", () => pgliteDatabase()]];

for (const [name, make] of ENGINES) {
  Deno.test(`[${name}] syncSchema: agrega, conserva, migra con la fila anterior y por defecto no elimina lo que sobra`, async () => {
    const db = make();
    try {
      // tabla "vieja": tiene `viejo` (ya no está en el POJO) y le faltan varias columnas del POJO.
      // La pk ya es de texto en base 36 (con su columna interna de la secuencia, que es lo que ordena).
      await sql`create table productos (iproducto text primary key, _b36_iproducto bigint, nombre text not null, precio numeric not null, viejo text)`
        .execute(db.kysely);
      await sql`insert into productos (iproducto, _b36_iproducto, nombre, precio, viejo) values ('1', 1, 'Café', 3.5, 'CO'), ('2', 2, 'Té', 2, null)`
        .execute(db.kysely);
      const productos = new ServerController(ProductoEntity, { db, table: "productos" });

      const plan = await productos.syncSchema({ dryRun: true });
      assertEquals(plan.dropped, []); // por defecto no se borra nada
      assertEquals(plan.added.sort(), ["creado", "icategoria", "jconfig", "lanzamiento", "meta", "stock", "tipo"]);
      assertEquals((await productos.list()).length, 2); // dryRun no tocó nada

      const r = await productos.syncSchema({
        migrate: (prev) => (prev["viejo"] ? { meta: { origen: prev["viejo"] } } : undefined),
      });
      assertEquals([r.created, r.migrated, r.dropped], [false, 1, []]);
      const cafe = (await productos.get({ iproducto: 1 }, { include: {} }))!;
      assertEquals([cafe.nombre, cafe.precio, cafe.meta], ["Café", 3.5, { origen: "CO" }]); // valores conservados + migrados
      assertEquals(cafe.stock, 0); // default de la columna nueva
      const again = await productos.syncSchema();
      assertEquals([again.added, again.dropped, again.migrated], [[], [], 0]); // idempotente
      // `keepExtra: false` sí elimina las columnas que el POJO ya no tiene (la vieja y la agregada a mano)
      await sql`alter table productos add column otra text`.execute(db.kysely);
      assertEquals((await productos.syncSchema({ keepExtra: false })).dropped, ["viejo", "otra"]);
    } finally {
      await db.destroy();
    }
  });
}

Deno.test("syncSchema: tabla inexistente se crea; columna del schema sin getter/setter falla", async () => {
  const db = sqliteDatabase();
  try {
    const productos = new ServerController(ProductoEntity, { db, table: "productos_nuevos" });
    const r = await productos.syncSchema();
    assertEquals(r.created, true);
    // POJO manual al que le falta el accessor de `nombre`
    class Mal extends Pojo {
      static override schema = defineSchema({ columns: { id: { type: "int", pk }, nombre: { type: "string" } } });
      get id(): unknown { return this.f["id"]; }
      set id(v: unknown) { this.f["id"] = v; }
    }
    const mal = new ServerController(defineEntity({ pojo: Mal, singular: "mal", plural: "males" }), { db, table: "males" });
    await assertRejects(() => mal.syncSchema(), Error, "nombre");
  } finally {
    await db.destroy();
  }
});

for (const [name, make] of ENGINES) {
  Deno.test(`[${name}] seed: una tabla de una version anterior recibe las columnas nuevas antes de crear indices`, async () => {
    const db = make();
    try {
      await sql`create table productos_viejos (iproducto text primary key, _b36_iproducto bigint, nombre text not null, precio numeric not null)`.execute(db.kysely);
      await sql`insert into productos_viejos (iproducto, _b36_iproducto, nombre, precio) values ('1', 1, 'Café', 3.5)`.execute(db.kysely);
      const productos = new ServerController(ProductoEntity, { db, table: "productos_viejos", indexes: [{ columns: ["icategoria", "nombre"] }] } as never);
      await productos.seed({ propagate: false }); // antes: "no such column: icategoria" al crear el indice
      const cafe = (await productos.get({ iproducto: 1 }, { include: {} }))!;
      assertEquals([cafe.nombre, cafe.stock], ["Café", 0]); // fila conservada y columna nueva con su default
      await productos.seed({ propagate: false }); // idempotente
    } finally {
      await db.destroy();
    }
  });
}
