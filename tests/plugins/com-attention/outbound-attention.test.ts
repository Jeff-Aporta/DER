/**
 * El saliente que ya envio el canal: el bot respondio y el CRM tiene que verlo en la conversacion.
 */
import { assertEquals } from "@std/assert";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import { attentionServer } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-attention/index.ts";

Deno.test("atencion: el saliente que ya envio el canal queda en la conversacion con su id externo", async () => {
  const db = sqliteDatabase(":memory:");
  const p = createServer(attentionServer, { db, cfg: { canales: [{ iempresa: "acme", canal: "whatsapp", icuenta: "123", nombre: "Soporte" }] } } as never);
  await p.seed();
  const at = p as unknown as { registrarEntrante(i: unknown): Promise<{ nuevo: boolean; chat: { id: string } | null }>; registrarSaliente(i: unknown): Promise<{ nuevo: boolean; mensaje: { iexterno: string | null; direccion: string; estado: string } | null }>; mensajes(iempresa: string, ichat: string): Promise<{ direccion: string; texto: string | null; iexterno: string | null; estado: string }[]> };

  const e = await at.registrarEntrante({ canal: "whatsapp", icuenta: "123", cliente: { iexterno: "573100000000", nombre: "Ana" }, mensaje: { iexterno: "wamid-in-1", texto: "Hola" } });
  assertEquals(e.nuevo, true);

  const s = await at.registrarSaliente({ canal: "whatsapp", icuenta: "123", cliente: { iexterno: "573100000000" }, mensaje: { iexterno: "wamid-out-1", texto: "Buenas" } });
  assertEquals(s.nuevo, true);
  assertEquals(s.mensaje?.iexterno, "wamid-out-1");
  assertEquals(s.mensaje?.direccion, "saliente");
  assertEquals(s.mensaje?.estado, "enviado");

  // el mismo wamid dos veces: no se duplica
  const other = await at.registrarSaliente({ canal: "whatsapp", icuenta: "123", cliente: { iexterno: "573100000000" }, mensaje: { iexterno: "wamid-out-1", texto: "Buenas" } });
  assertEquals(other.nuevo, false);

  const messages = await at.mensajes("acme", e.chat!.id);
  assertEquals(messages.map((m) => m.direccion), ["entrante", "saliente"]);
  assertEquals(messages[1]?.iexterno, "wamid-out-1");
  await db.destroy();
});
