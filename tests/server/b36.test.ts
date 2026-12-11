/**
 * PK en base 36 (`b36`): generación, unicidad bajo concurrencia, orden por la SECUENCIA (no por el texto), ida y vuelta
 * y migración sin pérdida de una pk numérica (con sus FKs).
 */
import { assert, assertEquals } from "@std/assert";
import { b36, listar, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { Database } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { ServerController, sql } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { pgliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/pglite.ts";
import { migrarPkAB36 } from "@Jeff-Aporta/DER/src/02-controllers/server/migraciones.ts";
import { defineEntity, defineSchema, pojoOf, zodOf } from "@Jeff-Aporta/DER/index.ts";

const DocumentoSchema = defineSchema({
  columns: {
    iddoc: { type: "string", pk, b36, length: 40, listar },
    nombre: { type: "string", length: 60, nullable: false, listar },
  },
});
class Documento extends pojoOf(DocumentoSchema) {}
const DocumentoEntity = defineEntity({ pojo: Documento, name: "b36.documento", singular: "b36/documento", plural: "b36/documentos" });

const DetalleSchema = defineSchema({
  columns: {
    iddetalle: { type: "string", pk, b36, length: 40 },
    idpadre: { type: "string", length: 40 },
    texto: { type: "string", length: 60 },
  },
  relations: { documento: { kind: "one", target: "b36.documento", on: { iddoc: "idpadre" } } },
});
class Detalle extends pojoOf(DetalleSchema) {}
const DetalleEntity = defineEntity({ pojo: Detalle, name: "b36.detalle", singular: "b36/detalle", plural: "b36/detalles" });

const ENGINES: [string, () => Database][] = [["sqlite", () => sqliteDatabase()], ["pg", () => pgliteDatabase()]];

for (const [name, make] of ENGINES) {
  Deno.test(`[${name}] b36: el id es el número en base 36 y el motor lo genera`, async () => {
    const db = make();
    try {
      const documentos = new ServerController(DocumentoEntity, { db, table: "b36_documentos" });
      await db.seed();
      // la pk b36 no es obligatoria al insertar (la genera el motor)
      assertEquals(zodOf(Documento).insert.safeParse({ nombre: "uno" }).success, true);
      const [a, b] = await documentos.postList([{ nombre: "uno" }, { nombre: "dos" }]);
      assertEquals([a?.iddoc, b?.iddoc], ["1", "2"]);
      // ida y vuelta: el texto vuelve al número
      assertEquals(parseInt(a?.iddoc ?? "", 36), 1);
      assertEquals(parseInt(b?.iddoc ?? "", 36), 2);
      // tras el 9 aparecen las letras
      for (let i = 0; i < 7; i++) await documentos.post({ nombre: `x${i}` });
      const [c] = await documentos.postList([{ nombre: "diez" }]);
      assertEquals(c?.iddoc, "a");
    } finally {
      await db.destroy();
    }
  });

  Deno.test(`[${name}] b36: unicidad bajo concurrencia (20 altas a la vez)`, async () => {
    const db = make();
    try {
      const documentos = new ServerController(DocumentoEntity, { db, table: "b36_documentos" });
      await db.seed();
      const altos = await Promise.all(Array.from({ length: 20 }, (_, i) => documentos.post({ nombre: `c${i}` })));
      const ids = altos.map((d) => d.iddoc);
      assertEquals(new Set(ids).size, 20, "los ids deben ser únicos");
      assertEquals(ids.length, 20);
    } finally {
      await db.destroy();
    }
  });

  Deno.test(`[${name}] b36: el orden es por la SECUENCIA, no por el texto`, async () => {
    const db = make();
    try {
      const documentos = new ServerController(DocumentoEntity, { db, table: "b36_documentos" });
      await db.seed();
      for (let i = 0; i < 40; i++) await documentos.post({ nombre: `n${i}` });
      const lista = await documentos.list();
      // el texto ordenaría "10" antes que "2"; la secuencia va de 1 a 40
      assertEquals(lista.length, 40);
      assertEquals(lista.map((d) => d.iddoc), Array.from({ length: 40 }, (_, i) => (i + 1).toString(36)));
      // el filtro de rango también usa la secuencia
      const desde = await documentos.query({ where: { iddoc: { gt: "9" } } });
      assertEquals(desde.length, 31);
      assertEquals(desde[0]?.iddoc, "a");
    } finally {
      await db.destroy();
    }
  });

  Deno.test(`[${name}] b36: migración sin pérdida (pk numérica → base 36, FKs y orden intactos)`, async () => {
    const db = make();
    try {
      // la base VIEJA: pk numérica y FK numérica
      const pkVieja = db.engine.name === "pg" ? "serial primary key" : "integer primary key autoincrement";
      await sql.raw(`create table b36_documentos (iddoc ${pkVieja}, nombre text not null)`).execute(db.kysely);
      await sql.raw(`create table b36_detalles (iddetalle ${pkVieja}, idpadre integer, texto text)`).execute(db.kysely);
      await sql`insert into b36_documentos (iddoc, nombre) values (1, 'uno'), (2, 'dos'), (10, 'diez')`.execute(db.kysely);
      await sql`insert into b36_detalles (iddetalle, idpadre, texto) values (1, 1, 'a'), (2, 10, 'b')`.execute(db.kysely);
      const documentos = new ServerController(DocumentoEntity, { db, table: "b36_documentos" });
      const detalles = new ServerController(DetalleEntity, { db, table: "b36_detalles" });
      const r = await migrarPkAB36(documentos);
      assertEquals(r.cambiada, true);
      assertEquals(r.filas, 3);
      // los ids: el mismo número, en base 36
      const { rows } = await sql<{ iddoc: string }>`select iddoc from b36_documentos order by _b36_iddoc`.execute(db.kysely);
      assertEquals(rows.map((x) => x.iddoc), ["1", "2", "a"]);
      // la FK sigue viva: el detalle 2 apunta al documento 10 (ahora "a")
      const fks = await sql<{ idpadre: string }>`select idpadre from b36_detalles order by iddetalle`.execute(db.kysely);
      assertEquals(fks.rows.map((x) => x.idpadre), ["1", "a"]);
      // la secuencia continúa desde el máximo (10): el siguiente id es 11 ("b")
      const nuevo = await documentos.post({ nombre: "once" });
      assertEquals(nuevo.iddoc, "b");
      // y es idempotente: la segunda pasada no toca nada
      const otra = await migrarPkAB36(documentos);
      assertEquals(otra.cambiada, false);
      const { rows: filas } = await sql<{ iddoc: string }>`select iddoc from b36_documentos order by _b36_iddoc`.execute(db.kysely);
      assertEquals(filas.map((x) => x.iddoc), ["1", "2", "a", "b"]);
      assert(detalles);
    } finally {
      await db.destroy();
    }
  });
}
