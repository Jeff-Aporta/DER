/** Seguridad del lab: sesión por cabecera `x-usuario` (sin contraseña) y permisos de DER evaluados por rol en cada ruta. */
import { assert, assertEquals } from "@std/assert";
import { appDePrueba, at, call } from "./_setup.ts";
import { USUARIOS_SEMILLA } from "../src/security.ts";

Deno.test("sesión: sin cabecera es anónimo (401 en rutas protegidas); usuario desconocido o inactivo 401", async () => {
  const app = await appDePrueba();
  try {
    assertEquals((await call(app, "GET", "sedes", { usuario: null })).status, 401);
    assertEquals((await call(app, "GET", "sedes", { usuario: "nadie" })).status, 401);
    assertEquals((await call(app, "GET", "sedes", { usuario: "dario" })).status, 200);
    assertEquals((await call(app, "GET", "doc", { usuario: null })).status, 200);
    const publico = await call(app, "GET", "lab/usuarios", { usuario: null });
    assertEquals(publico.status, 200);
    assertEquals(publico.data.map((u: { iusuario: string }) => u.iusuario).sort(), USUARIOS_SEMILLA.map((u) => u.iusuario).sort());
    assertEquals(publico.data.find((u: { iusuario: string }) => u.iusuario === "ana").roles, ["VENDEDOR"]);
    await call(app, "PUT", "usuario/dario", { body: { bactivo: false } });
    assertEquals((await call(app, "GET", "sedes", { usuario: "dario" })).status, 401);
  } finally {
    await app.db.destroy();
  }
});

Deno.test("permisos: cada rol sólo puede lo suyo; el rol base lee todo; ADMIN todo", async () => {
  const app = await appDePrueba();
  try {
    const c = app.controllers;
    const sede = at(await c.sedes.list(), 0);
    const vendedor = at(await c.vendedores.query({ where: { id_sede: sede.id_sede } }), 0);
    const cliente = at(await c.clientes.list(), 0);
    const [cafe] = await c.productos.query({ where: { sku: "ALI-001" } });
    assert(cafe);
    const venta = { id_sede: sede.id_sede, id_vendedor: vendedor.id_vendedor, id_cliente: cliente.id_cliente, items: [{ id_producto: cafe.id_producto, cantidad: 1 }] };
    const compra = { id_sede: sede.id_sede, id_producto: cafe.id_producto, cantidad: 1 };
    // base (dario): lee, no escribe
    assertEquals((await call(app, "GET", "ventas", { usuario: "dario" })).status, 200);
    assertEquals((await call(app, "GET", "ventas/cubo", { usuario: "dario" })).status, 200);
    assertEquals((await call(app, "POST", "ventas/registrar", { usuario: "dario", body: venta })).status, 403);
    assertEquals((await call(app, "POST", "sede", { usuario: "dario", body: { nombre: "X", ciudad: "Y" } })).status, 403);
    // vendedora (ana): ventas sí, compras y catálogo no
    assertEquals((await call(app, "POST", "ventas/registrar", { usuario: "ana", body: venta })).status, 200);
    assertEquals((await call(app, "POST", "inventarios/compra", { usuario: "ana", body: compra })).status, 403);
    assertEquals((await call(app, "POST", "productos/ajuste-precios", { usuario: "ana", body: {} })).status, 403);
    assertEquals((await call(app, "PUT", `producto/${cafe.id_producto}`, { usuario: "ana", body: { nombre: "Café" } })).status, 403);
    // bodega (beto): compras y transferencias sí, ventas no
    assertEquals((await call(app, "POST", "inventarios/compra", { usuario: "beto", body: compra })).status, 200);
    assertEquals((await call(app, "POST", "ventas/registrar", { usuario: "beto", body: venta })).status, 403);
    // gerente (carla): catálogo y precios sí, ventas no
    assertEquals((await call(app, "PUT", `producto/${cafe.id_producto}`, { usuario: "carla", body: { nombre: "Café 500 g premium" } })).status, 200);
    assertEquals((await call(app, "POST", "productos/limpieza", { usuario: "carla", body: { dryRun: true } })).status, 200);
    assertEquals((await call(app, "POST", "ventas/registrar", { usuario: "carla", body: venta })).status, 403);
    assertEquals((await call(app, "POST", "usuario", { usuario: "carla", body: { iusuario: "x", password: "sin-clave-laboratorio" } })).status, 403);
    // admin: todo, incluido el CRUD de usuarios y permisos
    assertEquals((await call(app, "POST", "ventas/registrar", { usuario: "admin", body: venta })).status, 200);
    assertEquals((await call(app, "POST", "usuario", { usuario: "admin", body: { iusuario: "elena", nombre: "Elena", password: "sin-clave-laboratorio" } })).status, 201);
    assertEquals((await call(app, "PUT", "permisos/s/usuarios/elena/roles", { usuario: "admin", body: { roles: ["vendedor"] } })).status, 200);
    assertEquals((await call(app, "POST", "ventas/registrar", { usuario: "elena", body: venta })).status, 200);
    assertEquals((await call(app, "POST", "inventarios/compra", { usuario: "elena", body: compra })).status, 403);
    // las entidades de sólo lectura no publican escrituras por CRUD (404), ni siquiera para admin
    assertEquals((await call(app, "POST", "venta", { usuario: "admin", body: {} })).status, 404);
    assertEquals((await call(app, "DELETE", "movimiento/1", { usuario: "admin" })).status, 404);
  } finally {
    await app.db.destroy();
  }
});

