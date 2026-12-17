/**
 * Descripciones documentales en la definición (WHAT): la tabla y sus columnas llevan `description` (md o html);
 * el seed las vuelve comentarios del motor cuando el motor los admite (PostgreSQL), la doc de la entidad las
 * muestra y los diagramas las llevan para su tooltip y su modal. Los grupos son etiquetas declaradas en el JSON.
 */
import { assert, assertEquals, assertStringIncludes } from "@std/assert";
import { defineEntity } from "@Jeff-Aporta/DER/index.ts";
import { createRouter, ServerController, sql } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { pgliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/pglite.ts";
import { textoPlano } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import { entityContractMd } from "@Jeff-Aporta/DER/src/02-controllers/server/doc.ts";
import { erDomainPayload } from "@Jeff-Aporta/DER/src/01-objects/diagram-rich.ts";

const NotaEntity = defineEntity({
  singular: "nota",
  plural: "notas",
  description: "Notas sueltas del usuario.",
  groups: ["apuntes"],
  schema: {
    description: "Una **nota** por fila.",
    columns: {
      inota: { type: "int", pk: true, autoincrement: true, description: "Identificador de la nota." },
      texto: { type: "string", length: 200, description: "El <em>contenido</em> de la nota." },
    },
  },
});

Deno.test("descripciones: el seed en PostgreSQL deja comentario en la tabla y en cada columna documentada", async () => {
  const db = pgliteDatabase();
  const notas = new ServerController(NotaEntity, { db, table: "pg_notas" });
  await createRouter([notas]).seed();
  const tabla = await sql<{ c: string }>`SELECT obj_description('pg_notas'::regclass) AS c`.execute(db.kysely);
  assertEquals(tabla.rows[0]?.c, "Una nota por fila.");
  const cols = await sql<{ n: string; c: string }>`SELECT a.attname AS n, col_description(a.attrelid, a.attnum) AS c FROM pg_attribute a WHERE a.attrelid = 'pg_notas'::regclass AND a.attnum > 0 ORDER BY a.attnum`.execute(db.kysely);
  assertEquals(cols.rows.map((r) => [r.n, r.c]), [["inota", "Identificador de la nota."], ["texto", "El contenido de la nota."]]);
});

Deno.test("descripciones: md o html se vuelven texto plano de una línea para el motor", () => {
  assertEquals(textoPlano("Un **[enlace](https://x)** y <b>html</b>\n en dos líneas"), "Un enlace y html en dos líneas");
});

Deno.test("descripciones: la doc de la entidad muestra la de la tabla y la de cada columna", () => {
  const md = entityContractMd(NotaEntity, { entities: [NotaEntity], diagram: false });
  assertStringIncludes(md, "Una **nota** por fila.");
  assertStringIncludes(md, "Identificador de la nota.");
});

Deno.test("descripciones: el ER lleva las descripciones y los grupos declarados en el JSON con la suya", () => {
  const er = erDomainPayload({ name: "apuntes", domain: "notas", entities: [NotaEntity], routes: [], groups: { apuntes: { name: "Apuntes", description: "Lo que el usuario anota." } } }).erDiagram as any;
  const g = er.groups.find((x: any) => x.name === "Apuntes");
  assert(g, "falta el grupo declarado");
  assertEquals(g.description, "Lo que el usuario anota.");
  const e = er.entities.find((x: any) => x.id === NotaEntity.name);
  assertEquals(e.group, g.id);
  assertEquals(e.description, "Una **nota** por fila.");
  assertEquals(e.attributes.find((a: any) => a.name === "texto").description, "El <em>contenido</em> de la nota.");
});
