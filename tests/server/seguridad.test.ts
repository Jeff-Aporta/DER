/**
 * Seguridad de rutas en su FORMA MÍNIMA: se INFIERE (`action ⇒ permissions ⇒ protected`), nunca se escribe `protected` ni
 * `permissions` a mano; lo contradictorio da ERROR AL REGISTRAR la ruta (no al pedirla, para que `/contratos` y el MCP
 * sigan funcionando) y la ruta pública es un singleton congelado.
 */
import { assertEquals, assertStringIncludes, assertThrows } from "@std/assert";
import type { SecurityInput } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { controllerSecurity, createRouter, routeSecurity, ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { ProductoEntity } from "@Jeff-Aporta/DER/labs/examples/domain.ts";

/** El mensaje del error que lanza `fn` (falla si no lanza). */
function errorOf(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  throw new Error("se esperaba un error al registrar la ruta");
}

Deno.test("seguridad de ruta: las cuatro formas mínimas resuelven lo que dice la tabla", () => {
  const publica = { protected: false, permissions: false };
  assertEquals(routeSecurity(undefined), publica);
  assertEquals(routeSecurity(false), publica);
  assertEquals(routeSecurity("public"), publica); // alias histórico de pública
  assertEquals(routeSecurity("protected"), { protected: true, permissions: false }); // sólo sesión
  assertEquals(routeSecurity(true), { protected: true, permissions: true }); // sesión + permisos con el id de la ruta
  assertEquals(routeSecurity({ action: "apps.administrar" }), { protected: true, permissions: true, action: "apps.administrar" });
  // inferencia: permissions ⇒ protected; la forma larga se normaliza igual
  assertEquals(routeSecurity({ permissions: true }), { protected: true, permissions: true });
  assertEquals(routeSecurity({ protected: true }), { protected: true, permissions: false });
  assertEquals(routeSecurity({ protected: true, permissions: true, action: "apps.administrar" }), { protected: true, permissions: true, action: "apps.administrar" });
});

Deno.test("seguridad de ruta: cada forma mínima se comporta como dice la tabla (401/403 y la acción evaluada)", async () => {
  const db = sqliteDatabase();
  registry.secure(null);
  try {
    const vistos: string[] = [];
    registry.secure({
      extract: (req) => (req.headers.get("x-user") ? { id: req.headers.get("x-user")! } : null),
      permissions: (info, action) => {
        vistos.push(`${info?.id}:${action}`);
        return { allowed: action !== "denegada" };
      },
    });
    const products = new ServerController(ProductoEntity, {
      db,
      table: "productos",
      routes: [
        { method: "GET", path: "abierta", handler: () => ({ ok: true }) },
        { method: "GET", path: "sesion", security: "protected", handler: () => ({ ok: true }) },
        { method: "GET", path: "permisos", security: true, handler: () => ({ ok: true }) },
        { method: "GET", path: "accion", security: { action: "denegada" }, handler: () => ({ ok: true }) },
      ],
    });
    const router = createRouter([products], { basePath: "/api" });
    const get = (path: string, user?: string) => router.fetch(new Request(`http://t/api/${path}`, { headers: user ? { "x-user": user } : {} }));
    assertEquals((await get("abierta")).status, 200); // pública: sin sesión
    assertEquals((await get("sesion")).status, 401); // sólo sesión
    assertEquals((await get("sesion", "ana")).status, 200);
    assertEquals((await get("permisos")).status, 401); // sesión + permisos con el id de la ruta
    assertEquals((await get("permisos", "ana")).status, 200);
    assertEquals((await get("accion")).status, 401); // { action } sin permissions: exige sesión (antes no exigía nada)
    assertEquals((await get("accion", "ana")).status, 403); // y evalúa ESA acción
    assertEquals(vistos, ["ana:GET:/permisos", "ana:denegada"]);
  } finally {
    registry.secure(null);
    await db.destroy();
  }
});

Deno.test("seguridad: lo contradictorio da error AL REGISTRAR la ruta (el resolutor no lanza al pedirla)", async () => {
  const db = sqliteDatabase();
  registry.secure(null);
  try {
    const malas: [string, SecurityInput][] = [
      ["{ protected: false, permissions: true }", { protected: false, permissions: true }],
      ["{ permissions: false, action: \"x\" }", { permissions: false, action: "x" }],
      ["{ protected: true, permissions: false, action: \"x\" }", { protected: true, permissions: false, action: "x" }],
      ["{ protected: false, action: \"x\" }", { protected: false, action: "x" }],
      ["{ protected: false, permissions: false, action: \"x\" }", { protected: false, permissions: false, action: "x" }],
      ["{ protected: false, permissions: true, action: \"x\" }", { protected: false, permissions: true, action: "x" }],
      ["{ action: \"\" }", { action: "" }],
    ];
    for (const [combinacion, security] of malas) {
      // el resolutor (el que usan /contratos y el MCP al pedir la ruta) NUNCA lanza
      assertEquals(typeof routeSecurity(security).protected, "boolean");
      const ctrl = new ServerController(ProductoEntity, { db, table: "productos", routes: [{ method: "GET", path: "ruta-mala", security, handler: () => ({ ok: true }) }] });
      const msg = errorOf(() => createRouter([ctrl], { basePath: "/api" }));
      assertStringIncludes(msg, "GET:/ruta-mala");
      assertStringIncludes(msg, combinacion);
    }
  } finally {
    registry.secure(null);
    await db.destroy();
  }
});

Deno.test("seguridad: lo contradictorio en la seguridad de la entidad/controller también da error al registrar", async () => {
  const db = sqliteDatabase();
  registry.secure(null);
  try {
    const publica = new ServerController(ProductoEntity, { db, table: "productos", security: { public: ["list"], actions: { list: "productos.ver" } } });
    const msgPublic = errorOf(() => createRouter([publica], { basePath: "/api" }));
    assertStringIncludes(msgPublic, "GET:/productos");
    assertStringIncludes(msgPublic, "productos.ver");
    const withoutPermissions = new ServerController(ProductoEntity, { db, table: "productos2", security: { permissions: false, actions: { get: "productos.ver" } } });
    const msgWithoutPermissions = errorOf(() => createRouter([withoutPermissions], { basePath: "/api" }));
    assertStringIncludes(msgWithoutPermissions, "GET:/producto/{iproducto}");
    // lo coherente se registra: `{ permissions: false }` sin acciones = sólo sesión
    const onlySession = new ServerController(ProductoEntity, { db, table: "productos3", security: { permissions: false } });
    const router = createRouter([onlySession], { basePath: "/api" });
    assertEquals(controllerSecurity(onlySession, "list"), { protected: true, permissions: false });
    assertEquals(router.routes.find((r) => r.name === "list")?.security, { protected: true, permissions: false });
    assertEquals(router.routes.find((r) => r.name === "doc")?.security, { protected: false, permissions: false });
  } finally {
    registry.secure(null);
    await db.destroy();
  }
});

Deno.test("seguridad: la ruta pública es un singleton congelado (nadie la contamina)", () => {
  const publica = routeSecurity(false);
  assertThrows(() => { publica.action = "x"; }, TypeError);
  assertEquals(routeSecurity(undefined), { protected: false, permissions: false });
});
