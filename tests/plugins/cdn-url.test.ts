/**
 * El plugin `cdn` (compartir carpetas por HTTP).
 *
 * - El prefijo sale de la regla del consumidor, dos carpetas con el mismo prefijo son un ERROR al registrar, nunca se
 *   sale de la carpeta (path traversal) y cada respuesta lleva su ETag (304 con `If-None-Match`).
 *
 * El acortador de URLs (`cuturl`) tiene sus pruebas en `tests/plugins/cuturl-gateway.test.ts` (el GATEWAY `/x/<id>`).
 */
import { assert, assertEquals, assertThrows } from "@std/assert";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { cdnServer, prefijoPorDefecto, rutaSegura } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/server.ts";

/** Un almacén de mentira: un mapa de ruta → bytes. */
function almacenDe(archivos: Record<string, string>): { leer(ruta: string): Promise<{ bytes: Uint8Array; mime: string } | null> } {
  return {
    leer(ruta: string) {
      const txt = archivos[ruta];
      if (txt === undefined) return Promise.resolve(null);
      return Promise.resolve({ bytes: new TextEncoder().encode(txt), mime: ruta.endsWith(".html") ? "text/html; charset=utf-8" : "text/plain; charset=utf-8" });
    },
  };
}

/** API con el plugin `cdn` sobre un router real. */
async function montarCdn(carpetas: { ruta: string; prefijo?: string}[], archivos: Record<string, string>, regla?: (c: { ruta: string; prefijo?: string}) => string) {
  registry.secure(null);
  const db = sqliteDatabase();
  const cdn = createServer(cdnServer, { db, cfg: { carpetas }, services: { almacen: almacenDe(archivos), ...(regla ? { prefijo: regla } : {}) } });
  const router = createRouter([], { basePath: "/api", plugins: [cdn] });
  await router.seed();
  return { db, router, cdn, cerrar: async () => { registry.secure(null); await db.destroy(); } };
}

Deno.test("cdn: el prefijo por defecto es la unión de las dos últimas carpetas", () => {
  assertEquals(prefijoPorDefecto({ ruta: "dist/cdn/iswc-diagrams" }), "cdn-iswc-diagrams");
  assertEquals(prefijoPorDefecto({ ruta: "a/b/c" }), "b-c");
  assertEquals(prefijoPorDefecto({ ruta: "sola" }), "sola");
});

Deno.test("cdn: la regla del consumidor manda sobre el prefijo por defecto", async () => {
  const { router, cerrar } = await montarCdn([{ ruta: "dist/cdn/iswc-diagrams" }], { "dist/cdn/iswc-diagrams/index.html": "<h1>hola</h1>" }, () => "iswc");
  try {
    const res = await router.fetch(new Request("http://t/api/cdn/iswc/index.html"));
    assertEquals(res.status, 200);
    assertEquals(await res.text(), "<h1>hola</h1>");
    assertEquals(res.headers.get("content-type"), "text/html; charset=utf-8");
  } finally {
    await cerrar();
  }
});

Deno.test("cdn: dos carpetas con el mismo prefijo son un error al registrar", async () => {
  registry.secure(null);
  const db = sqliteDatabase();
  try {
    // con la regla por defecto (las dos ultimas carpetas), dos carpetas con las mismas dos ultimas chocan
    assertThrows(
      () => createServer(cdnServer, { db, cfg: { carpetas: [{ ruta: "x/app/lib" }, { ruta: "y/app/lib" }] }, services: { almacen: almacenDe({}) } }),
      Error,
      "mismo prefijo",
    );
    // y tambien si el prefijo lo fija la propia carpeta
    assertThrows(
      () => createServer(cdnServer, { db, cfg: { carpetas: [{ ruta: "a", prefijo: "igual" }, { ruta: "b", prefijo: "igual" }] }, services: { almacen: almacenDe({}) } }),
      Error,
      "mismo prefijo",
    );
  } finally {
    registry.secure(null);
    await db.destroy();
  }
});

Deno.test("cdn: no se sale de la carpeta (path traversal) ni se listan directorios", async () => {
  const { router, cerrar } = await montarCdn([{ ruta: "dist/cdn/app", prefijo: "app" }], { "dist/cdn/app/index.html": "ok", "dist/cdn/otro/secreto.txt": "no" });
  try {
    const fuera = await router.fetch(new Request("http://t/api/cdn/app/../otro/secreto.txt"));
    assert(fuera.status === 400 || fuera.status === 404, `no se sale de la carpeta (${fuera.status})`);
    const vacio = await router.fetch(new Request("http://t/api/cdn/app/"));
    assert(vacio.status === 400 || vacio.status === 404, "no hay índice de directorio");
    const ok = await router.fetch(new Request("http://t/api/cdn/app/index.html"));
    assertEquals(ok.status, 200);
  } finally {
    await cerrar();
  }
});

Deno.test("cdn: el ETag y la caché (304 con If-None-Match)", async () => {
  const { router, cerrar } = await montarCdn([{ ruta: "dist/cdn/app", prefijo: "app" }], { "dist/cdn/app/a.js": "console.log(1)" });
  try {
    const uno = await router.fetch(new Request("http://t/api/cdn/app/a.js"));
    assertEquals(uno.status, 200);
    const etag = uno.headers.get("etag");
    assert(etag, "la respuesta lleva su ETag");
    assertEquals(uno.headers.get("cache-control"), "public, max-age=3600");
    const dos = await router.fetch(new Request("http://t/api/cdn/app/a.js", { headers: { "if-none-match": etag ?? "" } }));
    assertEquals(dos.status, 304);
    assertEquals(dos.headers.get("etag"), etag);
  } finally {
    await cerrar();
  }
});

Deno.test("cdn: la ruta relativa se valida antes de leer", () => {
  assertEquals(rutaSegura("a/b/c.js"), "a/b/c.js");
  assertEquals(rutaSegura("./a/b.js"), "a/b.js");
  assertEquals(rutaSegura("../a.js"), null);
  assertEquals(rutaSegura("/a.js"), null);
  assertEquals(rutaSegura("a/../../b.js"), null);
  assertEquals(rutaSegura(""), null);
});
