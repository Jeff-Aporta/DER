/**
 * Tests del almacen en disco (el transversales de los ficheros que NO viven en R2).
 */
import { assertEquals, assertExists } from "@std/assert";
import { diskStorage, purgeDisk, routeOf } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";

async function folderTemporal(): Promise<string> {
  const dir = await Deno.makeTempDir({ prefix: "der-disco-" });
  return dir;
}

Deno.test("disco: sube, baja y borra", async () => {
  const dir = await folderTemporal();
  const storage = diskStorage(dir);
  await storage.subir("voz/nota.ogg", new TextEncoder().encode("AUDIO"), { mime: "audio/ogg", nombre: "nota.ogg" });
  const b = await storage.bajar("voz/nota.ogg");
  assertExists(b);
  assertEquals(new TextDecoder().decode(b.cuerpo as Uint8Array), "AUDIO");
  assertEquals(b.mime, "audio/ogg");
  await storage.borrar("voz/nota.ogg");
  assertEquals(await storage.bajar("voz/nota.ogg"), null);
  await Deno.remove(dir, { recursive: true });
});

Deno.test("disco: la clave no puede salir de la carpeta", async () => {
  const dir = await folderTemporal();
  const storage = diskStorage(dir);
  await storage.subir("../../escapado.txt", new TextEncoder().encode("x"), { mime: "text/plain", nombre: "x.txt" });
  assertExists(await Deno.stat(routeOf(dir, "../../escapado.txt")));
  assertEquals(await Deno.stat(dir + "/escapado.txt").then(() => true).catch(() => false), true);
  await Deno.remove(dir, { recursive: true });
});

Deno.test("disco: el objeto caduca a los 30 dias y la purga lo borra", async () => {
  const dir = await folderTemporal();
  const storage = diskStorage(dir, { ttlSeg: 30 * 86400 });
  await storage.subir("viejo.txt", new TextEncoder().encode("x"), { mime: "text/plain", nombre: "viejo.txt" });
  const expires = await storage.expiracion("viejo.txt");
  const days = Math.round((expires * 1000 - Date.now()) / 86400000);
  assertEquals(days, 30);
  // Todavia no ha caducado: la purga no lo toca.
  const antes = await purgeDisk(dir, { ttlSeg: 30 * 86400 });
  assertEquals(antes.borrados, 0);
  assertEquals(antes.escaneados, 1);
  // Pasado el plazo, la purga lo borra.
  const despues = await purgeDisk(dir, { ttlSeg: 30 * 86400, ahora: () => Date.now() + 31 * 86400000 });
  assertEquals(despues.borrados, 1);
  assertEquals(await storage.bajar("viejo.txt"), null);
  await Deno.remove(dir, { recursive: true });
});
