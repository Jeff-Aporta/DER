/**
 * Pruebas de las OPS de public-controllers: el manifiesto publica cada ruta montada con su entrada y su salida tipadas, una
 * op sin salida (o que no se puede emitir) hace fallar la prueba, y el cliente hecho con SÓLO el JSON del manifiesto consume el
 * API entero (CRUD, ruta irregular, ruta extra, subida y evento en vivo) igual que el módulo ES.
 */
import { assert, assertEquals, assertNotEquals, assertRejects } from "@std/assert";
import type { Router } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import type { ClienteControllers, PublicControllers } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";
import { ZPublicControllers } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";
import { checkManifest, checkOps, crearControllers, mergeClients } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/cliente.ts";
import { tsDeJsonSchema } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/generar.ts";
import { jsonDeZod } from "@Jeff-Aporta/DER/src/02-controllers/contratos/server.ts";
import { z } from "zod";
import { montarOps, pedir } from "@Jeff-Aporta/DER/tests/public-controllers/_api.ts";

/** El manifiesto que sirve el endpoint. */
async function manifiestoDe(router: Router): Promise<PublicControllers> {
  const res = await pedir(router, "public-controllers");
  assertEquals(res.status, 200);
  return JSON.parse(await res.text()) as PublicControllers;
}

/** El `fetch` del cliente contra el router de prueba (sin red: el router responde). */
function fetchDe(router: Router): typeof fetch {
  return ((input: string | URL | Request, init?: RequestInit) => {
    const peticion = input instanceof Request ? input : new Request(input, init);
    return router.fetch(peticion);
  }) as typeof fetch;
}

/** El cliente hecho con SÓLO el JSON del manifiesto (el camino por defecto). */
function clientFromManifest(manifiesto: PublicControllers, router: Router): ClienteControllers {
  return crearControllers(manifiesto, { baseUrl: "http://t/api", fetch: fetchDe(router) });
}

/** Los módulos ES que sirve el endpoint, escritos en una dir temporal e importados (el núcleo y sus módulos). */
async function modulosDe(
  router: Router,
  manifiesto: PublicControllers,
): Promise<ClienteControllers[]> {
  const dir = await Deno.makeTempDir();
  const urls = [manifiesto.core.url, ...manifiesto.modulos.map((m) => m.url)];
  for (const url of urls) {
    const res = await pedir(router, url);
    assertEquals(res.status, 200, `sirve ${url}`);
    const fileName = url.split("/").pop() ?? "";
    await Deno.writeTextFile(`${dir}/${fileName}`, await res.text());
  }
  const clients: ClienteControllers[] = [];
  for (const m of manifiesto.modulos) {
    const fileName = m.url.split("/").pop() ?? "";
    const modulo = await import(new URL(`file://${dir}/${fileName}`).href) as {
      crear(config: unknown): ClienteControllers;
    };
    clients.push(modulo.crear({ baseUrl: "http://t/api", fetch: fetchDe(router) }));
  }
  return clients;
}

/** Las llaves de la ruta en una subida y en una descarga, la query sin huecos, las cabeceras de una petición y el 404 con su código. */
async function gamePaths(client: ClienteControllers): Promise<void> {
  const photo = await client.ops["extra.foto"]?.subir?.(new File(["x"], "a.png"), { params: { id: "7" }, datos: { alt: "una foto" }, headers: { "x-app": "demo" } });
  assertEquals(photo, { id: "7", alt: "una foto", app: "demo" }, "la subida pone la llave de la ruta, los datos y su cabecera");
  const bytes = await client.ops["extra.bytes"]?.bajar?.(undefined, { id: "7" });
  assertEquals(await bytes?.text(), "bytes de 7", "la descarga trae los bytes");
  assertEquals(client.ops["extra.bytes"]?.subir, undefined, "lo que se baja no ofrece subir");
  const found = await client.ops["extra.busca"]?.({ q: "té", pagina: undefined }, { lista: "a b" });
  assertEquals(found, { lista: "a b", query: "q=t%C3%A9" }, "un campo sin valor no viaja en la query");
  for (const lost of [
    () => client.ops["extra.busca"]?.({}, { lista: "no" }),
    () => client.ops["extra.bytes"]?.bajar?.(undefined, { id: "no" }),
  ]) {
    const e = await assertRejects(async () => await lost());
    assertEquals(Reflect.get(e as object, "status"), 404, "un 404 conserva su código");
  }
}

