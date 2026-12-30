/** Dos procesos sobre el mismo archivo SQLite: quien llega mientras el otro escribe espera su turno. */
import { assertEquals } from "@std/assert";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";

/** Toma el archivo para escribir, avisa y lo suelta al rato. */
const OTRO = [
  'import { DatabaseSync } from "node:sqlite";',
  "const db = new DatabaseSync(Deno.args[0]);",
  'db.exec("begin immediate");',
  'console.log("tomado");',
  "await new Promise((r) => setTimeout(r, 700));",
  'db.exec("commit");',
  "db.close();",
].join("\n");

Deno.test("sqlite: una escritura espera a que el otro proceso termine, no falla", async () => {
  const carpeta = await Deno.makeTempDir({ prefix: "der-espera-" });
  const ruta = `${carpeta}/a.sqlite`;
  const db = sqliteDatabase(ruta);
  try {
    await db.kysely.schema.createTable("notas").addColumn("id", "integer").execute();
    await Deno.writeTextFile(`${carpeta}/otro.ts`, OTRO);
    const otro = new Deno.Command(Deno.execPath(), { args: ["run", "-A", "--no-config", `${carpeta}/otro.ts`, ruta], stdout: "piped" }).spawn();
    const lector = otro.stdout.getReader();
    await lector.read();
    await db.kysely.insertInto("notas").values({ id: 1 }).execute();
    lector.releaseLock();
    await otro.stdout.cancel();
    await otro.status;
    const filas = await db.kysely.selectFrom("notas").selectAll().execute();
    assertEquals(filas, [{ id: 1 }]);
  } finally {
    await db.kysely.destroy();
    await Deno.remove(carpeta, { recursive: true });
  }
});
