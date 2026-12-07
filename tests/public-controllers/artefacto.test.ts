/**
 * Pruebas del artefacto de public-controllers: build (`construirArtefacto`, lo que hace `deno task controllers:build`) y
 * runtime «si-falta» dan los mismos bytes; el artefacto íntegro y vigente se sirve tal cual; el viejo o manipulado se
 * regenera; `cfg.runtime` «nunca»/«siempre»; y los `.d.ts` que se sirven bastan para `deno check` de un front.
 */
import { assert, assertEquals, assertNotEquals } from "@std/assert";
import { construirArtefacto, leerArtefacto } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/server.ts";
import type { PublicControllers } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";
import { COLUMNAS, montar, pedir } from "@Jeff-Aporta/DER/tests/public-controllers/_api.ts";

/** El manifiesto que sirve el endpoint y de dónde salió (`x-der-origen`). */
async function servido(router: Parameters<typeof pedir>[0]): Promise<{ m: PublicControllers; origen: string | null; status: number }> {
  const res = await pedir(router, "public-controllers");
  const texto = await res.text();
  const m: PublicControllers = res.status === 200 ? JSON.parse(texto) : JSON.parse("null");
  return { m, origen: res.headers.get("x-der-origen"), status: res.status };
}

Deno.test("public-controllers: build y runtime «si-falta» dan los mismos bytes", async () => {
  let guardado: string | null = null;
  const { router, cerrar } = await montar(COLUMNAS, "_art1", false, {
    services: { guardar: (texto: string) => { guardado = texto; } },
  });
  const { m, origen } = await servido(router);
  assertEquals(origen, "generado", "sin artefacto, el runtime lo genera");
  const build = await construirArtefacto(router);
  assert(guardado !== null, "el runtime entrega el artefacto regenerado a services.guardar");
  assertEquals(guardado, build.texto, "mismos bytes en build y en runtime");
  assertEquals(m.version, build.version);
  await cerrar();
});

Deno.test("public-controllers: el artefacto íntegro y vigente se sirve; el manipulado o viejo se regenera", async () => {
  const base = await montar(COLUMNAS, "_art2");
  const { texto } = await construirArtefacto(base.router);
  await base.cerrar();
  const vigente = await montar(COLUMNAS, "_art2", false, { services: { artefacto: () => texto } });
  assertEquals((await servido(vigente.router)).origen, "artefacto");
  await vigente.cerrar();
  const manipulado = texto.replace("crear(config)", "crear(otro)");
  assertEquals(await leerArtefacto(manipulado), null, "el sha256 no cuadra");
  const roto = await montar(COLUMNAS, "_art2", false, { services: { artefacto: () => manipulado } });
  assertEquals((await servido(roto.router)).origen, "generado");
  await roto.cerrar();
  const otras = { ...COLUMNAS, nueva: { type: "string" as const, length: 10 } };
  const viejo = await montar(otras, "_art2b", false, { services: { artefacto: () => texto } });
  assertEquals((await servido(viejo.router)).origen, "generado", "la huella no coincide con lo montado");
  await viejo.cerrar();
});

Deno.test("public-controllers: cfg.runtime «nunca» exige el artefacto y «siempre» lo ignora", async () => {
  const nunca = await montar(COLUMNAS, "_art3", false, { cfg: { runtime: "nunca" } });
  assertEquals((await servido(nunca.router)).status, 500);
  await nunca.cerrar();
  const base = await montar(COLUMNAS, "_art4");
  const { texto } = await construirArtefacto(base.router);
  await base.cerrar();
  const siempre = await montar(COLUMNAS, "_art4", false, { cfg: { runtime: "siempre" }, services: { artefacto: () => texto } });
  assertEquals((await servido(siempre.router)).origen, "generado");
  await siempre.cerrar();
  const conNunca = await montar(COLUMNAS, "_art4", false, { cfg: { runtime: "nunca" }, services: { artefacto: () => texto } });
  assertEquals((await servido(conNunca.router)).origen, "artefacto");
  await conNunca.cerrar();
});

Deno.test("public-controllers: cada módulo trae su .d.ts (x-typescript-types) y basta para deno check de un front", async () => {
  const { router, cerrar } = await montar(COLUMNAS, "_art5");
  const { m } = await servido(router);
  const prueba = m.modulos.find((x) => x.nombre === "prueba");
  assert(prueba, "módulo prueba");
  const js = await pedir(router, prueba.url);
  await js.body?.cancel();
  assertEquals(js.headers.get("x-typescript-types"), `./${prueba.tipos.split("/").pop()}`);
  const dts = await pedir(router, prueba.tipos);
  assertEquals(dts.status, 200);
  assertEquals(dts.headers.get("content-type"), "application/typescript");
  const tipos = await dts.text();
  assert(tipos.includes("export declare function crear(config: ConfigCliente): Cliente;"), tipos);
  assert(tipos.includes("saludar(...args: unknown[]): Promise<unknown>;"), "la op emitida queda tipada");
  const servidor = Deno.serve({ port: 0, onListen() {} }, (req) => router.fetch(req));
  const dir = await Deno.makeTempDir();
  try {
    const url = `http://localhost:${servidor.addr.port}/api/${prueba.url}`;
    const bien = `import { crear } from "${url}";\nconst c = crear({ baseUrl: "/api" });\nconst n: string | null | undefined = (await c.controllers.cosas.list())[0]?.nombre;\nconsole.log(n);\n`;
    const mal = `import { crear } from "${url}";\nconst c = crear({ baseUrl: "/api" });\nconst n: number | null | undefined = (await c.controllers.cosas.list())[0]?.nombre;\nconsole.log(n);\n`;
    const check = async (codigo: string, nombre: string): Promise<boolean> => {
      const archivo = `${dir}/${nombre}.ts`;
      await Deno.writeTextFile(archivo, codigo);
      const r = await new Deno.Command(Deno.execPath(), {
        args: ["check", "--quiet", "--no-config", "--allow-import", "--reload", archivo],
        stdout: "null",
        stderr: "null",
      }).output();
      return r.success;
    };
    assert(await check(bien, "bien"), "deno check pasa con los tipos servidos");
    assertNotEquals(await check(mal, "mal"), true, "deno check falla si el front usa mal el tipo");
  } finally {
    await servidor.shutdown();
    await Deno.remove(dir, { recursive: true });
    await cerrar();
  }
});