/**
 * EL MISMO JUEGO DE PRUEBAS contra un cliente: el API entero se consume con el cliente (el CRUD, la ruta irregular, la ruta
 * extra del consumidor, la subida y el evento en vivo).
 */
async function juegoCompleto(client: ClienteControllers): Promise<void> {
  const creado = await client.ops["prueba.cosas.post"]?.({ nombre: "cosa" });
  assertEquals((creado as { nombre?: string } | undefined)?.nombre, "cosa", "el CRUD da de alta");
  const items = await client.ops["prueba.cosas.list"]?.();
  assertEquals((items as unknown[] | undefined)?.length, 1, "el CRUD lista");
  const uno = await client.ops["prueba.cosas.get"]?.(undefined, { id: "1" });
  assertEquals((uno as { nombre?: string } | undefined)?.nombre, "cosa", "el CRUD lee");
  const saludado = await client.ops["prueba.cosas.saludar"]?.({ nombre: "ana" });
  assertEquals(saludado, { ok: true, saludado: true }, "la ruta irregular responde");
  const eco = await client.ops["extra.extra"]?.({ dato: "hola" });
  assertEquals(eco, { eco: "hola" }, "la ruta extra del consumidor responde");
  const subida = await client.ops["extra.subir"]?.subir?.(new File(["hola"], "nota.txt"));
  assertEquals(subida, { id: "1", nombre: "nota.txt" }, "la subida responde");
  await gamePaths(client);
  const eventos: unknown[] = [];
  for await (const evento of client.ops["extra.vivo.evento"]?.eventos?.() ?? []) eventos.push(evento);
  assertEquals(eventos, [{ texto: "hola" }], "el evento en vivo llega");
}

Deno.test("public-controllers: el manifiesto publica cada ruta montada con su entrada y su salida", async () => {
  const { router, cerrar } = await montarOps();
  const m = await manifiestoDe(router);
  const names = m.ops.map((o) => o.nombre);
  for (const opName of [
    "prueba.cosas.list",
    "prueba.cosas.get",
    "prueba.cosas.post",
    "prueba.cosas.put",
    "prueba.cosas.delete",
    "prueba.cosas.saludar",
    "extra.extra",
    "extra.subir",
    "extra.vivo.evento",
  ]) {
    assert(names.includes(opName), `la op "${opName}" está en el manifiesto (hay: ${names.join(", ")})`);
  }
  const post = m.ops.find((o) => o.nombre === "prueba.cosas.post");
  assert(post?.entrada, "el alta declara su entrada");
  assert(post?.salida, "el alta declara su salida");
  assertEquals(post?.clase, "crud");
  const saludar = m.ops.find((o) => o.nombre === "prueba.cosas.saludar");
  assert(saludar?.entrada, "la ruta irregular declara su entrada");
  assert(saludar?.salida, "la ruta irregular declara su salida");
  assertEquals(saludar?.metodo, "POST");
  assertEquals(saludar?.path, "pcops_cosas/saludar");
  const subir = m.ops.find((o) => o.nombre === "extra.subir");
  assertEquals(subir?.clase, "archivo", "la subida del consumidor es una op de archivos");
  const vivo = m.ops.find((o) => o.nombre === "extra.vivo.evento");
  assertEquals(vivo?.clase, "evento", "el evento en vivo es una op de eventos");
  assertEquals(vivo?.path, "ops/vivo/sse");
  assertEquals(checkManifest(m), [], "el manifiesto no tiene problemas");
  await cerrar();
});

Deno.test("public-controllers: una op sin salida o que no se puede emitir hace fallar la prueba", async () => {
  const { router, cerrar } = await montarOps();
  const m = await manifiestoDe(router);
  const withoutOutput = checkOps([{ nombre: "sin-salida", emitido: true }]);
  assert(withoutOutput.length > 0, "una op sin salida se avisa");
  assert(withoutOutput.some((p) => p.includes("sin-salida") && p.includes("salida")), withoutOutput.join("; "));
  const noEmitida = checkOps([{ nombre: "no-emitida", salida: { type: "object" }, emitido: false }]);
  assert(noEmitida.length > 0, "una op que no se puede emitir se avisa");
  assert(noEmitida.some((p) => p.includes("no-emitida") && p.includes("emitir")), noEmitida.join("; "));
  const roto = { ...m, ops: [{ ...m.ops[0], salida: undefined }] };
  assertEquals(ZPublicControllers.safeParse(roto).success, false, "el manifiesto con una op sin salida no valida");
  await cerrar();
});

