/**
 * Acciones de seguridad personalizadas en los registros (no sólo los ids autogenerados de las rutas): por acción/endpoint
 * del controller, compartidas entre rutas y partidas por verbo, en rutas irregulares y capacidades sólo de código
 * (`ctx.state.can`). El catálogo de acciones, la matriz y el perfil usan esos ids (plugin `permisos`).
 */
import { assertEquals } from "@std/assert";
import type { CanFn, Database } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { createRouter, ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { CategoriaEntity, ProductoEntity } from "@Jeff-Aporta/DER/agents/labs/examples/domain.ts";
import { CFG_TABLA } from "@Jeff-Aporta/DER/agents/labs/examples/backend.ts";
import { apiConPlugins, call, identityCfg, login } from "@Jeff-Aporta/DER/tests/_util.ts";

function controllers(db: Database) {
  const categorias = new ServerController(CategoriaEntity, { db, table: "categorias" });
  const productos = new ServerController(ProductoEntity, {
    db,
    table: "productos",
    // un solo id para leer y escribir la config (como CFG:/ de ISS)
    security: { public: ["list", "get", "doc"], actions: { delete: "productos.eliminar", put: "productos.editar", putList: "productos.editar", getCfg: "productos.config.ver", putCfg: "productos.config" } },
    routes: [{
      method: "GET",
      path: "reportes/ventas",
      security: { protected: true, permissions: true, action: "reportes.ver" },
      async handler(_input, ctx) {
        const can = ctx.state["can"] as CanFn;
        return { auditoria: (await can("auditoria")).allowed }; // capacidad sólo de código
      },
    }],
  });
  return [categorias, productos];
}

Deno.test("acciones personalizadas: compartidas, partidas por verbo, en rutas irregulares y sólo de código", async () => {
  const db = sqliteDatabase(":memory:", { cfg: CFG_TABLA });
  const { router, cerrar } = await apiConPlugins(db, controllers(db), {
    identity: identityCfg(),
    permisos: {
      admins: ["admin"],
      rolAdmin: "admin",
      accionesExtra: [
        { clave: "productos.eliminar", grupo: "productos", descripcion: "Borrar productos" },
        { clave: "productos.editar", grupo: "productos", descripcion: "Editar productos" },
        { clave: "productos.config", grupo: "productos", descripcion: "Cambiar la configuracion" },
        { clave: "productos.config.ver", grupo: "productos", descripcion: "Ver la configuracion" },
        { clave: "reportes.ver", grupo: "reportes", descripcion: "Ver reportes" },
        { clave: "reportes.auditoria", grupo: "reportes", descripcion: "Ver la auditoria" },
      ],
      asignaciones: [{ iusuario: "base", roles: ["lector"] }],
    },
  });
  try {
    const admin = await login(router, "admin", "admin-12345");
    for (const u of ["base", "sup"]) await call(router, "POST", "usuario", { token: admin, body: { iusuario: u, password: `${u}-clave-123` } });
    // el rol del supervisor: todo menos `productos.eliminar`, y la matriz se edita por API
    const sup = await call(router, "POST", "permisos/s/roles", { token: admin, body: { clave: "supervisor", nombre: "Supervisor", permisos: ["productos.editar", "productos.config", "productos.config.ver", "reportes.ver", "reportes.auditoria"] } });
    assertEquals(sup.status, 200, JSON.stringify(sup.data));
    assertEquals((await call(router, "PUT", "permisos/s/usuarios/sup/roles", { token: admin, body: { roles: ["supervisor"] } })).status, 200);
    // leer la configuracion es OTRA accion que cambiarla: un rol puede tener una y no la otra
    await call(router, "POST", "permisos/s/roles", { token: admin, body: { clave: "consultor", nombre: "Consultor", permisos: ["productos.config.ver"] } });
    await call(router, "PUT", "permisos/s/usuarios/base/roles", { token: admin, body: { roles: ["lector", "consultor"] } });
    const base = await login(router, "base", "base-clave-123");
    const superv = await login(router, "sup", "sup-clave-123");
    const p = (await call(router, "POST", "producto", { token: base, body: { nombre: "A", precio: 1 } })).data;
    // delete vinculado a "productos.eliminar": el lector no la tiene
    const del = await call(router, "DELETE", `producto/${p.iproducto}`, { token: base });
    assertEquals(del.status, 403);
    // config: el lector no puede cambiar la configuracion; el supervisor si
    assertEquals((await call(router, "GET", "productos/cfg", { token: base })).status, 200);
    assertEquals((await call(router, "PUT", "productos/cfg", { token: base, body: { stockMinimo: 3 } })).status, 403);
    assertEquals((await call(router, "PUT", "productos/cfg", { token: superv, body: { stockMinimo: 3 } })).status, 200);
    assertEquals((await call(router, "GET", "productos/cfg", { token: superv })).status, 200);
    // ruta irregular con su acción + capacidad sólo de código
    assertEquals((await call(router, "GET", "reportes/ventas", { token: base })).status, 403);
    assertEquals((await call(router, "GET", "reportes/ventas", { token: superv })).data, { auditoria: true });
    // el supervisor tampoco tiene `productos.eliminar`: esa accion es de otro rol
    assertEquals((await call(router, "DELETE", `producto/${p.iproducto}`, { token: superv })).status, 403);
    // el perfil es el MISMO mapa que usa la puerta
    const perfilBase = (await call(router, "GET", "permisos/s/mios", { token: base })).data;
    const perfilSup = (await call(router, "GET", "permisos/s/mios", { token: superv })).data;
    assertEquals(perfilBase.permisos["productos.config"], false);
    assertEquals(perfilSup.permisos["productos.config"], true);
    assertEquals([perfilBase.permisos["reportes.auditoria"], perfilSup.permisos["reportes.auditoria"]], [false, true]);
    // una acción que NO está en el catálogo no concede nada (y con denyByDefault, se puede negar)
    assertEquals(perfilSup.permisos["DELETE:/producto/{iproducto}"], undefined);
  } finally {
    await cerrar();
  }
});

Deno.test("acciones personalizadas sin plugins: se omiten y `can` permite (seguridad en skip)", async () => {
  const db = sqliteDatabase();
  registry.secure(null);
  try {
    const router = createRouter(controllers(db), { basePath: "/api" });
    await router.seed();
    assertEquals((await call(router, "GET", "reportes/ventas")).data, { auditoria: true });
    assertEquals((await call(router, "DELETE", "producto/1")).status, 404);
  } finally {
    await db.destroy();
  }
});
