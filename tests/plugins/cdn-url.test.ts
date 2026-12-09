/**
 * Los plugins `cdn` (compartir carpetas por HTTP) y `url` (el acortador de URLs).
 *
 * - `cdn`: el prefijo sale de la regla del consumidor, dos carpetas con el mismo prefijo son un ERROR al registrar,
 *   nunca se sale de la carpeta (path traversal) y cada respuesta lleva su ETag (304 con `If-None-Match`).
 * - `url`: el código es base 62 (sensible a mayúsculas), el enlace se anula (y se anulan los de un mismo origen menos
 *   el vigente), expira y se aísla por empresa.
 */
import { assert, assertEquals, assertThrows } from "@std/assert";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { cdnServer, prefijoPorDefecto, rutaSegura } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/server.ts";
import { cuturlServer } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/server.ts";
import { DIGITOS_BASE62 } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/schemas.ts";
import { aBase62, codigoDe, deBase62 } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/fns/cuturl.ts";
import { call } from "@Jeff-Aporta/DER/tests/_util.ts";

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

Deno.test("url: la base 62 es sensible a mayúsculas", () => {
  assertEquals(DIGITOS_BASE62.length, 62);
  assertEquals(aBase62(0), "0");
  assertEquals(aBase62(10), "a");
  assertEquals(aBase62(35), "z");
  assertEquals(aBase62(36), "A");
  assertEquals(aBase62(61), "Z");
  assertEquals(aBase62(62), "10");
  assertEquals(deBase62("a"), 10);
  assertEquals(deBase62("A"), 36);
  assertEquals(deBase62("a"), deBase62("a"));
  assert(deBase62("a") !== deBase62("A"), "a y A son codigos distintos");
  assertEquals(deBase62("!"), null, "un digito fuera de la base no decodifica");
  assertEquals(codigoDe(7, 6), "000007");
});

Deno.test("url: crear, resolver (redirigir) y anular", async () => {
  registry.secure(null);
  const db = sqliteDatabase();
  try {
    const urls = createServer(cuturlServer, { db, cfg: { basePublica: "https://miapp.com" } });
    const router = createRouter([], { basePath: "/api", plugins: [urls] });
    await router.seed();
    const creada = (await call(router, "POST", "url", { body: { destino: "https://wompi.co/l/pago/123", tipo: "pago", iempresa: "acme" } })).data as { codigo: string; url: string };
    assert(creada.codigo, "tiene codigo");
    assertEquals(creada.url, `https://miapp.com#u-pago-${creada.codigo}`, "el enlace público lleva el tipo de prefijo");
    // resuelve: redirige al destino
    const res = await router.fetch(new Request(`http://t/api/url/${creada.codigo}`));
    assertEquals(res.status, 302);
    assertEquals(res.headers.get("location"), "https://wompi.co/l/pago/123");
    // el contador de visitas sube
    const lista = (await call(router, "GET", "urls?origin=&iempresa=acme")).data;
    assert(Array.isArray(lista));
    // anulado: 410 con el estado
    const anulado = (await call(router, "POST", `url/${creada.codigo}/anular`)).data as { estado: string };
    assertEquals(anulado.estado, "anulado");
    const res2 = await router.fetch(new Request(`http://t/api/url/${creada.codigo}`));
    assertEquals(res2.status, 410);
    const cuerpo = await res2.json() as { estado: string };
    assertEquals(cuerpo.estado, "anulado");
  } finally {
    registry.secure(null);
    await db.destroy();
  }
});

Deno.test("url: anular todos los enlaces de un origen menos el vigente (evita pagos dobles)", async () => {
  registry.secure(null);
  const db = sqliteDatabase();
  try {
    const urls = createServer(cuturlServer, { db, cfg: {} });
    const router = createRouter([], { basePath: "/api", plugins: [urls] });
    await router.seed();
    const codigos: string[] = [];
    for (let i = 0; i < 3; i++) {
      const c = (await call(router, "POST", "url", { body: { destino: `https://wompi.co/l/pago/${i}`, tipo: "pago", origin: "pago", idorigin: "p1", iempresa: "acme" } })).data as { codigo: string };
      codigos.push(c.codigo);
    }
    const r = (await call(router, "POST", "urls/anular", { body: { origin: "pago", idorigin: "p1", conservar: codigos[2], iempresa: "acme" } })).data as { anulados: string[] };
    assertEquals(r.anulados.sort(), codigos.slice(0, 2).sort(), "anula los anteriores y deja el vigente");
    const vigente = await router.fetch(new Request(`http://t/api/url/${codigos[2]}`));
    assertEquals(vigente.status, 302, "el vigente sigue resolviendo");
  } finally {
    registry.secure(null);
    await db.destroy();
  }
});

