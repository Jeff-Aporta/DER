import { assertEquals } from "@std/assert";
import { detectar } from "./detector-sql-crudo.ts";

/** Un contexto con un fichero de plugin y su texto. */
const ctx = (texto: string, fichero = "src/03-plugins/01-sistema/sis-apps/fns/logica.ts") => ({
  raiz: "/tmp",
  ficheros: [fichero],
  textos: new Map([[fichero, texto]]),
});

Deno.test("sql-crudo: un literal con SQL quemado es un hallazgo", () => {
  const r = detectar(ctx('const sql = "select count(*) from com_apps where id = 1";'));
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0]!.regla, "sql-crudo");
});

Deno.test("sql-crudo: sql.raw con un literal es un hallazgo", () => {
  const r = detectar(ctx('const q = sql`x = ${sql.raw("drop table apps")}`;'));
  assertEquals(r.hallazgos.length, 1);
});

Deno.test("sql-crudo: el SQL de un solo motor es un hallazgo", () => {
  const r = detectar(ctx('const q = sql`select ${sql.id("a")} from ${sql.table("t")} where ${sql.raw("PRAGMA table_info(t)")}`;'));
  assertEquals(r.hallazgos.length, 1);
});

Deno.test("sql-crudo: el nombre de una tabla pegado en el texto es un hallazgo", () => {
  const r = detectar(ctx('const q = sql`select * from com_apps`;'));
  assertEquals(r.hallazgos.length, 1);
});

Deno.test("sql-crudo: el SQL de Kysely (con identificadores citados) NO es un hallazgo", () => {
  const r = detectar(ctx('const q = sql`select ${cache.col("c", "id")} from ${sql.table(cache.table)} where ${x} = ${y}`;'));
  assertEquals(r.hallazgos.length, 0);
});

Deno.test("sql-crudo: fuera de los plugins no se busca", () => {
  const r = detectar(ctx('const sql = "select count(*) from com_apps";', "src/01-objects/entity.ts"));
  assertEquals(r.hallazgos.length, 0);
});
