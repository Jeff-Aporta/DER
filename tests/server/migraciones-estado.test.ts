/**
 * La migración de esquema con ESTADO PREVIO: cada renombre queda registrado (tabla vieja, tabla nueva y cuántas filas
 * tenía) y se puede REVERTIR. Es lo que permite mover un dominio sin romper producción.
 *
 * Los renombres los declara cada plugin (su `def`): aquí se prueba el MECANISMO del núcleo con un par de ejemplo.
 */
import { assert, assertEquals } from "@std/assert";
import { sql } from "kysely";
import { aplicarRenombres, estadoMigraciones, revertirRenombres, TABLA_ESTADO_MIGRACION } from "@Jeff-Aporta/DER/src/02-controllers/server/migraciones.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";

Deno.test("migraciones: el renombre queda registrado y se puede revertir", async () => {
  const db = sqliteDatabase();
  try {
    await sql`create table tabla_vieja (idmensaje text primary key, canal text)`.execute(db.kysely);
    await sql`insert into tabla_vieja (idmensaje, canal) values ('m1', 'ops')`.execute(db.kysely);

    const hechas = await aplicarRenombres(db.kysely, [{ de: "tabla_vieja", a: "tabla_nueva" }]);
    assertEquals(hechas.includes("tabla_vieja -> tabla_nueva"), true, `hechas: ${hechas.join(", ")}`);

    const estado = await estadoMigraciones(db.kysely);
    const fila = estado.find((e) => e.de === "tabla_vieja");
    assert(fila, "el renombre queda registrado");
    assertEquals(fila.a, "tabla_nueva");
    assertEquals(fila.filas, 1, "el estado previo guarda cuántas filas tenía");

    const revertidos = await revertirRenombres(db.kysely);
    assertEquals(revertidos.includes("tabla_nueva -> tabla_vieja"), true, `revertidos: ${revertidos.join(", ")}`);
    const { rows } = await sql<{ n: number }>`select count(*) as n from tabla_vieja`.execute(db.kysely);
    assertEquals(Number(rows[0]?.n ?? 0), 1, "los datos siguen ahí tras revertir");
    assertEquals((await estadoMigraciones(db.kysely)).length, 0, "el estado previo ya no registra lo revertido");
  } finally {
    await db.destroy();
  }
});

Deno.test("migraciones: el estado previo vive en su propia tabla (y se puede auditar)", async () => {
  const db = sqliteDatabase();
  try {
    await sql`create table tabla_vieja (idmensaje text primary key)`.execute(db.kysely);
    await aplicarRenombres(db.kysely, [{ de: "tabla_vieja", a: "tabla_nueva" }]);
    const { rows } = await sql<{ id: string }>`select id from ${sql.table(TABLA_ESTADO_MIGRACION)}`.execute(db.kysely);
    assert(rows.length > 0, "el estado previo queda en su tabla");
  } finally {
    await db.destroy();
  }
});

Deno.test("migraciones: revertir dos veces no hace nada la segunda (idempotente)", async () => {
  const db = sqliteDatabase();
  try {
    await sql`create table tabla_vieja (idadjunto text primary key)`.execute(db.kysely);
    await aplicarRenombres(db.kysely, [{ de: "tabla_vieja", a: "tabla_nueva" }]);
    const primera = await revertirRenombres(db.kysely);
    const segunda = await revertirRenombres(db.kysely);
    assertEquals(primera.length >= 1, true);
    assertEquals(segunda, [], "la segunda reversión no hace nada");
  } finally {
    await db.destroy();
  }
});