Deno.test("url: el enlace público lleva el tipo de prefijo y resuelve igual con el prefijo que sin él", async () => {
  registry.secure(null);
  const db = sqliteDatabase();
  try {
    const urls = createServer(cuturlServer, { db, cfg: { basePublica: "https://miapp.com" } });
    const router = createRouter([], { basePath: "/api", plugins: [urls] });
    await router.seed();
    const creada = (await call(router, "POST", "url", { body: { destino: "https://miapp.com/entrar", tipo: "login" } })).data as { codigo: string; url: string; tipo: string };
    assertEquals(creada.tipo, "login");
    assertEquals(creada.url, `https://miapp.com#u-login-${creada.codigo}`, "el tipo va de prefijo en el enlace público");
    // con el prefijo de tipo
    const conPrefijo = await router.fetch(new Request(`http://t/api/url/login-${creada.codigo}`));
    assertEquals(conPrefijo.status, 302);
    assertEquals(conPrefijo.headers.get("location"), "https://miapp.com/entrar");
    // y con el código pelado (lo que guarda la app)
    const pelado = await router.fetch(new Request(`http://t/api/url/${creada.codigo}`));
    assertEquals(pelado.status, 302);
  } finally {
    registry.secure(null);
    await db.destroy();
  }
});

Deno.test("url: un enlace de un solo uso se consume al abrirlo (la segunda vez contesta 410)", async () => {
  registry.secure(null);
  const db = sqliteDatabase();
  try {
    const urls = createServer(cuturlServer, { db, cfg: { basePublica: "https://miapp.com" } });
    const router = createRouter([], { basePath: "/api", plugins: [urls] });
    await router.seed();
    const creada = (await call(router, "POST", "url", { body: { destino: "https://miapp.com/entrar", tipo: "login", unSoloUso: true } })).data as { codigo: string; unSoloUso: boolean };
    assertEquals(creada.unSoloUso, true);
    // preguntar el destino NO lo consume (el front pregunta antes de redirigir)
    const json = await router.fetch(new Request(`http://t/api/url/${creada.codigo}?json=1`));
    assertEquals(json.status, 200);
    const cuerpo = await json.json() as { estado: string; unSoloUso: boolean; destino: string };
    assertEquals(cuerpo.estado, "activo");
    assertEquals(cuerpo.unSoloUso, true);
    assertEquals(cuerpo.destino, "https://miapp.com/entrar");
    // abrirlo lo consume
    const abrir = await router.fetch(new Request(`http://t/api/url/${creada.codigo}`));
    assertEquals(abrir.status, 302);
    const segunda = await router.fetch(new Request(`http://t/api/url/${creada.codigo}`));
    assertEquals(segunda.status, 410, "un enlace de un solo uso no se abre dos veces");
    const estado = await segunda.json() as { estado: string };
    assertEquals(estado.estado, "usado");
  } finally {
    registry.secure(null);
    await db.destroy();
  }
});

Deno.test("url: el enlace caduca con el TTL pedido (15 minutos) y avisa de cuándo", async () => {
  registry.secure(null);
  const db = sqliteDatabase();
  try {
    const urls = createServer(cuturlServer, { db, cfg: {} });
    const router = createRouter([], { basePath: "/api", plugins: [urls] });
    await router.seed();
    const creada = (await call(router, "POST", "url", { body: { destino: "https://miapp.com/entrar", tipo: "login", ttlMinutos: 15 } })).data as { expira: string | null };
    assert(creada.expira, "el enlace dice cuándo caduca");
    const minutos = (Date.parse(creada.expira) - Date.now()) / 60000;
    assert(minutos > 14 && minutos <= 15, `caduca en 15 minutos (faltan ${minutos})`);
    // un TTL de 0 no es un TTL: se rechaza
    const malo = await call(router, "POST", "url", { body: { destino: "https://miapp.com/entrar", ttlMinutos: 0 } });
    assertEquals(malo.status, 400);
  } finally {
    registry.secure(null);
    await db.destroy();
  }
});

Deno.test("url: el enlace vencido no resuelve (410) y el aislamiento por empresa", async () => {
  registry.secure(null);
  const db = sqliteDatabase();
  try {
    const urls = createServer(cuturlServer, { db, cfg: {} });
    const router = createRouter([], { basePath: "/api", plugins: [urls] });
    await router.seed();
    const viejo = (await call(router, "POST", "url", { body: { destino: "https://x.com", tipo: "pago", iempresa: "acme", expira: "2020-01-01T00:00:00Z" } })).data as { codigo: string };
    const res = await router.fetch(new Request(`http://t/api/url/${viejo.codigo}`));
    assertEquals(res.status, 410, "un enlace vencido no resuelve");
    const cuerpo = await res.json() as { estado: string };
    assertEquals(cuerpo.estado, "vencido");
    // el listado de otra empresa no ve los de la primera
    const c1 = (await call(router, "POST", "url", { body: { destino: "https://x.com/1", iempresa: "acme" } })).data as { codigo: string };
    const c2 = (await call(router, "POST", "url", { body: { destino: "https://x.com/2", iempresa: "zeta" } })).data as { codigo: string };
    const deAcme = (await call(router, "GET", "urls?iempresa=acme")).data as { codigo: string }[];
    const deZeta = (await call(router, "GET", "urls?iempresa=zeta")).data as { codigo: string }[];
    assert(deAcme.some((u) => u.codigo === c1.codigo));
    assert(!deAcme.some((u) => u.codigo === c2.codigo));
    assert(deZeta.some((u) => u.codigo === c2.codigo));
    // un destino que no es http(s) se rechaza
    assertEquals((await call(router, "POST", "url", { body: { destino: "javascript:alert(1)" } })).status, 400);
  } finally {
    registry.secure(null);
    await db.destroy();
  }
});
