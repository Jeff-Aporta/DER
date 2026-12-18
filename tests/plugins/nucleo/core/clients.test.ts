/**
 * Lado cliente de los plugins JSON (`createClient`): identidad y permisos contra el router real, importados desde la
 * entrada de cliente (sólo zod). Un `ClientController` por entidad, `call()` de las irregulares y las `ops`.
 */
import { assert, assertEquals, assertRejects } from "@std/assert";
import { security } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import { ClientController, HttpError, ValidationError } from "@Jeff-Aporta/DER/src/02-controllers/client/index.ts";
import { createClient, identity, permisos } from "@Jeff-Aporta/DER/src/03-plugins/client.ts";
import { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { CategoryEntity, ProductoEntity } from "@Jeff-Aporta/DER/labs/examples/domain.ts";
import { apiConPlugins, identityCfg } from "@Jeff-Aporta/DER/tests/_util.ts";

async function setup() {
  const db = sqliteDatabase();
  const ctrls = [new ServerController(CategoryEntity, { db, table: "categorias" }), new ServerController(ProductoEntity, { db, table: "productos", security })];
  const api = await apiConPlugins(db, ctrls, { identity: identityCfg(), permisos: { admins: ["admin"], rolAdmin: "admin", accionesExtra: [{ clave: "productos.ver", grupo: "productos", descripcion: "Ver productos" }] } });
  let calls = 0;
  const fetchFn: typeof fetch = (input, init) => {
    calls++;
    return api.router.fetch(new Request(input, init));
  };
  return { ...api, fetchFn, llamadas: () => calls };
}

Deno.test("identity: login guarda el token, headers lo inyecta en otros controllers, logout lo revoca", async () => {
  const { fetchFn, llamadas: calls, cerrar: close } = await setup();
  try {
    const tokens: (string | null)[] = [];
    const auth = createClient(identity, { baseUrl: "http://t/api", fetch: fetchFn, onToken: (t) => tokens.push(t) });
    const products = new ClientController(ProductoEntity, { baseUrl: "http://t/api", fetch: fetchFn, headers: auth.headers });
    // validación local con el mismo Zod que el server: no sale la petición
    const antes = calls();
    await assertRejects(() => auth["login"]({ usuario: "admin", password: "" }), ValidationError, "contraseña");
    assertEquals(calls(), antes);
    await assertRejects(() => auth["login"]({ usuario: "admin", password: "mala-clave" }), HttpError, "inválidos");
    await assertRejects(() => products.post({ nombre: "A", precio: 1 }), HttpError, "Requiere autenticación");
    const r = await auth["login"]({ usuario: "admin", password: "admin-12345" });
    assertEquals([auth.token, tokens.at(-1)], [r.token, r.token]);
    assertEquals((await products.post({ nombre: "A", precio: 1 })).nombre, "A");
    // CRUD de usuarios con el mismo cliente (controllers por clave del JSON; pojos indirectos)
    const users = auth.controllers["usuarios"]!;
    await users.post(users.pojo({ iusuario: "ana", nombre: "Ana", password: "ana-clave-123" }));
    assertEquals((await users.get({ iusuario: "ana" }))?.nombre, "Ana");
    const old = auth.token;
    await auth["logout"]();
    assertEquals([auth.token, tokens.at(-1)], [null, null]);
    const other = new ClientController(ProductoEntity, { baseUrl: "http://t/api", fetch: fetchFn, headers: { authorization: `Bearer ${old}` } });
    await assertRejects(() => other.post({ nombre: "B", precio: 1 }), HttpError, "Sesión cerrada");
  } finally {
    await close();
  }
});

Deno.test("permisos: perfil (mios), catalogo de acciones, roles y matriz (validada en el cliente)", async () => {
  const { fetchFn, llamadas: calls, cerrar: close } = await setup();
  try {
    const auth = createClient(identity, { baseUrl: "http://t/api", fetch: fetchFn });
    const per = createClient(permisos, { baseUrl: "http://t/api", fetch: fetchFn, headers: auth.headers });
    const antes = calls();
    await assertRejects(() => per["createRole"]({ clave: "", nombre: "X" }), ValidationError);
    assertEquals(calls(), antes);
    await auth["login"]({ usuario: "admin", password: "admin-12345" });
    const mios = await per["misPermisos"]();
    assertEquals(mios.rol?.clave, "admin", "el admin de la semilla tiene el rol admin");
    assertEquals(mios.permisos["permisos.ver"], true, "el admin tiene el comodin");
    const cat = await per["acciones"]();
    assert(cat.some((a: { clave: string }) => a.clave === "permisos.editar"), "el catalogo trae las acciones de permisos");
    const role = await per["createRole"]({ clave: "vendedor", nombre: "Vendedor", permisos: ["productos.ver"] });
    assertEquals(role.clave, "vendedor");
    const matriz = await per["matriz"]("vendedor");
    assertEquals(matriz.acciones.find((a: { clave: string }) => a.clave === "productos.ver")?.permitido, true);
    const puesta = await per["ponerMatriz"]("vendedor", { acciones: [{ clave: "productos.ver", permitido: false }] });
    assertEquals(puesta.acciones.find((a: { clave: string }) => a.clave === "productos.ver")?.permitido, false);
    const assign = await per["asignarRoles"]("vendedor", { roles: ["vendedor"] });
    assertEquals(assign.roles, ["vendedor"]);
    const ofUsuario = await per["rolesUsuario"]("vendedor");
    assertEquals(ofUsuario.map((a: { irol: string }) => a.irol), ["vendedor"]);
    assertEquals((await per["puede"]("permisos.editar")).permitido, true, "el admin puede editar permisos");
  } finally {
    await close();
  }
});
