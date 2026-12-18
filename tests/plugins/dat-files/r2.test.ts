/**
 * Helper R2 sin red: caducidad de 72 horas, lectura, borrado al vencer y purga de objetos vencidos.
 */
import { assertEquals } from "@std/assert";
import { META_EXPIRES_R2, TTL_R2_72H, r2Storage, r2CronHandler, r2PurgeExpired } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { R2BucketLike, R2ObjectLike } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { StorageFiles } from "@Jeff-Aporta/DER/src/03-plugins/04-data/dat-files/index.ts";

/** R2 simulado en memoria. */
function r2Falso(clock: { ahora: number }): R2BucketLike {
  const objects = new Map<string, R2ObjectLike>();
  return {
    put(key: string, value: Uint8Array, options) {
      const body = new Uint8Array(value);
      objects.set(key, {
        key,
        size: body.length,
        uploaded: new Date(clock.ahora),
        ...(options?.httpMetadata !== undefined ? { httpMetadata: options.httpMetadata } : {}),
        ...(options?.customMetadata !== undefined ? { customMetadata: options.customMetadata } : {}),
        body: new ReadableStream({ start(controller) { controller.enqueue(body); controller.close(); } }),
      });
      return Promise.resolve(objects.get(key));
    },
    get(key: string) { return Promise.resolve(objects.get(key) ?? null); },
    delete(key: string | string[]) {
      for (const k of Array.isArray(key) ? key : [key]) objects.delete(k);
      return Promise.resolve();
    },
    list(options) {
      const todos = [...objects.values()].filter((o) => !options?.prefix || o.key.startsWith(options.prefix));
      return Promise.resolve({ objects: todos, truncated: false });
    },
  };
}

Deno.test("r2: subir y bajar guarda mime, bytes y caducidad de 72 horas", async () => {
  const clock = { ahora: Date.parse("2026-11-13T12:00:00.000Z") };
  const bucket = r2Falso(clock);
  const storage = r2Storage(bucket, { now: () => clock.ahora });
  const descriptor = await storage.subirConCaducidad("canal/2026/11/a.txt", new TextEncoder().encode("hola"), { mime: "text/plain", nombre: "a.txt" });
  assertEquals(descriptor.bytes, 4);
  assertEquals(descriptor.mime, "text/plain");
  assertEquals(descriptor.expira, new Date(clock.ahora + TTL_R2_72H * 1000).toISOString());
  const bajada = await storage.bajar("canal/2026/11/a.txt");
  assertEquals(bajada?.mime, "text/plain");
  assertEquals(bajada?.bytes, 4);
  assertEquals(await new Response(bajada?.cuerpo).text(), "hola");
});

Deno.test("r2: un objeto vencido no se baja y se borra", async () => {
  const clock = { ahora: Date.parse("2026-11-13T12:00:00.000Z") };
  const bucket = r2Falso(clock);
  const storage = r2Storage(bucket, { now: () => clock.ahora });
  await storage.subirConCaducidad("viejo", new Uint8Array([1]), { mime: "application/octet-stream", nombre: "x", ttlSeg: 1 });
  clock.ahora += 2000;
  assertEquals(await storage.bajar("viejo"), null);
  assertEquals(await bucket.get("viejo"), null);
});

Deno.test("r2: la purga borra los vencidos y el helper encaja con AlmacenArchivos", async () => {
  const clock = { ahora: Date.parse("2026-11-13T12:00:00.000Z") };
  const bucket = r2Falso(clock);
  const storage: StorageFiles = r2Storage(bucket, { now: () => clock.ahora });
  await storage.subir("a", new Uint8Array([1]), { mime: "text/plain", nombre: "a" });
  await storage.subir("b", new Uint8Array([2]), { mime: "text/plain", nombre: "b" });
  clock.ahora += TTL_R2_72H * 1000 + 1;
  const result = await r2CronHandler(bucket, { now: () => clock.ahora })();
  assertEquals(result, { escaneados: 2, borrados: 2 });
  assertEquals(await bucket.get("a"), null);
  assertEquals(await bucket.get("b"), null);
});

Deno.test("r2: el metadato de caducidad es epoch en segundos", async () => {
  const clock = { ahora: Date.parse("2026-11-13T12:00:00.000Z") };
  const bucket = r2Falso(clock);
  const storage = r2Storage(bucket, { now: () => clock.ahora });
  await storage.subir("a", new Uint8Array([1]), { mime: "text/plain", nombre: "a" });
  const object = await bucket.get("a");
  assertEquals(Number(object?.customMetadata?.[META_EXPIRES_R2]), Math.floor((clock.ahora + TTL_R2_72H * 1000) / 1000));
  assertEquals((await r2PurgeExpired(bucket, { now: () => clock.ahora })).borrados, 0);
});
