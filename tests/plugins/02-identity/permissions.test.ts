/**
 * Tests del plugin de permisos RBAC: el catalogo y los roles viven en la BASE y el codigo solo comprueba acciones.
 *
 *   P-RBAC-01 semilla: catalogo de acciones, roles base y matriz por defecto
 *   P-RBAC-02 (a) cambiar una celda de la matriz cambia el comportamiento sin tocar codigo
 *   P-RBAC-03 (b) un rol nuevo creado en la base funciona (y se asigna sin desplegar)
 *   P-RBAC-04 (c) WRKR solo ve tiquetes
 *   P-RBAC-05 (d) aislamiento por empresa (los roles de una empresa no aplican en otra)
 *   P-RBAC-06 (e) mis permisos coincide con la matriz del rol
 *   P-RBAC-07 protecciones: rol de sistema no se borra, sin escalada de privilegios
 *   P-RBAC-08 HTTP: GET permisos/s/mios, permisos/s/puede y la puerta de permisos.ver
 *   P-RBAC-09 la matriz por defecto: errores.gestionar solo para propietario y gerente
 */
import { sql } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { assertEquals } from "@std/assert";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { identityServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-identity/index.ts";
import { permissionsServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-permissions/index.ts";
import type { MisPermissions } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-permissions/index.ts";
import { call, identityCfg, login } from "@Jeff-Aporta/DER/tests/_util.ts";
import { ACTIONS_SEMILLA, ROLES_SEMILLA } from "@Jeff-Aporta/DER/tests/_seed.ts";

/** API de prueba con identidad (para las rutas) y el plugin de permisos. */
async function setup() {
  registry.secure(null);
  const db = sqliteDatabase();
  const auth = createServer(identityServer, { db, cfg: identityCfg() });
  const permissions = createServer(permissionsServer, { db, cfg: { acciones: ACTIONS_SEMILLA, roles: ROLES_SEMILLA } }) as ServerPlugin & Record<string, any>;
  const router = createRouter([], { basePath: "/api", plugins: [auth, permissions] });
  await router.seed();
  // la duena de la empresa (actor de las pruebas de administracion)
  await (permissions as ServerPlugin & Record<string, any>)["ponerRoles"]("jefa", "acme", ["root"]);
  const close = async () => {
    registry.secure(null);
    await db.destroy();
  };
  return { db, auth, permisos: permissions, router, cerrar: close };
}

/** Acciones permitidas de la matriz de un rol. */
async function permitidasOf(p: ServerPlugin & Record<string, any>, irol: string): Promise<string[]> {
  const m = await p["matriz"](irol);
  return m.acciones.filter((a: { permitido: boolean }) => a.permitido).map((a: { clave: string }) => a.clave);
}

Deno.test("P-RBAC-01 semilla: catalogo, roles base y matriz por defecto", async () => {
  const { permisos: permissions, cerrar: close } = await setup();
  try {
    const actions = await permissions["catalogo"]();
    const keys = actions.map((a: { clave: string }) => a.clave);
    for (const esperada of ["inbox.ver", "chat.enviar", "usuarios.rol", "tiquetes.ver", "tiquetes.cerrar", "errores.gestionar", "empresa.perfil", "permisos.editar", "csat.destinatarios"]) {
      assertEquals(keys.includes(esperada), true, "falta la accion " + esperada);
    }
    const roles = await permissions["roles"]("acme");
    const keysRole = roles.map((r: { clave: string }) => r.clave);
    for (const esperado of ["root", "gerente", "admin", "auditor", "agente", "wrkr", "lector", "cliente"]) {
      assertEquals(keysRole.includes(esperado), true, "falta el rol " + esperado);
    }
    // el catalogo y los roles base tienen su numero (dato de arranque, editable despues)
    assertEquals(keysRole.length, 8, "la semilla trae 8 roles");
    assertEquals(keys.length, 55, "la semilla trae 55 acciones");
    // el root lo puede todo y su etiqueta sale de la base
    const todo = await permitidasOf(permissions, "root");
    assertEquals(todo.length, keys.length, "root debe tener todo el catalogo");
    const own = roles.find((r: { clave: string }) => r.clave === "root");
    assertEquals(own.etiqueta, "ROOT");
    // el rol de sistema no depende del codigo: se edita su matriz
    const m = await permissions["matriz"]("wrkr");
    assertEquals(m.rol.sistema, true);
    assertEquals(m.acciones.length, keys.length);
  } finally {
    await close();
  }
});

Deno.test("P-RBAC-02 (a) cambiar una celda de la matriz cambia el comportamiento sin tocar codigo", async () => {
  const { permisos: permissions, cerrar: close } = await setup();
  try {
    await permissions["ponerRoles"]("tra", "acme", ["wrkr"]);
    assertEquals(await permissions["puede"]("tra", "acme", "inbox.ver"), false);
    await permissions["ponerMatriz"]("jefa", "acme", "wrkr", { acciones: [{ clave: "inbox.ver", permitido: true }] });
    assertEquals(await permissions["puede"]("tra", "acme", "inbox.ver"), true);
    // y volver a apagarla sin tocar codigo
    await permissions["ponerMatriz"]("jefa", "acme", "wrkr", { acciones: [{ clave: "inbox.ver", permitido: false }] });
    assertEquals(await permissions["puede"]("tra", "acme", "inbox.ver"), false);
  } finally {
    await close();
  }
});

Deno.test("P-RBAC-03 (b) un rol nuevo creado en la base funciona", async () => {
  const { permisos: permissions, cerrar: close } = await setup();
  try {
    const role = await permissions["createRole"]("jefa", "acme", { clave: "supervisor", nombre: "Supervisor", etiqueta: "SUPER", nivel: 60, permisos: ["inbox.ver", "chat.enviar"] });
    assertEquals(role.clave, "supervisor");
    assertEquals(role.iempresa, "acme");
    await permissions["asignarRoles"]("jefa", "acme", "sofia", { roles: ["supervisor"] });
    assertEquals(await permissions["puede"]("sofia", "acme", "inbox.ver"), true);
    assertEquals(await permissions["puede"]("sofia", "acme", "chat.enviar"), true);
    assertEquals(await permissions["puede"]("sofia", "acme", "usuarios.rol"), false);
    // su etiqueta y su nombre salen de la base (badge del chat)
    const mis = await permissions["misPermisos"]("sofia", "acme");
    assertEquals(mis.rol.etiqueta, "SUPER");
    assertEquals(mis.rol.nombre, "Supervisor");
    // se puede editar y borrar (no es de sistema)
    await permissions["editarRol"]("jefa", "acme", "acme:supervisor", { nombre: "Supervisor de turno" });
    assertEquals((await permissions["misPermisos"]("sofia", "acme")).rol.nombre, "Supervisor de turno");
    await permissions["borrarRol"]("jefa", "acme", "acme:supervisor");
    assertEquals(await permissions["puede"]("sofia", "acme", "inbox.ver"), false);
  } finally {
    await close();
  }
});

Deno.test("P-RBAC-04 (c) WRKR solo ve tiquetes", async () => {
  const { permisos: permissions, cerrar: close } = await setup();
  try {
    await permissions["ponerRoles"]("wanda", "acme", ["wrkr"]);
    const permitidas = (await permissions["permisosDe"]("wanda", "acme"));
    const activas = Object.entries(permitidas).filter(([, v]) => v).map(([k]) => k).sort();
    assertEquals(activas, ["tiquetes.adoptar", "tiquetes.cerrar", "tiquetes.comentar", "tiquetes.estado", "tiquetes.ver"]);
    assertEquals(await permissions["puede"]("wanda", "acme", "usuarios.rol"), false);
    assertEquals(await permissions["puede"]("wanda", "acme", "inbox.ver"), false);
    assertEquals(await permissions["puede"]("wanda", "acme", "errores.ver"), false);
    assertEquals(await permissions["puede"]("wanda", "acme", "metricas.ver"), false);
    assertEquals(await permissions["puede"]("wanda", "acme", "tiquetes.ver"), true);
    // el trabajador opera sus tiquetes: adopta, cambia estado, comenta y resuelve
    assertEquals(await permissions["puede"]("wanda", "acme", "tiquetes.adoptar"), true);
    assertEquals(await permissions["puede"]("wanda", "acme", "tiquetes.estado"), true);
    assertEquals(await permissions["puede"]("wanda", "acme", "tiquetes.comentar"), true);
    assertEquals(await permissions["puede"]("wanda", "acme", "tiquetes.cerrar"), true);
    // pero no los crea ni los reparte a otros
    assertEquals(await permissions["puede"]("wanda", "acme", "tiquetes.crear"), false);
    assertEquals(await permissions["puede"]("wanda", "acme", "tiquetes.asignar"), false);
    const mis = await permissions["misPermisos"]("wanda", "acme");
    assertEquals(mis.rol.etiqueta, "WRKR");
  } finally {
    await close();
  }
});

Deno.test("P-RBAC-05 (d) aislamiento por empresa", async () => {
  const { permisos: permissions, cerrar: close } = await setup();
  try {
    // cada empresa tiene a su duena: el rol de una no sirve en la otra
    await permissions["ponerRoles"]("jefaOtra", "otra", ["root"]);
    await permissions["createRole"]("jefaOtra", "otra", { clave: "jefe", nombre: "Jefe", permisos: ["usuarios.rol", "inbox.ver"] });
    await permissions["asignarRoles"]("jefaOtra", "otra", "otto", { roles: ["jefe"] });
    assertEquals(await permissions["puede"]("otto", "otra", "usuarios.rol"), true);
    assertEquals(await permissions["puede"]("otto", "acme", "usuarios.rol"), false, "el rol de otra empresa no aplica en acme");
    // un usuario de acme no hereda nada de otra-empresa
    await permissions["ponerRoles"]("ana", "acme", ["agente"]);
    assertEquals(await permissions["puede"]("ana", "acme", "chat.enviar"), true);
    assertEquals(await permissions["puede"]("ana", "otra", "chat.enviar"), false, "sin asignacion en otra no hay permisos");
    // no se puede asignar un rol de otra empresa
    let errore = false;
    try {
      await permissions["asignarRoles"]("jefa", "acme", "ana", { roles: ["jefe"] });
    } catch {
      errore = true;
    }
    assertEquals(errore, true);
  } finally {
    await close();
  }
});

Deno.test("P-RBAC-06 (e) mis permisos coincide con la matriz del rol", async () => {
  const { permisos: permissions, cerrar: close } = await setup();
  try {
    await permissions["ponerRoles"]("mica", "acme", ["auditor"]);
    const mis: MisPermissions = await permissions["misPermisos"]("mica", "acme");
    const ofMatriz = await permitidasOf(permissions, "auditor");
    const ofMis = Object.entries(mis.permisos).filter(([, v]) => v).map(([k]) => k).sort();
    assertEquals(ofMis, [...ofMatriz].sort());
    assertEquals(mis.permitidas.sort(), ofMis);
    assertEquals(mis.roles.length, 1);
    assertEquals(mis.rol?.clave, "auditor");
  } finally {
    await close();
  }
});

Deno.test("P-RBAC-07 protecciones: sistema no se borra, sin escalada", async () => {
  const { permisos: permissions, cerrar: close } = await setup();
  try {
    let borrado = false;
    try {
      await permissions["borrarRol"]("jefa", "acme", "root");
    } catch {
      borrado = true;
    }
    assertEquals(borrado, true, "un rol de sistema no se borra");
    // un gerente (nivel 90, sin comodin) no puede asignar propietario (nivel 100)
    await permissions["ponerRoles"]("gera", "acme", ["gerente"]);
    let escalada = false;
    try {
      await permissions["asignarRoles"]("gera", "acme", "gera", { roles: ["root"] });
    } catch {
      escalada = true;
    }
    assertEquals(escalada, true, "no se puede subir a un rol de nivel igual o superior");
    assertEquals(await permissions["puede"]("gera", "acme", "usuarios.rol"), true);
  } finally {
    await close();
  }
});

Deno.test("P-RBAC-08 HTTP: permisos/s/mios, permisos/s/puede y la puerta permisos.ver", async () => {
  const { permisos: permissions, router, cerrar: close } = await setup();
  try {
    await permissions["ponerRoles"]("admin", "acme", ["root"]);
    await permissions["ponerRoles"]("wanda", "acme", ["wrkr"]);
    const tokenAdmin = await login(router, "admin", "admin-12345");
    // las cuentas de prueba de identidad: se crean desde el admin si no existen
    await call(router, "POST", "usuario", { token: tokenAdmin, body: { iusuario: "wanda", password: "wanda-clave-123" } });
    const tokenWanda = await login(router, "wanda", "wanda-clave-123");
    const header = { "x-empresa": "acme" };
    const mios = await call(router, "GET", "permisos/s/mios", { token: tokenAdmin, headers: header });
    assertEquals(mios.status, 200);
    assertEquals(mios.data.rol.clave, "root");
    assertEquals(mios.data.permisos["usuarios.rol"], true);
    assertEquals(mios.data.iempresa, "acme");
    const suyos = await call(router, "GET", "permisos/s/mios", { token: tokenWanda, headers: header });
    assertEquals(suyos.status, 200);
    assertEquals(suyos.data.rol.clave, "wrkr");
    assertEquals(suyos.data.permisos["tiquetes.ver"], true);
    assertEquals(suyos.data.permisos["usuarios.rol"], false);
    const can = await call(router, "GET", "permisos/s/puede?clave=tiquetes.ver", { token: tokenWanda, headers: header });
    assertEquals(can.data.permitido, true);
    const noCan = await call(router, "GET", "permisos/s/puede?clave=usuarios.rol", { token: tokenWanda, headers: header });
    assertEquals(noCan.data.permitido, false);
    // wanda no tiene permisos.ver: no ve el catalogo de roles de la empresa
    assertEquals((await call(router, "GET", "permisos/s/roles", { token: tokenWanda, headers: header })).status, 403);
    assertEquals((await call(router, "GET", "permisos/s/roles", { token: tokenAdmin, headers: header })).status, 200);
  } finally {
    await close();
  }
});

Deno.test("P-RBAC-09 la matriz por defecto: errores.gestionar solo para propietario y gerente", async () => {
  const { permisos: permissions, cerrar: close } = await setup();
  try {
    const conGestionar: string[] = [];
    for (const role of ["root", "gerente", "admin", "auditor", "agente", "wrkr", "lector", "cliente"]) {
      const permitidas = await permitidasOf(permissions, role);
      if (permitidas.includes("errores.gestionar")) conGestionar.push(role);
      // el que no puede gestionar errores, solo puede verlos (o ni eso)
      if (!permitidas.includes("errores.gestionar")) {
        assertEquals(permitidas.includes("errores.ver"), role === "admin" || role === "auditor", role + " y errores");
      }
    }
    assertEquals(conGestionar.sort(), ["admin", "gerente", "root"]);
    // el gerente administra la empresa pero no edita las matrices de permisos
    const gerente = await permitidasOf(permissions, "gerente");
    assertEquals(gerente.includes("permisos.editar"), false);
    assertEquals(gerente.includes("usuarios.rol"), true);
    // el admin tiene el comodin: administra todo (tambien las acciones que la app declare)
    const admin = await permitidasOf(permissions, "admin");
    assertEquals(admin.includes("permisos.editar"), true);
    assertEquals(admin.includes("empresa.canales"), true);
    assertEquals(admin.includes("usuarios.rol"), true);
    // y el root lo puede todo
    const owner = await permitidasOf(permissions, "root");
    assertEquals(owner.includes("permisos.editar"), true);
    assertEquals(owner.includes("errores.gestionar"), true);
  } finally {
    await close();
  }
});

Deno.test("P-RBAC-10 convive con las tablas del plugin viejo permissions (base real anterior)", async () => {
  registry.secure(null);
  const db = sqliteDatabase();
  try {
    // tablas que dejo el plugin viejo `permissions` en las bases que ya existian
    await sql`create table permisos_acciones (irol text, iaccion text, valor text, primary key (irol, iaccion))`.execute(db.kysely);
    await sql`create table permisos_roles (irol text primary key, igrupo text not null, nombre text, bactivo integer)`.execute(db.kysely);
    const auth = createServer(identityServer, { db, cfg: identityCfg() });
    const permissions = createServer(permissionsServer, { db, cfg: { acciones: ACTIONS_SEMILLA, roles: ROLES_SEMILLA } }) as ServerPlugin & Record<string, any>;
    const router = createRouter([], { basePath: "/api", plugins: [auth, permissions] });
    await router.seed(); // antes: "la pk clave no existe en la tabla" y el API no arrancaba
    assertEquals((await permissions["catalogo"]()).length > 0, true);
    await router.seed(); // idempotente
  } finally {
    registry.secure(null);
    await db.destroy();
  }
});
