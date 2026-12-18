/**
 * sis-errors (e2e del QUÉ): el sistema genérico de errores.
 *
 * 1. El MIDDLEWARE GLOBAL captura el fallo de CUALQUIER ruta (excepción y 5xx) con la causa, el stack, la ruta, el método y
 *    la sesión; la huella deduplica y `repeticiones` cuenta.
 * 2. Los reportes del cliente (UI/UX/comportamiento) y los manuales entran como `abierto`.
 * 3. El ciclo de vida: `abierto` → `asignado` (a un humano o a un agente) → `resuelto` (y se puede reabrir).
 * 4. La consulta del vigilante: el resumen con los contadores y lo que hay que atender.
 * 5. El MCP publica el plugin entero (entidad, acciones y procedimientos).
 */
import { assert, assertEquals, assertRejects } from "@std/assert";
import { createClient, errorsPlugin, identity } from "@Jeff-Aporta/DER/src/03-plugins/client.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { errorsServer } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-errors/index.ts";
import { identityServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-identity/index.ts";
import { services } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { ErrorReport, LineProgress } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-errors/index.ts";
import { identityCfg, SECRET } from "@Jeff-Aporta/DER/tests/_util.ts";

/** API con el plugin de errores y dos rutas que fallan (una lanza y otra devuelve 5xx). */
async function mount() {
  registry.secure(null);
  services.limpiar();
  const db = sqliteDatabase();
  const auth = createServer(identityServer, { db, cfg: identityCfg() });
  const errors = createServer(errorsServer, { db, cfg: { secret: SECRET } });
  const router = createRouter([], {
    basePath: "/api",
    plugins: [auth, errors],
    onError: () => {},
    routes: [
      { method: "GET", path: "explota", handler: () => { throw new Error("boom del servidor"); } },
      { method: "GET", path: "falla500", handler: () => new Response("se rompió", { status: 500 }) },
    ],
  });
  await router.seed();
  const session = createClient(identity, { baseUrl: "http://t/api", fetch: (input, init) => router.fetch(new Request(input, init)) });
  await session["login"]({ usuario: "admin", password: "admin-12345" });
  const client = createClient(errorsPlugin, { baseUrl: "http://t/api", headers: session.headers, fetch: (input, init) => router.fetch(new Request(input, init)) });
  const close = async () => {
    registry.secure(null);
    services.limpiar();
    await db.destroy();
  };
  return { router, cliente: client, token: session.token ?? "", cerrar: close };
}

Deno.test("sis-errors: el middleware global captura el fallo de cualquier ruta (con causa, stack, ruta, método y sesión)", async () => {
  const { router, cliente: client, token, cerrar: close } = await mount();
  try {
    const res = await router.fetch(new Request("http://t/api/explota", { headers: { authorization: `Bearer ${token}` } }));
    assertEquals(res.status, 500);
    const queue = await client["colaErrores"]();
    assertEquals(queue.length, 1, "el fallo de una ruta entra en la tabla");
    const row = queue[0]!;
    assertEquals([row.tipo, row.estado, row.ruta], ["sistema", "abierto", "explota"]);
    const context = row.contexto as Record<string, unknown>;
    assertEquals(context["metodo"], "GET");
    assertEquals(context["usuario"], "admin", "la sesión que llevaba la petición");
    assertEquals(context["status"], 500);
    assert(String(context["stack"]).includes("boom del servidor"), "el stack del fallo");
    assert(row.huella, "la huella que deduplica");
    assertEquals(row.repeticiones, 1);
  } finally {
    await close();
  }
});

Deno.test("sis-errors: el mismo fallo se cuenta (una fila, más repeticiones) y el 5xx sin excepción también entra", async () => {
  const { router, cliente: client, token, cerrar: close } = await mount();
  try {
    await router.fetch(new Request("http://t/api/explota", { headers: { authorization: `Bearer ${token}` } }));
    await router.fetch(new Request("http://t/api/explota", { headers: { authorization: `Bearer ${token}` } }));
    const queue = await client["colaErrores"]();
    assertEquals(queue.length, 1, "el mismo fallo no multiplica filas");
    assertEquals(queue[0]!.repeticiones, 2, "el contador suma las repeticiones");
    await router.fetch(new Request("http://t/api/falla500"));
    const tras = await client["colaErrores"]();
    assertEquals(tras.length, 2, "un 5xx sin excepción también es un fallo de la ruta");
    const porRoute = tras.find((e: ErrorReport) => e.ruta === "falla500")!;
    assertEquals([porRoute.tipo, porRoute.estado], ["sistema", "abierto"]);
    assert((porRoute.descripcion ?? "").includes("500"));
  } finally {
    await close();
  }
});

Deno.test("sis-errors: los reportes del cliente (UI/UX) y los manuales entran abiertos", async () => {
  const { cliente: client, cerrar: close } = await mount();
  try {
    const ux = await client["reportarError"]({ titulo: "El botón no guarda", descripcion: "no hace nada", tipo: "cliente", categoria: "ux" });
    assertEquals(ux.estado, "abierto");
    const manual = await client["reportarError"]({ descripcion: "lo reporto a mano", tipo: "manual" });
    assertEquals(manual.estado, "abierto");
    const queue = await client["colaErrores"]();
    assertEquals(queue.map((e: ErrorReport) => e.tipo).sort(), ["cliente", "manual"]);
    const ofClient = queue.find((e: ErrorReport) => e.tipo === "cliente")!;
    assertEquals(ofClient.categoria, "ux");
    assertEquals(ofClient.titulo, "El botón no guarda");
  } finally {
    await close();
  }
});

Deno.test("sis-errors: el ciclo abierto → asignado (humano o agente) → resuelto, y se puede reabrir", async () => {
  const { cliente: client, cerrar: close } = await mount();
  try {
    const { ierror } = await client["reportarError"]({ descripcion: "no guarda" });
    await client["asignarError"](ierror, { asignado_a: "ana", tipo: "humano", texto: "lo mira ana" });
    const assigned = await client["detalleError"](ierror);
    assertEquals([assigned.estado, assigned.asignado_a, assigned.asignado_tipo], ["asignado", "ana", "humano"]);
    assert(assigned.avance?.some((a: LineProgress) => a.texto.includes("ana")), "la asignación queda en la bitácora");
    await client["resolverError"](ierror, { agente: "ana", texto: "arreglado" });
    const resolved = await client["detalleError"](ierror);
    assertEquals([resolved.estado, resolved.resuelto_por], ["resuelto", "ana"]);
    await client["openError"](ierror, { agente: "ana", texto: "vuelve a fallar" });
    assertEquals((await client["detalleError"](ierror)).estado, "abierto");
  } finally {
    await close();
  }
});

Deno.test("sis-errors: el agente toma el error (sólo uno gana) y lo suelta si no puede", async () => {
  const { cliente: client, cerrar: close } = await mount();
  try {
    const { ierror } = await client["reportarError"]({ descripcion: "para el agente" });
    const [uno, dos] = await Promise.allSettled([client["tomarError"](ierror, { agente: "agente-a" }), client["tomarError"](ierror, { agente: "agente-b" })]);
    assertEquals([uno.status, dos.status].sort(), ["fulfilled", "rejected"]);
    const dueno = uno.status === "fulfilled" ? "agente-a" : "agente-b";
    const tomado = await client["detalleError"](ierror);
    assertEquals([tomado.estado, tomado.asignado_a, tomado.asignado_tipo], ["asignado", dueno, "agente"]);
    await assertRejects(() => client["avanceError"](ierror, { agente: "intruso", texto: "x" }), Error, "no está asignado");
    await client["soltarError"](ierror, { agente: dueno, texto: "falta contexto" });
    assertEquals((await client["detalleError"](ierror)).estado, "abierto");
  } finally {
    await close();
  }
});

Deno.test("sis-errors: la consulta del vigilante da el resumen con los contadores y lo que hay que atender", async () => {
  const { router, cliente: client, token, cerrar: close } = await mount();
  try {
    await router.fetch(new Request("http://t/api/explota", { headers: { authorization: `Bearer ${token}` } }));
    await client["reportarError"]({ descripcion: "uno manual" });
    const v = await client["vigilanteErrores"]();
    assertEquals(v.resumen.abiertos, 2);
    assertEquals(v.resumen.asignados, 0);
    assertEquals(v.resumen.resueltos, 0);
    assertEquals(v.resumen.por_tipo["sistema"], 1);
    assertEquals(v.resumen.por_tipo["manual"], 1);
    assertEquals(v.errores.length, 2);
    const only = await client["vigilanteErrores"]({ tipo: "sistema" });
    assertEquals(only.errores.length, 1);
    assertEquals(only.resumen.total, 1);
  } finally {
    await close();
  }
});

Deno.test("sis-errors: el MCP publica la entidad, las acciones y todos los procedimientos del plugin", () => {
  const def = errorsServer as { mcp?: { entidades?: string[] | true; acciones?: string[]; procedimientos?: string[] } };
  assertEquals(def.mcp?.entidades, true);
  assert(def.mcp?.acciones?.includes("listar") && def.mcp?.acciones?.includes("borrar"));
  for (const p of ["reportarError", "colaErrores", "vigilanteErrores", "asignarError", "tomarError", "resolverError", "soltarError", "openError", "avanceError", "detalleError"]) {
    assert(def.mcp?.procedimientos?.includes(p), `el MCP publica ${p}`);
  }
});
