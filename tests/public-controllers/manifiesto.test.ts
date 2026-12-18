/**
 * Pruebas de caja negra del manifiesto de public-controllers: qué sirve `GET public-controllers` (el contrato del
 * servidor + el núcleo + los módulos), su versión, su ETag y que nada de lo que el servidor no publica sale.
 */
import { assert, assertEquals } from "@std/assert";
import type { Router } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import type { PublicControllers } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";
import { ZPublicControllers } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";
import {
  COLUMNS,
  BRAND_AUXILIAR,
  BRANDS_SENSIBLES,
  mount,
  pedir,
} from "@Jeff-Aporta/DER/tests/public-controllers/_api.ts";

/** El manifiesto que sirve el endpoint. */
async function manifiestoOf(router: Router): Promise<PublicControllers> {
  const res = await pedir(router, "public-controllers");
  assertEquals(res.status, 200);
  return JSON.parse(await res.text()) as PublicControllers;
}

Deno.test("public-controllers: el manifiesto se sirve, su forma valida con Zod y lista el núcleo y los módulos", async () => {
  const { router, cerrar: close } = await mount();
  const res = await pedir(router, "public-controllers");
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("content-type"), "application/json");
  const text = await res.text();
  const parsed = ZPublicControllers.safeParse(JSON.parse(text));
  assert(parsed.success, parsed.success ? "" : parsed.error.message);
  const m = parsed.data;
  assertEquals(m.basePath, "/api");
  assertEquals(m.version.length, 64, "sha256 en hexadecimal");
  assert(m.generado.length > 0);
  assert(m.core.url.startsWith("public-controllers/core.") && m.core.url.endsWith(".js"), m.core.url);
  assert(m.core.etag.startsWith('"') && m.core.etag.endsWith('"'), m.core.etag);
  assert(m.core.bytes > 1000, "el núcleo trae DER + zod");
  assert(m.core.der.length > 0, "declara de qué DER salió");
  assertEquals(m.core.zod, "4.6.7");
  assertEquals(m.modulos.map((x) => x.nombre).sort(), ["dominio", "prueba", "public-controllers"]);
  const prueba = m.modulos.find((x) => x.nombre === "prueba");
  assert(prueba, "está el módulo del plugin de prueba");
  assert(prueba.url.startsWith("public-controllers/prueba.") && prueba.url.endsWith(".js"), prueba.url);
  assertEquals(prueba.entidades, ["pc.cosa"], "sólo la entidad que el servidor publica");
  assertEquals(prueba.rutas.map((r) => `${r.metodo} ${r.path} ${r.publica}`).sort(), [
    "GET pc/salud true",
    "POST pc_cosas/saludar true",
  ]);
  assertEquals(prueba.acciones.map((o) => `${o.nombre}:${o.emitido}:${(o.falta ?? []).join("+")}`).sort(), [
    "saludar:true:",
    "saludarGritando:false:auxiliarMayusculas",
  ]);
  const domain = m.modulos.find((x) => x.nombre === "dominio");
  assert(domain, "está el módulo de las entidades del consumidor");
  assertEquals(domain.entidades, ["dominio.propia"]);
  const cosa = m.entidades.find((e) => e.nombre === "pc.cosa");
  assert(cosa, "el manifiesto trae las entidades del contrato");
  assertEquals(cosa.rutas, {
    list: "pc_cosas",
    get: "pc_cosa/{id}",
    post: "pc_cosa",
    put: "pc_cosa/{id}",
    delete: "pc_cosa/{id}",
  });
  assertEquals(m.rutasExtra.map((r) => `${r.metodo} ${r.path}`).sort(), [
    "GET pc/salud",
    "GET public-controllers",
    "GET public-controllers/{*ruta}",
    "POST pc_cosas/saludar",
  ]);
  await close();
});