Deno.test("public-controllers: el cliente hecho con SÓLO el JSON del manifiesto consume el API entero", async () => {
  const { router, cerrar } = await montarOps();
  const m = await manifiestoDe(router);
  await juegoCompleto(clientFromManifest(m, router));
  await cerrar();
});

Deno.test("public-controllers: el mismo juego de pruebas corre contra el módulo ES", async () => {
  const { router, cerrar } = await montarOps();
  const m = await manifiestoDe(router);
  const clients = await modulosDe(router, m);
  await juegoCompleto(mergeClients(clients));
  await cerrar();
});

Deno.test("public-controllers: el cliente TypeScript de ejemplo falla en check si la entrada no cumple el contrato", async () => {
  const { router, cerrar } = await montarOps();
  const m = await manifiestoDe(router);
  const modulo = m.modulos.find((x) => x.nombre === "prueba");
  assert(modulo, "está el módulo del plugin de prueba");
  const servidor = Deno.serve({ port: 0, onListen() {} }, (req) => router.fetch(req));
  const dir = await Deno.makeTempDir();
  try {
    const url = `http://localhost:${servidor.addr.port}/api/${modulo.url}`;
    const bien = `import { crear } from "${url}";\nconst c = crear({ baseUrl: "/api" });\nconst r = await c.ops["prueba.cosas.post"]({ nombre: "cosa" });\nconsole.log(r);\n`;
    const mal = `import { crear } from "${url}";\nconst c = crear({ baseUrl: "/api" });\nconst r = await c.ops["prueba.cosas.post"]({ nombre: 123 });\nconsole.log(r);\n`;
    const check = async (codigo: string, fileName: string): Promise<boolean> => {
      const file = `${dir}/${fileName}.ts`;
      await Deno.writeTextFile(file, codigo);
      const r = await new Deno.Command(Deno.execPath(), {
        args: ["check", "--quiet", "--no-config", "--allow-import", "--reload", file],
        stdout: "null",
        stderr: "null",
      }).output();
      return r.success;
    };
    const llamada = (args: string) => `import { crear } from "${url}";
const c = crear({ baseUrl: "/api" });
console.log(await c.ops["prueba.cosas.get"](${args}));
`;
    assert(await check(llamada('undefined, { id: "1" }, { headers: { "x-app": "demo" } }'), "llaves"), "las llaves van detrás de la entrada, como se llama de verdad");
    assertNotEquals(await check(llamada('{ id: "1" }'), "sin-llaves"), true, "deno check falla si las llaves van en el sitio de la entrada");
    assert(await check(bien, "bien"), "deno check pasa con la entrada que cumple el contrato");
    assertNotEquals(await check(mal, "mal"), true, "deno check falla si la entrada no cumple el contrato");
  } finally {
    await servidor.shutdown();
    await Deno.remove(dir, { recursive: true });
    await cerrar();
  }
});

Deno.test("public-controllers: el .d.ts conserva enumeraciones, uniones, diccionarios, nulos y listas de uniones", () => {
  const cases: [z.ZodType, string][] = [
    [z.enum(["a", "b"]), '"a" | "b"'],
    [z.string().nullable(), "string | null"],
    [z.array(z.string().nullable()), "(string | null)[]"],
    [z.array(z.enum(["a", "b"])), '("a" | "b")[]'],
    [z.record(z.string(), z.object({ total: z.number() })), "Record<string, { total: number }>"],
    [z.union([z.object({ activa: z.literal(false) }), z.object({ activa: z.literal(true), id: z.string() })]), "{ activa: false } | { activa: true; id: string }"],
    [z.array(z.union([z.object({ a: z.string() }), z.object({ b: z.string() })])), "({ a: string } | { b: string })[]"],
    [z.object({ marca: z.object({ colores: z.array(z.string()).optional() }).nullable() }), "{ marca: { colores?: string[] } | null }"],
    [z.unknown(), "unknown"],
  ];
  for (const [zod, expected] of cases) assertEquals(tsDeJsonSchema(jsonDeZod(zod)), expected);
});
