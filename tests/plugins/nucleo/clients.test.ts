/**
 * Lado cliente de los plugins JSON (`createClient`): identidad y permisos contra el router real, importados desde la
 * entrada de cliente (sólo zod). Un `ClientController` por entidad, `call()` de las irregulares y las `ops`.
 */
import { assert, assertEquals, assertRejects } from "@std/assert";
import { security } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import { ClientController, HttpError, ValidationError } from "@Jeff-Aporta/DER/src/02-controllers/client/index.ts";
import { createClient, identity, permisos } from "@Jeff-Aporta/DER/src/03-plugins/client.ts";
import { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { CategoriaEntity, ProductoEntity } from "@Jeff-Aporta/DER/agents/labs/examples/domain.ts";
import { apiConPlugins, identityCfg } from "@Jeff-Aporta/DER/tests/_util.ts";

async function setup() {
  const db = sqliteDatabase();
  const ctrls = [new ServerController(CategoriaEntity, { db, table: "categorias" }), new ServerController(ProductoEntity, { db, table: "productos", security })];
  const api = await apiConPlugins(db, ctrls, { identity: identityCfg(), permisos: { admins: ["admin"], rolAdmin: "admin", accionesExtra: [{ clave: "productos.ver", grupo: "productos", descripcion: "Ver productos" }] } });
  let llamadas = 0;
  const fetchFn: typeof fetch = (input, init) => {
    llamadas++;
    return api.router.fetch(new Request(input, init));
  };
  return { ...api, fetchFn, llamadas: () => llamadas };
}

Deno.test("identity: login guarda el token, headers lo inyecta en otros controllers, logout lo revoca", async () => {
  const { fetchFn, llamadas, cerrar } = await setup();
  try {
    const tokens: (string | null)[] = [];
    const auth = createClient(identity, { baseUrl: "http://t/api", fetch: fetchFn, onToken: (t) => tokens.push(t) });
    const productos = new ClientController(ProductoEntity, { baseUrl: "http://t/api", fetch: fetchFn, headers: auth.headers });
    // validación local con el mismo Zod que el server: no sale la petición
    const antes = llamadas();
    await assertRejects(() => auth["login"]({ usuario: "admin", password: "" }), ValidationError, "contraseña");
    assertEquals(llamadas(), antes);
    await assertRejects(() => auth["login"]({ usuario: "admin", password: "mala-clave" }), HttpError, "inválidos");
    await assertRejects(() => productos.post({ nombre: "A", precio: 1 }), HttpError, "Requiere autenticación");
    const r = await auth["login"]({ usuario: "admin", password: "admin-12345" });
    assertEquals([auth.token, tokens.at(-1)], [r.token, r.token]);
    assertEquals((await productos.post({ nombre: "A", precio: 1 })).nombre, "A");
    // CRUD de usuarios con el mismo cliente (controllers por clave del JSON; pojos indirectos)
    const usuarios = auth.controllers["usuarios"]!;
    await usuarios.post(usuarios.pojo({ iusuario: "ana", nombre: "Ana", password: "ana-clave-123" }));
    assertEquals((await usuarios.get({ iusuario: "ana" }))?.nombre, "Ana");
    const viejo = auth.token;
    await auth["logout"]();
    assertEquals([auth.token, tokens.at(-1)], [null, null]);
    const otro = new ClientController(ProductoEntity, { baseUrl: "http://t/api", fetch: fetchFn, headers: { authorization: `Bearer ${viejo}` } });
    await assertRejects(() => otro.post({ nombre: "B", precio: 1 }), HttpError, "Sesión cerrada");
  } finally {
    await cerrar();
  }
});

Deno.test("permisos: perfil (mios), catalogo de acciones, roles y matriz (validada en el cliente)", async () => {
  const { fetchFn, llamadas, cerrar } = await setup();
  try {
    const auth = createClient(identity, { baseUrl: "http://t/api", fetch: fetchFn });
    const per = createClient(permisos, { baseUrl: "http://t/api", fetch: fetchFn, headers: auth.headers });
    const antes = llamadas();
    await assertRejects(() => per["crearRol"]({ clave: "", nombre: "X" }), ValidationError);
    assertEquals(llamadas(), antes);
    await auth["login"]({ usuario: "admin", password: "admin-12345" });
    const mios = await per["misPermisos"]();
    assertEquals(mios.rol?.clave, "admin", "el admin de la semilla tiene el rol admin");
    assertEquals(mios.permisos["permisos.ver"], true, "el admin tiene el comodin");
    const cat = await per["acciones"]();
    assert(cat.some((a: { clave: string }) => a.clave === "permisos.editar"), "el catalogo trae las acciones de permisos");
    const rol = await per["crearRol"]({ clave: "vendedor", nombre: "Vendedor", permisos: ["productos.ver"] });
    assertEquals(rol.clave, "vendedor");
    const matriz = await per["matriz"]("vendedor");
    assertEquals(matriz.acciones.find((a: { clave: string }) => a.clave === "productos.ver")?.permitido, true);
    const puesta = await per["ponerMatriz"]("vendedor", { acciones: [{ clave: "productos.ver", permitido: false }] });
    assertEquals(puesta.acciones.find((a: { clave: string }) => a.clave === "productos.ver")?.permitido, false);
    const asignar = await per["asignarRoles"]("vendedor", { roles: ["vendedor"] });
    assertEquals(asignar.roles, ["vendedor"]);
    const delUsuario = await per["rolesUsuario"]("vendedor");
    assertEquals(delUsuario.map((a: { irol: string }) => a.irol), ["vendedor"]);
    assertEquals((await per["puede"]("permisos.editar")).permitido, true, "el admin puede editar permisos");
  } finally {
    await cerrar();
  }
});
