/**
 * computed.test.ts — las columnas VIRTUALES calculadas con KYSELY (subconsultas correlacionadas).
 *
 * El QUÉ:
 *   C1 un computed con la forma de FUNCIÓN (los helpers) arma la consulta con Kysely: los identificadores van
 *      citados y con el `IdentifierCase` del motor, y los valores viajan como parámetros;
 *   C2 la subconsulta se CORRELACIONA con la fila que se está listando (cuenta sólo las suyas);
 *   C3 funciona con el `IdentifierCase` "upper" (SQLite): la tabla y las columnas ajenas se citan en mayúsculas;
 *   C4 la forma de texto (string) y la de variantes por motor siguen siendo válidas (lo legacy).
 */
import { assertEquals } from "@std/assert";
import { sql } from "kysely";
import { pk, virtual } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { defineEntity, defineSchema, pojoOf } from "@Jeff-Aporta/DER/index.ts";

/** El hilo: cada mensaje tiene su clave y su espacio. */
const MessageSchema = defineSchema({
  columns: {
    tdespacio: { type: "string", pk },
    iref: { type: "string", pk },
    imensaje: { type: "string", pk },
  },
});
/** El tiquete: una columna virtual que cuenta sus mensajes. */
const TicketSchema = defineSchema({
  columns: {
    id: { type: "string", pk },
    titulo: { type: "string" },
    qmensajes: { type: "int", virtual },
  },
});
class Message extends pojoOf(MessageSchema) {}
class Ticket extends pojoOf(TicketSchema) {}

/** La cuenta de mensajes de un tiquete, en Kysely (la tabla y las columnas ajenas, citadas y con el caso del motor). */
function messagesOfTicket(h: { sub(tabla: string): any; ref(calificador: string, field: string): any; kysely: any; alias: string; table: string }): any {
  const tabla = "prueba_mensajes";
  const sub = h.sub(tabla)
    .select(h.kysely.fn.countAll().as("n"))
    .where(h.ref(tabla, "iref"), "=", h.ref(h.alias, "id"));
  return sql`${sub}`;
}

Deno.test("computed: la función con helpers arma la subconsulta en Kysely (y correlaciona con la fila)", async () => {
  const db = sqliteDatabase(":memory:", { identifierCase: "upper" });
  const ticket = defineEntity({ pojo: Ticket, name: "prueba.tique", singular: "tique", plural: "tiques", table: "prueba_tiques" });
  const message = defineEntity({ pojo: Message, name: "prueba.mensaje", singular: "mensaje", plural: "mensajes", table: "prueba_mensajes" });
  const ctrl = new ServerController(ticket, { db, computed: { qmensajes: (h) => messagesOfTicket(h) } });
  const ctrlMessages = new ServerController(message, { db });
  await ctrl.seed();
  await ctrlMessages.seed();
  await ctrl.post({ id: "t1", titulo: "uno" });
  await ctrl.post({ id: "t2", titulo: "dos" });
  await ctrlMessages.post({ tdespacio: "tks", iref: "t1", imensaje: "1" });
  await ctrlMessages.post({ tdespacio: "tks", iref: "t1", imensaje: "1.1" });
  await ctrlMessages.post({ tdespacio: "tks", iref: "t2", imensaje: "1" });
  const tickets = await ctrl.query({});
  const porId = new Map(tickets.map((t) => [String((t as { id: string }).id), Number((t as { qmensajes: number }).qmensajes)]));
  assertEquals(porId.get("t1"), 2);
  assertEquals(porId.get("t2"), 1);
});

Deno.test("computed: la forma de texto y la de variantes por motor siguen valiendo", async () => {
  const db = sqliteDatabase(":memory:");
  const ticket = defineEntity({ pojo: Ticket, name: "prueba.tique2", singular: "tique2", plural: "tiques2", table: "prueba_tiques2" });
  const ctrl = new ServerController(ticket, { db, computed: { qmensajes: { sqlite: "1", pg: "1", mysql: "1", mssql: "1" } } });
  await ctrl.seed();
  await ctrl.post({ id: "t1", titulo: "uno" });
  const row = await ctrl.get({ id: "t1" });
  assertEquals(Number((row as { qmensajes: number }).qmensajes), 1);
});
