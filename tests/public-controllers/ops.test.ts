/**
 * Pruebas de las OPS de public-controllers: el manifiesto publica cada ruta montada con su entrada y su salida tipadas, una
 * op sin salida (o que no se puede emitir) hace fallar la prueba, y el cliente hecho con SÓLO el JSON del manifiesto consume el
 * API entero (CRUD, ruta irregular, ruta extra, subida y evento en vivo) igual que el módulo ES.
 */
import { assert, assertEquals, assertNotEquals } from "@std/assert";
import type { Router } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import type { ClienteControllers, PublicControllers } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";
import { ZPublicControllers } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";
import { crearControllers, fusionarClientes, verificarManifiesto, verificarOps } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/cliente.ts";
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
function clienteDelManifiesto(manifiesto: PublicControllers, router: Router): ClienteControllers {
  return crearControllers(manifiesto, { baseUrl: "http://t/api", fetch: fetchDe(router) });
}

/** Los módulos ES que sirve el endpoint, escritos en una carpeta temporal e importados (el núcleo y sus módulos). */
async function modulosDe(
  router: Router,
  manifiesto: PublicControllers,
): Promise<ClienteControllers[]> {
  const carpeta = await Deno.makeTempDir();
  const urls = [manifiesto.core.url, ...manifiesto.modulos.map((m) => m.url)];
  for (const url of urls) {
    const res = await pedir(router, url);
    assertEquals(res.status, 200, `sirve ${url}`);
    const nombre = url.split("/").pop() ?? "";
    await Deno.writeTextFile(`${carpeta}/${nombre}`, await res.text());
  }
  const clientes: ClienteControllers[] = [];
  for (const m of manifiesto.modulos) {
    const nombre = m.url.split("/").pop() ?? "";
    const modulo = await import(new URL(`file://${carpeta}/${nombre}`).href) as {
      crear(config: unknown): ClienteControllers;
    };
    clientes.push(modulo.crear({ baseUrl: "http://t/api", fetch: fetchDe(router) }));
  }
  return clientes;
}

/**
 * EL MISMO JUEGO DE PRUEBAS contra un cliente: el API entero se consume con el cliente (el CRUD, la ruta irregular, la ruta
 * extra del consumidor, la subida y el evento en vivo).
 */
async function juegoCompleto(cliente: ClienteControllers): Promise<void> {
  const creado = await cliente.ops["prueba.cosas.post"]?.({ nombre: "cosa" });
  assertEquals((creado as { nombre?: string } | undefined)?.nombre, "cosa", "el CRUD da de alta");
  const lista = await cliente.ops["prueba.cosas.list"]?.();
  assertEquals((lista as unknown[] | undefined)?.length, 1, "el CRUD lista");
  const uno = await cliente.ops["prueba.cosas.get"]?.(undefined, { id: "1" });
  assertEquals((uno as { nombre?: string } | undefined)?.nombre, "cosa", "el CRUD lee");
  const saludado = await cliente.ops["prueba.cosas.saludar"]?.({ nombre: "ana" });
  assertEquals(saludado, { ok: true, saludado: true }, "la ruta irregular responde");
  const eco = await cliente.ops["extra.extra"]?.({ dato: "hola" });
  assertEquals(eco, { eco: "hola" }, "la ruta extra del consumidor responde");
  const subida = await cliente.ops["extra.subir"]?.subir?.(new File(["hola"], "nota.txt"));
  assertEquals(subida, { id: "1", nombre: "nota.txt" }, "la subida responde");
  const eventos: unknown[] = [];
  for await (const evento of cliente.ops["extra.vivo.evento"]?.eventos?.() ?? []) eventos.push(evento);
  assertEquals(eventos, [{ texto: "hola" }], "el evento en vivo llega");
}

Deno.test("public-controllers: el manifiesto publica cada ruta montada con su entrada y su salida", async () => {
  const { router, cerrar } = await montarOps();
  const m = await manifiestoDe(router);
  const nombres = m.ops.map((o) => o.nombre);
  for (const nombre of [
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
    assert(nombres.includes(nombre), `la op "${nombre}" está en el manifiesto (hay: ${nombres.join(", ")})`);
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
  assertEquals(verificarManifiesto(m), [], "el manifiesto no tiene problemas");
  await cerrar();
});

Deno.test("public-controllers: una op sin salida o que no se puede emitir hace fallar la prueba", async () => {
  const { router, cerrar } = await montarOps();
  const m = await manifiestoDe(router);
  const sinSalida = verificarOps([{ nombre: "sin-salida", emitido: true }]);
  assert(sinSalida.length > 0, "una op sin salida se avisa");
  assert(sinSalida.some((p) => p.includes("sin-salida") && p.includes("salida")), sinSalida.join("; "));
  const noEmitida = verificarOps([{ nombre: "no-emitida", salida: { type: "object" }, emitido: false }]);
  assert(noEmitida.length > 0, "una op que no se puede emitir se avisa");
  assert(noEmitida.some((p) => p.includes("no-emitida") && p.includes("emitir")), noEmitida.join("; "));
  const roto = { ...m, ops: [{ ...m.ops[0], salida: undefined }] };
  assertEquals(ZPublicControllers.safeParse(roto).success, false, "el manifiesto con una op sin salida no valida");
  await cerrar();
});

Deno.test("public-controllers: el cliente hecho con SÓLO el JSON del manifiesto consume el API entero", async () => {
  const { router, cerrar } = await montarOps();
  const m = await manifiestoDe(router);
  await juegoCompleto(clienteDelManifiesto(m, router));
  await cerrar();
});

Deno.test("public-controllers: el mismo juego de pruebas corre contra el módulo ES", async () => {
  const { router, cerrar } = await montarOps();
  const m = await manifiestoDe(router);
  const clientes = await modulosDe(router, m);
  await juegoCompleto(fusionarClientes(clientes));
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
    assert(await check(bien, "bien"), "deno check pasa con la entrada que cumple el contrato");
    assertNotEquals(await check(mal, "mal"), true, "deno check falla si la entrada no cumple el contrato");
  } finally {
    await servidor.shutdown();
    await Deno.remove(dir, { recursive: true });
    await cerrar();
  }
});