Deno.test("perfil: GET permisos/mios informa rol efectivo, roles vigentes y el valor por acción", async () => {
  const app = await appDePrueba();
  try {
    const ana = (await call(app, "GET", "permisos/s/mios", { usuario: "ana" })).data;
    assertEquals(ana.rol.clave, "vendedor");
    assertEquals(ana.roles.map((r: { clave: string }) => r.clave), ["vendedor"]);
    assertEquals(ana.permisos["ventas.registrar"], true);
    assertEquals(ana.permisos["inventario.comprar"], false);
    // una acción compartida por varios verbos se informa por la clave del catálogo
    assertEquals(ana.permisos["catalogo.escribir"], false);
    const carla = (await call(app, "GET", "permisos/s/mios", { usuario: "carla" })).data;
    assertEquals(carla.permisos["catalogo.escribir"], true);
    assertEquals(carla.permisos["ventas.registrar"], false);
    const dario = (await call(app, "GET", "permisos/s/mios", { usuario: "dario" })).data;
    assertEquals(dario.roles.map((r: { clave: string }) => r.clave), ["base"]);
    assertEquals(dario.permisos["ventas.registrar"], false);
    assertEquals(dario.permisos["reportes.cubo"], true);
    const admin = (await call(app, "GET", "permisos/s/mios", { usuario: "admin" })).data;
    assertEquals(admin.rol.clave, "admin");
    assertEquals(admin.permisos["seguridad.administrar"], true);
    // sin sesión, la ruta de permisos está protegida
    assertEquals((await call(app, "GET", "permisos/s/mios", { usuario: null })).status, 401);
    // el catálogo de acciones lista las del lab (y las del sistema de DER)
    const catalogo = (await call(app, "GET", "permisos/s/acciones", { usuario: "admin" })).data as { clave: string }[];
    const ids = catalogo.map((x) => x.clave);
    for (const id of ["ventas.registrar", "ventas.anular", "inventario.comprar", "inventario.transferir", "catalogo.escribir", "seguridad.administrar", "reportes.ranking"]) assert(ids.includes(id), id);
    // el catálogo de roles incluye los del lab
    const roles = (await call(app, "GET", "permisos/s/roles", { usuario: "admin" })).data as { clave: string; etiqueta: string | null }[];
    const rol = roles.find((r) => r.clave === "vendedor");
    assert(rol, "el rol vendedor debe existir");
    assertEquals(rol.etiqueta, "VENDEDOR");
  } finally {
    await app.db.destroy();
  }
});
