/**
 * Triggers de errores (plan maestro §3.2): el umbral (4 no dispara, 5 sí), el filtro por tipos, el código 75 (sin
 * MiniMax) suelta el lote con la nota, un trigger que lanza excepción no rompe el reporte, la plantilla con todas sus
 * secciones y `personalizar`, y el autorreporte de un controller (server y client) con el contexto saneado.
 *
 * El lanzador `dsh-trigger` (§3.1) todavía no está en este nodo: se prueba con un stub (un script de Deno) al que
 * apunta la `carpeta` del trigger.
 */
import { assert, assertEquals, assertStringIncludes } from "@std/assert";
import { sql } from "kysely";
import { defineEntity, defineSchema, pojoOf } from "@Jeff-Aporta/DER/index.ts";
import { autoincrement, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ClientPlugin } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { createClient, erroresPlugin } from "@Jeff-Aporta/DER/src/03-plugins/client.ts";
import { createRouter, createServer, ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { dshTrigger, erroresServer, onErrorRegistrando, penalizacionesServer, plantillaErroresDsh, reportarFallosCon, servicios, type CtxPlantillaErrores, type ErrorReporte, type LineaAvance, type Trigger } from "@Jeff-Aporta/DER/src/03-plugins/index.ts";
import { SECRET } from "@Jeff-Aporta/DER/tests/_util.ts";

const CODIGO = "codigo-de-prueba";

/**
 * Un stub del lanzador: un script de Deno que sale con 0 (lanzado), con 75 (sin MiniMax) o con 42 (la forma del
 * comando o el texto no son los del contrato). No necesita permisos: sólo lee la entrada y escribe en la salida.
 */
async function crearStub(opts: { forma?: boolean; texto?: string } = {}): Promise<{ ruta: string; borrar: () => Promise<void> }> {
  const dir = await Deno.makeTempDir({ prefix: "stub-dsh-trigger-" });
  const ruta = `${dir}/dsh-trigger.ts`;
  const forma = opts.forma
    ? `Deno.args[0] === "--origen" && Deno.args[1] === "der-errores" && Deno.args[2] === "--huella" && (Deno.args[3] ?? "").startsWith("der-demo-") && Deno.args[4] === "--titulo"`
    : "true";
  const marca = opts.texto ? `texto.includes(${JSON.stringify(opts.texto)})` : "true";
  await Deno.writeTextFile(ruta, [
    "const texto = await new Response(Deno.stdin.readable).text();",
    `const forma = ${forma};`,
    `const marca = ${marca};`,
    `Deno.exit(forma && marca ? ${opts.forma ? 75 : 0} : 42);`,
  ].join("\n"));
  return { ruta, borrar: () => Deno.remove(dir, { recursive: true }) };
}

/** API de errores (con penalizaciones para el código de los reportes) y la lista de triggers del `cfg`. */
async function montar(triggers: Trigger[] = []) {
  registry.secure(null);
  servicios.limpiar();
  const db = sqliteDatabase();
  const multas = createServer(penalizacionesServer, { db, cfg: {} });
  const errores = createServer(erroresServer, { db, cfg: { secret: SECRET, codigo: CODIGO, app: "demo", triggers }, services: { penalizaciones: multas } });
  const router = createRouter([], { basePath: "/api", plugins: [multas, errores] });
  await router.seed();
  const cliente = createClient(erroresPlugin, { baseUrl: "http://t/api", fetch: (i, n) => router.fetch(new Request(i, n)) });
  return { router, cliente, errores, cerrar: async () => { registry.secure(null); servicios.limpiar(); await db.destroy(); } };
}

/** Un reporte `sistema` (con su controller y su stack: sin eso todos serían el mismo fallo y se deduplicarían). */
async function reportar(cliente: ClientPlugin, i: number, tipo: "sistema" | "reportado" | "test" = "sistema"): Promise<number> {
  const r = await cliente["reportarError"]({
    descripcion: `fallo ${i}`,
    tipo,
    contexto: { controller: `ctl-${i}`, metodo: "GET", stack: `Error: fallo ${i}\n    at ctl-${i} (app.ts:${i}:1)` },
    codigo: CODIGO,
  });
  return r.ierror;
}

Deno.test("triggers: el umbral (4 no dispara, 5 sí) toma el lote y lo deja en el agente", async () => {
  const stub = await crearStub();
  const { cliente, cerrar } = await montar([dshTrigger({ umbral: 5, tipos: ["sistema", "reportado"], comando: "deno", carpeta: stub.ruta })]);
  try {
    for (let i = 1; i <= 4; i++) await reportar(cliente, i);
    const cola4 = await cliente["colaErrores"]();
    assertEquals(cola4.length, 4, "con 4 errores el trigger no dispara: siguen en la cola");
    await reportar(cliente, 5);
    assertEquals(await cliente["colaErrores"](), [], "al llegar a 5 el lote se toma (ya no está en la cola)");
    const todos = await cliente["colaErroresTodos"]();
    assertEquals(todos.map((e: ErrorReporte) => e.estado), Array(5).fill("en_proceso"), "el lote queda en manos del agente");
    assertEquals(todos[0]?.atendido_por, "dsh-demo");
  } finally {
    await cerrar();
    await stub.borrar();
  }
});

Deno.test("triggers: sólo cuentan los tipos indicados (los de tipo test no disparan)", async () => {
  const stub = await crearStub();
  const { cliente, cerrar } = await montar([dshTrigger({ umbral: 5, tipos: ["sistema", "reportado"], comando: "deno", carpeta: stub.ruta })]);
  try {
    for (let i = 1; i <= 5; i++) await reportar(cliente, i, "test");
    assertEquals((await cliente["colaErrores"]()).length, 5, "los de tipo test no cuentan para el umbral");
    for (let i = 1; i <= 5; i++) await reportar(cliente, 100 + i, "sistema");
    const cola = await cliente["colaErrores"]();
    assertEquals(cola.map((e: ErrorReporte) => e.tipo), Array(5).fill("test"), "con 5 de los tipos indicados el lote se toma y sólo quedan los de tipo test");
  } finally {
    await cerrar();
    await stub.borrar();
  }
});

Deno.test("triggers: sin MiniMax (código 75) el lote se suelta con la nota «espera a medianoche»", async () => {
  const stub = await crearStub({ forma: true });
  const { cliente, cerrar } = await montar([dshTrigger({ umbral: 5, tipos: ["sistema"], comando: "deno", carpeta: stub.ruta })]);
  try {
    for (let i = 1; i <= 5; i++) await reportar(cliente, i);
    const cola = await cliente["colaErrores"]();
    assertEquals(cola.length, 5, "el lote vuelve a la cola");
    const detalle = await cliente["detalleError"](cola[0]!.ierror);
    assert(detalle.avance.some((a: LineaAvance) => a.texto.includes("sin MiniMax: espera a medianoche")), "la nota dice que espera a medianoche");
  } finally {
    await cerrar();
    await stub.borrar();
  }
});

Deno.test("triggers: el comando es el del contrato (carpeta, --origen der-errores, --huella y --titulo)", async () => {
  const stub = await crearStub({ forma: true });
  const { cliente, cerrar } = await montar([dshTrigger({ umbral: 2, tipos: ["sistema"], comando: "deno", carpeta: stub.ruta })]);
  try {
    await reportar(cliente, 1);
    await reportar(cliente, 2);
    const cola = await cliente["colaErrores"]();
    assertEquals(cola.length, 2, "el stub no vio la forma del comando: el lote vuelve (código 42)");
    const detalle = await cliente["detalleError"](cola[0]!.ierror);
    const notas = detalle.avance.map((a: LineaAvance) => a.texto);
    assert(notas.some((t: string) => t.includes("sin MiniMax: espera a medianoche")), `la forma del comando no era la del contrato: ${JSON.stringify(notas)}`);
  } finally {
    await cerrar();
    await stub.borrar();
  }
});

Deno.test("triggers: un trigger que lanza excepción no rompe el reporte", async () => {
  const roto: Trigger = { nombre: "roto", en: ["creado", "listo", "umbral", "medianoche"], ejecutar: () => Promise.reject(new Error("boom")) };
  const { cliente, cerrar } = await montar([roto]);
  try {
    const ierror = await reportar(cliente, 1);
    const cola = await cliente["colaErrores"]();
    assertEquals(cola.map((e: ErrorReporte) => e.ierror), [ierror], "el reporte se guardó y sigue en la cola");
    assertEquals((await cliente["detalleError"](ierror)).tipo, "sistema");
  } finally {
    await cerrar();
  }
});

Deno.test("triggers: `personalizar` amplía el contexto que recibe el lanzador", async () => {
  const stub = await crearStub({ forma: true, texto: "<!-- CLAVE-DE-MI-APP -->" });
  const { cliente, cerrar } = await montar([dshTrigger({
    umbral: 2,
    tipos: ["sistema"],
    comando: "deno",
    carpeta: stub.ruta,
    personalizar: (texto) => `${texto}\n\n<!-- CLAVE-DE-MI-APP -->\n`,
  })]);
  try {
    await reportar(cliente, 1);
    await reportar(cliente, 2);
    const cola = await cliente["colaErrores"]();
    assertEquals(cola.length, 2, "el stub no vio el texto personalizado: el lote vuelve (código 42)");
    const detalle = await cliente["detalleError"](cola[0]!.ierror);
    assert(detalle.avance.some((a: LineaAvance) => a.texto.includes("sin MiniMax: espera a medianoche")), "el stub vio el texto personalizado (salió con 75)");
  } finally {
    await cerrar();
    await stub.borrar();
  }
});

Deno.test("plantilla: trae todas las secciones del §3.2 (app, repo, rutas, controllers, errores, commits, pruebas, despliegue y endpoints)", () => {
  const errores: ErrorReporte[] = [
    { ierror: 7, titulo: "No guarda", descripcion: "falla al guardar", transcripcion: "no guarda el cliente", severidad: "alta", tipo: "sistema", estado: "pendiente", ruta: "/crm", url: null, html: null, contexto: { controller: "crm.guardar", stack: "Error: no guarda" }, huella: "abc123", repeticiones: 3, atendido_por: null, ftoma: null, avance: [{ fh: "2026-12-02T10:00:00.000Z", agente: "dsh", texto: "reproducido" }], propietario_tipo: "ninguno", propietario: null, apporigin: "crm", iporigin: null, fhcre: new Date(), fhmod: new Date(), atendido: false, solicitud: null, solicitado_por: null } as unknown as ErrorReporte,
  ];
  const ctx: CtxPlantillaErrores = {
    app: "crm",
    repo: "Jeff-Aporta/api-crm",
    carpeta: "<carpeta-del-crm-en-el-PC>",
    carpetaVps: "/opt/crm",
    urlApi: "https://api.example.com/api",
    urlErrores: "https://api.example.com/api/errores",
    nodo: "vps1",
    version: "abc1234",
    controllers: [{ nombre: "crm.guardar", archivo: "src/02-controllers/crm/guardar.ts", schema: "crm_facturas" }],
    errores,
    adjuntos: [{ ierror: 7, nombre: "captura.png", url: "https://api.example.com/a/1", mime: "image/png" }],
    commits: [{ sha: "abc1234", mensaje: "fix: guardar", autor: "Jeff", fecha: "2026-12-01" }],
    pruebas: "deno task test",
    despliegue: "systemctl restart crm",
  };
  const texto = plantillaErroresDsh(ctx);
  for (const seccion of ["## Contexto", "## Controllers y schemas implicados", "## Errores (agrupados por huella, con el número de repeticiones)", "## Últimos commits del repo", "## Cómo correr las pruebas", "## Cómo desplegar y reiniciar", "## Endpoints para informar y cerrar"]) {
    assertStringIncludes(texto, seccion);
  }
  assertStringIncludes(texto, "Jeff-Aporta/api-crm");
  assertStringIncludes(texto, "<carpeta-del-crm-en-el-PC>");
  assertStringIncludes(texto, "/opt/crm");
  assertStringIncludes(texto, "https://api.example.com/api/errores");
  assertStringIncludes(texto, "src/02-controllers/crm/guardar.ts");
  assertStringIncludes(texto, "crm_facturas");
  assertStringIncludes(texto, "abc123");
  assertStringIncludes(texto, "3 repeticiones");
  assertStringIncludes(texto, "no guarda el cliente");
  assertStringIncludes(texto, "captura.png");
  assertStringIncludes(texto, "reproducido");
  assertStringIncludes(texto, "deno task test");
  assertStringIncludes(texto, "systemctl restart crm");
  assertStringIncludes(texto, "error/{id}/avance");
  assertStringIncludes(texto, "error/{id}/listo");
  assertStringIncludes(texto, "DELETE");
});

Deno.test("autorreporte: un controller del server que revienta se registra como `sistema` (contexto saneado y sin secretos)", async () => {
  registry.secure(null);
  servicios.limpiar();
  const db = sqliteDatabase();
  const Schema = defineSchema({ columns: { idalgo: { type: "int", pk, autoincrement }, nombre: { type: "string" } } });
  class Algo extends pojoOf(Schema) {}
  const Entity = defineEntity({ pojo: Algo, name: "demo.algo", singular: "algo", plural: "algos" });
  const ctrl = new ServerController(Entity, {
    db,
    table: "algos",
    actions: {
      post: () => {
        throw new Error("se rompió el guardado");
      },
    },
  });
  const multas = createServer(penalizacionesServer, { db, cfg: {} });
  const errores = createServer(erroresServer, { db, cfg: { secret: SECRET, app: "demo" }, services: { penalizaciones: multas } });
  const router = createRouter([ctrl], { basePath: "/api", plugins: [multas, errores], onError: onErrorRegistrando(errores, "api-demo") });
  await router.seed();
  try {
    const cuerpo = { nombre: "x", password: "secreto-de-prueba", token: "otro-secreto" };
    const res = await router.fetch(new Request("http://t/api/algo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) }));
    assertEquals(res.status, 500);
    await new Promise((r) => setTimeout(r, 300));
    const cliente = createClient(erroresPlugin, { baseUrl: "http://t/api", fetch: (i, n) => router.fetch(new Request(i, n)) });
    const cola = await cliente["colaErrores"]();
    assertEquals(cola.length, 1, "el fallo del controller quedó registrado");
    const fila = cola[0]!;
    assertEquals([fila.tipo, fila.apporigin, fila.estado], ["sistema", "api-demo", "pendiente"]);
    const ctx = fila.contexto as Record<string, unknown>;
    assertEquals(ctx["controller"], "demo.algo");
    assertEquals(ctx["schema"], "algos");
    assertStringIncludes(String(ctx["stack"]), "se rompió el guardado");
    assertEquals(ctx["entrada"], { nombre: "x", password: "***", token: "***" }, "la entrada va saneada: ni contraseñas ni tokens");
    // El mismo fallo otra vez: se cuenta (deduplicado por huella), no se multiplican filas.
    const otra = await router.fetch(new Request("http://t/api/algo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) }));
    assertEquals(otra.status, 500);
    await new Promise((r) => setTimeout(r, 300));
    const cola2 = await cliente["colaErrores"]();
    assertEquals(cola2.length, 1, "el mismo fallo no crea una fila nueva");
    assertEquals(cola2[0]?.repeticiones, 2, "las repeticiones se cuentan");
    assertEquals(cola2[0]?.huella, fila.huella);
  } finally {
    registry.secure(null);
    servicios.limpiar();
    await db.destroy();
  }
});

Deno.test("autorreporte: un controller del cliente que falla se registra como `sistema` (con la entrada saneada)", async () => {
  const { router, cerrar } = await montar([]);
  try {
    const reportero = createClient(erroresPlugin, { baseUrl: "http://t/api", fetch: (i, n) => router.fetch(new Request(i, n)) });
    const app = createClient(erroresPlugin, {
      baseUrl: "http://t/api",
      fetch: () => Promise.resolve(new Response(JSON.stringify({ error: "se cayó" }), { status: 500 })),
      onFail: reportarFallosCon(reportero, { apporigin: "front" }),
    });
    await app.request("POST", "cosas", { password: "secreto", texto: "hola" }).catch(() => null);
    await new Promise((r) => setTimeout(r, 400));
    const cola = await reportero["colaErrores"]();
    assertEquals(cola.length, 1, "el fallo del cliente quedó registrado");
    const fila = cola[0]!;
    assertEquals([fila.tipo, fila.apporigin], ["sistema", "front"]);
    const ctx = fila.contexto as Record<string, unknown>;
    assertEquals(ctx["origen"], "client");
    assertEquals(ctx["entrada"], { password: "***", texto: "hola" }, "la entrada va saneada");
    assertEquals(ctx["controller"], "cosas");
  } finally {
    await cerrar();
  }
});

Deno.test("migración: la tabla de errores de una versión anterior recibe `tipo`, `huella` y `repeticiones` sin perder las filas", async () => {
  registry.secure(null);
  servicios.limpiar();
  const db = sqliteDatabase();
  try {
    // La tabla como estaba antes del campo `tipo` (y sin huella ni repeticiones).
    await db.kysely.schema.createTable("ops_errores")
      .addColumn("ierror", "integer", (cb) => cb.primaryKey())
      .addColumn("titulo", "text", (cb) => cb.notNull())
      .execute();
    await sql`insert into ${sql.table("ops_errores")} (${sql.id("ierror")}, ${sql.id("titulo")}) values (${1}, ${"error viejo"})`.execute(db.kysely);
    const errores = createServer(erroresServer, { db, cfg: { secret: SECRET } });
    const router = createRouter([], { basePath: "/api", plugins: [errores] });
    await router.seed();
    const ctrl = errores.controllers["errores"]!;
    const fila = await ctrl.get({ ierror: 1 }, { include: {} }) as unknown as { titulo: string; tipo: string; repeticiones: number } | null;
    assertEquals(fila?.titulo, "error viejo", "la fila vieja sigue ahí");
    assertEquals(fila?.tipo, "reportado", "la fila vieja queda como `reportado`");
    assertEquals(fila?.repeticiones, 0);
    const columnas = (await db.kysely.introspection.getTables()).find((t) => t.name === "ops_errores")!.columns.map((c) => c.name);
    for (const c of ["tipo", "huella", "repeticiones"]) assert(columnas.includes(c), `falta la columna ${c}`);
  } finally {
    registry.secure(null);
    servicios.limpiar();
    await db.destroy();
  }
});

Deno.test("triggers: la toma es atómica (dos nodos no toman el mismo lote)", async () => {
  const stub = await crearStub();
  const registry0 = registry.secure(null);
  servicios.limpiar();
  const db = sqliteDatabase();
  try {
    const multas = createServer(penalizacionesServer, { db, cfg: {} });
    // Dos «nodos»: la misma base, dos plugins (cada uno con su trigger y su agente).
    const a = createServer(erroresServer, { db, cfg: { secret: SECRET, codigo: CODIGO, app: "demo", triggers: [dshTrigger({ umbral: 5, tipos: ["sistema"], comando: "deno", carpeta: stub.ruta, agente: "agente-a" })] }, services: { penalizaciones: multas } });
    const b = createServer(erroresServer, { db, cfg: { secret: SECRET, codigo: CODIGO, app: "demo", triggers: [dshTrigger({ umbral: 5, tipos: ["sistema"], comando: "deno", carpeta: stub.ruta, agente: "agente-b" })] }, services: { penalizaciones: multas } });
    const routerA = createRouter([], { basePath: "/api", plugins: [multas, a] });
    await routerA.seed();
    const cliente = createClient(erroresPlugin, { baseUrl: "http://t/api", fetch: (i, n) => routerA.fetch(new Request(i, n)) });
    for (let i = 1; i <= 5; i++) await reportar(cliente, i);
    const trasA = await cliente["colaErroresTodos"]();
    assertEquals(trasA.map((e: ErrorReporte) => e.atendido_por), Array(5).fill("agente-a"), "el nodo A tomó el lote");
    // El nodo B (el evento de medianoche) no puede tomar lo que A ya tiene.
    await b["dispararTriggers"]("medianoche", { app: "demo" });
    const trasB = await cliente["colaErroresTodos"]();
    assertEquals(trasB.map((e: ErrorReporte) => e.atendido_por), Array(5).fill("agente-a"), "el nodo B no tomó el mismo lote");
  } finally {
    registry.secure(registry0 ?? null);
    servicios.limpiar();
    await db.destroy();
    await stub.borrar();
  }
});

Deno.test("triggers: sin el lanzador instalado el lote se suelta (con el nombre del comando en la nota)", async () => {
  const { cliente, cerrar } = await montar([dshTrigger({ umbral: 2, tipos: ["sistema"], carpeta: "/opt/demo" })]);
  const pathOriginal = Deno.env.get("PATH") ?? "";
  const vacio = await Deno.makeTempDir({ prefix: "path-vacio-" });
  try {
    Deno.env.set("PATH", vacio); // «dsh-trigger» no está: el lanzador no se encuentra
    await reportar(cliente, 1);
    await reportar(cliente, 2);
    const cola = await cliente["colaErrores"]();
    assertEquals(cola.length, 2, "el lote vuelve a la cola");
    const detalle = await cliente["detalleError"](cola[0]!.ierror);
    const notas = detalle.avance.map((a: LineaAvance) => a.texto);
    assert(notas.some((t: string) => t.includes("dsh-trigger")), `la nota nombra el lanzador: ${JSON.stringify(notas)}`);
  } finally {
    Deno.env.set("PATH", pathOriginal);
    await Deno.remove(vacio, { recursive: true });
    await cerrar();
  }
});
