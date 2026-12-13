/**
 * sis-errores (e2e del QUÉ): el sistema genérico de errores.
 *
 * 1. El MIDDLEWARE GLOBAL captura el fallo de CUALQUIER ruta (excepción y 5xx) con la causa, el stack, la ruta, el método y
 *    la sesión; la huella deduplica y `repeticiones` cuenta.
 * 2. Los reportes del cliente (UI/UX/comportamiento) y los manuales entran como `abierto`.
 * 3. El ciclo de vida: `abierto` → `asignado` (a un humano o a un agente) → `resuelto` (y se puede reabrir).
 * 4. La consulta del vigilante: el resumen con los contadores y lo que hay que atender.
 * 5. El MCP publica el plugin entero (entidad, acciones y procedimientos).
 */
import { assert, assertEquals, assertRejects } from "@std/assert";
import { createClient, erroresPlugin, identity } from "@Jeff-Aporta/DER/src/03-plugins/client.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { erroresServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/index.ts";
import { identityServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/index.ts";
import { servicios } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { ErrorReporte, LineaAvance } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/index.ts";
import { identityCfg, SECRET } from "@Jeff-Aporta/DER/tests/_util.ts";

/** API con el plugin de errores y dos rutas que fallan (una lanza y otra devuelve 5xx). */
async function montar() {
  registry.secure(null);
  servicios.limpiar();
  const db = sqliteDatabase();
  const auth = createServer(identityServer, { db, cfg: identityCfg() });
  const errores = createServer(erroresServer, { db, cfg: { secret: SECRET } });
  const router = createRouter([], {
    basePath: "/api",
    plugins: [auth, errores],
    onError: () => {},
    routes: [
      { method: "GET", path: "explota", handler: () => { throw new Error("boom del servidor"); } },
      { method: "GET", path: "falla500", handler: () => new Response("se rompió", { status: 500 }) },
    ],
  });
  await router.seed();
  const sesion = createClient(identity, { baseUrl: "http://t/api", fetch: (input, init) => router.fetch(new Request(input, init)) });
  await sesion["login"]({ usuario: "admin", password: "admin-12345" });
  const cliente = createClient(erroresPlugin, { baseUrl: "http://t/api", headers: sesion.headers, fetch: (input, init) => router.fetch(new Request(input, init)) });
  const cerrar = async () => {
    registry.secure(null);
    servicios.limpiar();
    await db.destroy();
  };
  return { router, cliente, token: sesion.token ?? "", cerrar };
}

Deno.test("sis-errores: el middleware global captura el fallo de cualquier ruta (con causa, stack, ruta, método y sesión)", async () => {
  const { router, cliente, token, cerrar } = await montar();
  try {
    const res = await router.fetch(new Request("http://t/api/explota", { headers: { authorization: `Bearer ${token}` } }));
    assertEquals(res.status, 500);
    const cola = await cliente["colaErrores"]();
    assertEquals(cola.length, 1, "el fallo de una ruta entra en la tabla");
    const fila = cola[0]!;
    assertEquals([fila.tipo, fila.estado, fila.ruta], ["sistema", "abierto", "explota"]);
    const contexto = fila.contexto as Record<string, unknown>;
    assertEquals(contexto["metodo"], "GET");
    assertEquals(contexto["usuario"], "admin", "la sesión que llevaba la petición");
    assertEquals(contexto["status"], 500);
    assert(String(contexto["stack"]).includes("boom del servidor"), "el stack del fallo");
    assert(fila.huella, "la huella que deduplica");
    assertEquals(fila.repeticiones, 1);
  } finally {
    await cerrar();
  }
});

Deno.test("sis-errores: el mismo fallo se cuenta (una fila, más repeticiones) y el 5xx sin excepción también entra", async () => {
  const { router, cliente, token, cerrar } = await montar();
  try {
    await router.fetch(new Request("http://t/api/explota", { headers: { authorization: `Bearer ${token}` } }));
    await router.fetch(new Request("http://t/api/explota", { headers: { authorization: `Bearer ${token}` } }));
    const cola = await cliente["colaErrores"]();
    assertEquals(cola.length, 1, "el mismo fallo no multiplica filas");
    assertEquals(cola[0]!.repeticiones, 2, "el contador suma las repeticiones");
    await router.fetch(new Request("http://t/api/falla500"));
    const tras = await cliente["colaErrores"]();
    assertEquals(tras.length, 2, "un 5xx sin excepción también es un fallo de la ruta");
    const porRuta = tras.find((e: ErrorReporte) => e.ruta === "falla500")!;
    assertEquals([porRuta.tipo, porRuta.estado], ["sistema", "abierto"]);
    assert((porRuta.descripcion ?? "").includes("500"));
  } finally {
    await cerrar();
  }
});

Deno.test("sis-errores: los reportes del cliente (UI/UX) y los manuales entran abiertos", async () => {
  const { cliente, cerrar } = await montar();
  try {
    const ux = await cliente["reportarError"]({ titulo: "El botón no guarda", descripcion: "no hace nada", tipo: "cliente", categoria: "ux" });
    assertEquals(ux.estado, "abierto");
    const manual = await cliente["reportarError"]({ descripcion: "lo reporto a mano", tipo: "manual" });
    assertEquals(manual.estado, "abierto");
    const cola = await cliente["colaErrores"]();
    assertEquals(cola.map((e: ErrorReporte) => e.tipo).sort(), ["cliente", "manual"]);
    const deCliente = cola.find((e: ErrorReporte) => e.tipo === "cliente")!;
    assertEquals(deCliente.categoria, "ux");
    assertEquals(deCliente.titulo, "El botón no guarda");
  } finally {
    await cerrar();
  }
});

Deno.test("sis-errores: el ciclo abierto → asignado (humano o agente) → resuelto, y se puede reabrir", async () => {
  const { cliente, cerrar } = await montar();
  try {
    const { ierror } = await cliente["reportarError"]({ descripcion: "no guarda" });
    await cliente["asignarError"](ierror, { asignado_a: "ana", tipo: "humano", texto: "lo mira ana" });
    const asignado = await cliente["detalleError"](ierror);
    assertEquals([asignado.estado, asignado.asignado_a, asignado.asignado_tipo], ["asignado", "ana", "humano"]);
    assert(asignado.avance?.some((a: LineaAvance) => a.texto.includes("ana")), "la asignación queda en la bitácora");
    await cliente["resolverError"](ierror, { agente: "ana", texto: "arreglado" });
    const resuelto = await cliente["detalleError"](ierror);
    assertEquals([resuelto.estado, resuelto.resuelto_por], ["resuelto", "ana"]);
    await cliente["abrirError"](ierror, { agente: "ana", texto: "vuelve a fallar" });
    assertEquals((await cliente["detalleError"](ierror)).estado, "abierto");
  } finally {
    await cerrar();
  }
});

Deno.test("sis-errores: el agente toma el error (sólo uno gana) y lo suelta si no puede", async () => {
  const { cliente, cerrar } = await montar();
  try {
    const { ierror } = await cliente["reportarError"]({ descripcion: "para el agente" });
    const [uno, dos] = await Promise.allSettled([cliente["tomarError"](ierror, { agente: "agente-a" }), cliente["tomarError"](ierror, { agente: "agente-b" })]);
    assertEquals([uno.status, dos.status].sort(), ["fulfilled", "rejected"]);
    const dueno = uno.status === "fulfilled" ? "agente-a" : "agente-b";
    const tomado = await cliente["detalleError"](ierror);
    assertEquals([tomado.estado, tomado.asignado_a, tomado.asignado_tipo], ["asignado", dueno, "agente"]);
    await assertRejects(() => cliente["avanceError"](ierror, { agente: "intruso", texto: "x" }), Error, "no está asignado");
    await cliente["soltarError"](ierror, { agente: dueno, texto: "falta contexto" });
    assertEquals((await cliente["detalleError"](ierror)).estado, "abierto");
  } finally {
    await cerrar();
  }
});

Deno.test("sis-errores: la consulta del vigilante da el resumen con los contadores y lo que hay que atender", async () => {
  const { router, cliente, token, cerrar } = await montar();
  try {
    await router.fetch(new Request("http://t/api/explota", { headers: { authorization: `Bearer ${token}` } }));
    await cliente["reportarError"]({ descripcion: "uno manual" });
    const v = await cliente["vigilanteErrores"]();
    assertEquals(v.resumen.abiertos, 2);
    assertEquals(v.resumen.asignados, 0);
    assertEquals(v.resumen.resueltos, 0);
    assertEquals(v.resumen.por_tipo["sistema"], 1);
    assertEquals(v.resumen.por_tipo["manual"], 1);
    assertEquals(v.errores.length, 2);
    const solo = await cliente["vigilanteErrores"]({ tipo: "sistema" });
    assertEquals(solo.errores.length, 1);
    assertEquals(solo.resumen.total, 1);
  } finally {
    await cerrar();
  }
});

Deno.test("sis-errores: el MCP publica la entidad, las acciones y todos los procedimientos del plugin", () => {
  const def = erroresServer as { mcp?: { entidades?: string[] | true; acciones?: string[]; procedimientos?: string[] } };
  assertEquals(def.mcp?.entidades, true);
  assert(def.mcp?.acciones?.includes("listar") && def.mcp?.acciones?.includes("borrar"));
  for (const p of ["reportarError", "colaErrores", "vigilanteErrores", "asignarError", "tomarError", "resolverError", "soltarError", "abrirError", "avanceError", "detalleError"]) {
    assert(def.mcp?.procedimientos?.includes(p), `el MCP publica ${p}`);
  }
});
