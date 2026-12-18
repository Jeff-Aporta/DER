/**
 * Pruebas de caja negra de los módulos de public-controllers: lo que sirve `GET public-controllers/<modulo>.<hash>.js`
 * se importa en un runtime AISLADO (un directorio temporal: el núcleo es otra instancia de DER, como en un navegador) y
 * `crear()` devuelve el plugin de `createClient`; sus llamadas van de verdad contra el Router de pruebas.
 */
import { assert, assertEquals } from "@std/assert";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { ClientPlugin, ClientPluginConfig } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import type { Router } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { publicControllersServer } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/server.ts";
import type { PublicControllers } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";
import { identityServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-identity/index.ts";
import { identityCfg } from "@Jeff-Aporta/DER/tests/_util.ts";
import { mount, pedir } from "@Jeff-Aporta/DER/tests/public-controllers/_api.ts";

/** Un módulo importado del endpoint: `crear(config)` y `nombre`. */
type ModuleImportado = { crear(config: ClientPluginConfig): ClientPlugin; nombre: string };

/** El núcleo importado (otra instancia de DER): su registro global. */
type CoreImportado = { registry: { entities(): { key: string }[] } };

/** El manifiesto que sirve el endpoint. */
async function manifiestoOf(router: Router): Promise<PublicControllers> {
  const res = await pedir(router, "public-controllers");
  assertEquals(res.status, 200);
  return JSON.parse(await res.text()) as PublicControllers;
}

/** Importa los módulos pedidos en un directorio temporal, con el núcleo que declara el manifiesto (como lo haría un navegador). */
async function importar(
  router: Router,
  manifiesto: PublicControllers,
  names: string[],
): Promise<{ modulos: Record<string, ModuleImportado>; nucleo: CoreImportado; textos: string[] }> {
  const dir = await Deno.makeTempDir({ prefix: "public-controllers-" });
  const file = (url: string): string => url.split("/").at(-1) ?? "";
  const core = file(manifiesto.core.url);
  const res = await pedir(router, manifiesto.core.url);
  assertEquals(res.status, 200);
  const textCore = await res.text();
  await Deno.writeTextFile(join(dir, core), textCore);
  const modules: Record<string, ModuleImportado> = {};
  const textos = [textCore];
  for (const name of names) {
    const module = manifiesto.modulos.find((m) => m.nombre === name);
    assert(module, `el manifiesto no tiene el módulo ${name}`);
    const respuesta = await pedir(router, module.url);
    assertEquals(respuesta.status, 200);
    const text = await respuesta.text();
    assert(text.includes(`from "./${core}"`), `el módulo ${name} importa el núcleo por su URL con hash`);
    const route = join(dir, file(module.url));
    await Deno.writeTextFile(route, text);
    textos.push(text);
    modules[name] = await import(pathToFileURL(route).href);
  }
  const importado: CoreImportado = await import(pathToFileURL(join(dir, core)).href);
  return { modulos: modules, nucleo: importado, textos };
}

/** La configuración de un plugin de cliente contra el Router de pruebas. */
function configOf(router: Router): ClientPluginConfig {
  return { baseUrl: "http://t/api", fetch: (url, init) => router.fetch(new Request(url, init)) };
}

Deno.test("public-controllers: un módulo servido se importa y crear() devuelve el plugin de createClient", async () => {
  const { router, cerrar: close } = await mount();
  const manifiesto = await manifiestoOf(router);
  const { modulos: modules } = await importar(router, manifiesto, ["prueba"]);
  const importado = modules["prueba"];
  assert(importado, "el módulo se importa");
  const plugin = importado.crear(configOf(router));
  assertEquals(importado.nombre, "prueba");
  assertEquals(plugin.name, "prueba");
  assertEquals(plugin.token, null);
  assertEquals(typeof plugin.call, "function");
  assertEquals(typeof plugin.request, "function");
  assertEquals(typeof plugin["saludar"], "function", "la op autocontenida quedó como método del plugin");
  assertEquals(plugin["saludarGritando"], undefined, "la op que usa un auxiliar del plugin no se emite");
  const creado = await plugin.controllers["cosas"]!.post({ nombre: "casa" });
  assertEquals(creado.nombre, "casa", "el POST va al Router de pruebas y vuelve como pojo");
  const list = await plugin.controllers["cosas"]!.list();
  assertEquals(list.length, 1);
  assertEquals(list[0]!.nombre, "casa");
  assertEquals(await plugin.call("salud"), { ok: true }, "call() llega a la ruta irregular");
  assertEquals(await plugin["saludar"]("ana"), { ok: true, saludado: true }, "la op llega a su path");
  plugin.setToken("t-123");
  assertEquals(plugin.token, "t-123");
  assertEquals(new Headers(await plugin.headers()).get("authorization"), "Bearer t-123");
  await close();
});

Deno.test("public-controllers: el núcleo se sirve una sola vez y los módulos no duplican el registro", async () => {
  const { router, cerrar: close } = await mount();
  const manifiesto = await manifiestoOf(router);
  const { modulos: modules, nucleo, textos } = await importar(router, manifiesto, ["prueba", "dominio"]);
  const config = configOf(router);
  const uno = modules["prueba"]!.crear(config);
  const dos = modules["prueba"]!.crear(config);
  assertEquals(
    uno.controllers["cosas"]!.entity,
    dos.controllers["cosas"]!.entity,
    "la segunda vez reusa la entidad ya registrada",
  );
  const own = modules["dominio"]!.crear(config);
  assert(own.controllers["dominio.propia"], "el módulo del dominio trae su entidad");
  assertEquals(
    nucleo.registry.entities().map((e) => e.key).sort(),
    ["pc_cosas", "pc_propias"],
    "un solo registro: cada plural una vez",
  );
  assertEquals(
    textos.filter((t) => t.startsWith("/* der=")).length,
    1,
    "el núcleo está una sola vez (los módulos lo importan, no lo copian)",
  );
  const core = manifiesto.core;
  assertEquals(
    manifiesto.modulos.filter((m) => m.url === core.url).length,
    0,
    "el manifiesto declara un único núcleo",
  );
  await close();
});

Deno.test("public-controllers: un módulo de un plugin de DER conserva sus ops (login real contra el Router)", async () => {
  registry.secure(null);
  const db = sqliteDatabase();
  const identity = createServer(identityServer, { db, cfg: identityCfg(), env: {} });
  const publico = createServer(publicControllersServer, { db, cfg: {} });
  const router = createRouter([], { basePath: "/api", plugins: [identity, publico] });
  await router.seed();
  const manifiesto = await manifiestoOf(router);
  const { modulos: modules } = await importar(router, manifiesto, ["identity"]);
  const plugin = modules["identity"]!.crear(configOf(router));
  const result = await plugin["login"]({ usuario: "admin", password: "admin-12345" });
  assert(
    typeof result.token === "string" && result.token.length > 0,
    "el login pasa por el Zod del cliente y llega al servidor",
  );
  assertEquals(plugin.token, result.token, "y la op guarda el token");
  assertEquals(
    typeof plugin["logout"],
    "function",
    "la op que usa un auxiliar del plugin (cerrarSesion) la aporta el núcleo",
  );
  const module = manifiesto.modulos.find((m) => m.nombre === "identity");
  assert(module);
  assertEquals(module.acciones.filter((o) => !o.emitido), [], "todas las acciones del plugin quedan como métodos");
  assert(module.entidades.includes("identity.usuarios"), "la entidad publicada del plugin (por su nombre)");
  registry.secure(null);
  await db.destroy();
});

Deno.test("public-controllers: el núcleo y los módulos se sirven como text/javascript, con ETag, 304 y caché inmutable", async () => {
  const { router, cerrar: close } = await mount();
  const manifiesto = await manifiestoOf(router);
  for (const url of [manifiesto.core.url, ...manifiesto.modulos.map((m) => m.url)]) {
    const res = await pedir(router, url);
    assertEquals(res.status, 200, url);
    assertEquals(res.headers.get("content-type"), "text/javascript", url);
    assertEquals(res.headers.get("x-content-type-options"), "nosniff", url);
    assert(res.headers.get("cache-control")?.includes("immutable"), url);
    assert(Number(res.headers.get("content-length")) > 0, url);
    const etag = res.headers.get("etag");
    assert(etag && etag.length > 2, `${url} trae ETag`);
    const revalidado = await pedir(router, url, { "if-none-match": etag ?? "" });
    assertEquals(revalidado.status, 304, url);
    assertEquals(await revalidado.text(), "", url);
  }
  await close();
});

Deno.test("public-controllers: el núcleo versionado (core.js) exporta lo que los módulos importan y trae los plugins de DER", async () => {
  const folder = new URL("../../src/02-controllers/public-controllers/", import.meta.url);
  const text = await Deno.readTextFile(new URL("core.js", folder));
  const header = /^\/\* der=(\S+) zod=(\S+) plugins=(\S*) \*\//.exec(text);
  assert(header, "core.js declara de qué DER y zod salió y qué plugins trae");
  const client = await import("@Jeff-Aporta/DER/src/03-plugins/client.ts");
  const esPlugin = (v: unknown): v is { name: string } =>
    typeof v === "object" && v !== null && "name" in v && typeof v.name === "string" &&
    Object.keys(v).every((k) =>
      k === "name" || k === "singular" || k === "plural" || k === "alias" || k === "entities" || k === "irregularPaths" || k === "rootPaths" || k === "mcp" || k === "description" || k === "groups"
    );
  const names = [...new Set(Object.values(client).filter(esPlugin).map((p) => p.name))].sort();
  assertEquals(
    header[3]?.split(",").sort(),
    names,
    "core.js se construye con `deno task public-controllers:core`",
  );
  const core: Record<string, unknown> = await import(new URL("core.js", folder).href);
  for (
    const name of [
      "createClient",
      "mergeDefinition",
      "instalarAcciones",
      "plugins",
      "z",
      "registry",
      "encodeQuery",
    ]
  ) {
    assert(core[name] !== undefined, `core.js no exporta ${name}`);
  }
});