Deno.test("public-controllers: nada de lo que el servidor no publica aparece en el manifiesto ni en los módulos", async () => {
  const { router, cerrar: close } = await mount();
  const textManifiesto = await (await pedir(router, "public-controllers")).text();
  const m = JSON.parse(textManifiesto) as PublicControllers;
  const textos = [textManifiesto];
  for (const module of m.modulos) textos.push(await (await pedir(router, module.url)).text());
  for (const brand of BRANDS_SENSIBLES) {
    for (const texto of textos) {
      assert(!texto.includes(brand), `"${brand}" no debe aparecer en lo que se sirve`);
    }
  }
  for (const texto of textos.slice(1)) {
    assert(!texto.includes(BRAND_AUXILIAR), "el código de un auxiliar del plugin no viaja a ningún módulo");
  }
  const cosa = m.entidades.find((e) => e.nombre === "pc.cosa");
  assert(cosa);
  assertEquals(
    Object.keys(cosa.esquema.properties ?? {}).sort(),
    ["iapp", "id", "nombre"],
    "la columna oculta no sale del esquema",
  );
  assertEquals(
    m.entidades.some((e) => e.nombre === "pc.oculta"),
    false,
    "la entidad que el servidor no publica no sale",
  );
  const prueba = textos.find((t) => t.includes('módulo "prueba"')) ?? "";
  assert(prueba.includes('"table":"pc_cosas"'), "lo transversal sí sale");
  assert(prueba.includes('"path":"saludar"'), "el path sí sale");
  await close();
});

Deno.test("public-controllers: la versión cambia si cambia una definición y no cambia si nada cambia", async () => {
  const uno = await mount();
  const a = await manifiestoOf(uno.router);
  const b = await manifiestoOf(uno.router);
  assertEquals(a.version, b.version, "el mismo servidor da la misma versión");
  await uno.cerrar();
  const dos = await mount({
    id: { type: "int", pk: true, autoincrement: true },
    nombre: { type: "string", length: 60, nullable: false },
    iapp: { type: "string", length: 40 },
    secreto: { type: "string", length: 60 },
    extra: { type: "string", length: 10 },
  }, "2");
  const c = await manifiestoOf(dos.router);
  assert(a.version !== c.version, "un esquema distinto da otra versión");
  assert(
    a.modulos.find((x) => x.nombre === "prueba")?.etag !== c.modulos.find((x) => x.nombre === "prueba")?.etag,
    "y otro módulo",
  );
  await dos.cerrar();
});

Deno.test("public-controllers: el manifiesto se revalida (ETag + 304) y un archivo que no existe es 404", async () => {
  const { router, cerrar: close } = await mount();
  const res = await pedir(router, "public-controllers");
  const etag = res.headers.get("etag");
  assert(etag && etag.length > 2, "el manifiesto trae ETag");
  assertEquals(res.headers.get("cache-control"), "no-cache", "se revalida en cada arranque");
  const revalidado = await pedir(router, "public-controllers", { "if-none-match": etag ?? "" });
  assertEquals(revalidado.status, 304);
  assertEquals(await revalidado.text(), "");
  const withoutCondition = await pedir(router, "public-controllers", { "if-none-match": '"otra-cosa"' });
  assertEquals(withoutCondition.status, 200);
  const noExists = await pedir(router, "public-controllers/core.no-existe.js");
  assertEquals(noExists.status, 404);
  const fuera = await pedir(router, "public-controllers/../deno.json");
  assertEquals(fuera.status, 404);
  await close();
});

Deno.test("public-controllers: las respuestas traen CORS (el del Router cuando está activo) y nosniff", async () => {
  const withoutCors = await mount();
  const m = await manifiestoOf(withoutCors.router);
  const res = await pedir(withoutCors.router, m.modulos[0]?.url ?? "");
  assertEquals(
    res.headers.get("access-control-allow-origin"),
    "*",
    "sin cors en el Router, el endpoint es público",
  );
  assertEquals(res.headers.get("x-content-type-options"), "nosniff");
  await withoutCors.cerrar();
  const conCors = await mount(COLUMNS, "3", true);
  const res2 = await pedir(conCors.router, "public-controllers");
  assertEquals(res2.headers.get("access-control-allow-origin"), "*");
  assertEquals(
    res2.headers.get("access-control-allow-methods"),
    "GET, POST, PUT, DELETE, PATCH, OPTIONS",
    "las cabeceras del Router mandan",
  );
  const module = await pedir(conCors.router, (await manifiestoOf(conCors.router)).modulos[0]?.url ?? "");
  assertEquals(module.headers.get("access-control-allow-origin"), "*");
  await conCors.cerrar();
});
