/**
 * Plugins de seguridad como JSON (`createServer` + `plugins` del Router): identidad (usuarios, hash, JWT, login/logout)
 * y la puerta de permisos (el plugin `permisos`: roles, acciones y matriz; es EL sistema de permisos de DER). Todo por
 * HTTP sobre el Router. También la validación de la configuración (Zod, `env:`, secret corto) y la hermeticidad:
 * identidad sin permisos y al revés.
 */
import { assert, assertEquals, assertMatch, assertNotEquals, assertThrows } from "@std/assert";
import { security } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { encodeQuery } from "@Jeff-Aporta/DER/src/01-objects/query.ts";
import type { Database } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { createRouter, createServer, resolveEnv, ServerController, sql } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import type { LoginResult } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-identity/index.ts";
import { identityServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-identity/index.ts";
import { permissionsServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-permissions/index.ts";
import { signJwt } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { CategoryEntity, ProductoEntity } from "@Jeff-Aporta/DER/labs/examples/domain.ts";
import { ADMIN, apiConPlugins, call, identityCfg, login, SECRET } from "@Jeff-Aporta/DER/tests/_util.ts";
import { ACTIONS_SEMILLA, ROLES_SEMILLA } from "@Jeff-Aporta/DER/tests/_seed.ts";

function controllers(db: Database) {
  const categories = new ServerController(CategoryEntity, { db, table: "categorias" }); // pública
  const products = new ServerController(ProductoEntity, { db, table: "productos", security: { public: ["list", "get", "doc"] } }); // el resto: sesión + permisos
  return [categories, products];
}

const setup = (cfg: Parameters<typeof apiConPlugins>[2] = { identity: { secret: "env:TEST_JWT_SECRET", iterations: 10_000, admin: ADMIN }, permisos: { acciones: ACTIONS_SEMILLA, roles: ROLES_SEMILLA, admins: ["admin"], rolAdmin: "admin" }, env: { TEST_JWT_SECRET: SECRET } }) => {
  const db = sqliteDatabase();
  return apiConPlugins(db, controllers(db), cfg);
};

Deno.test("seguridad: sin plugins no aplica (skip), aunque las rutas declaren security", async () => {
  const { router, cerrar: close } = await setup({});
  try {
    assertEquals(registry.secured, false);
    assertEquals((await call(router, "POST", "producto", { body: { nombre: "A", precio: 1 } })).status, 201);
    assertEquals((await call(router, "DELETE", "producto/1")).status, 200);
    assertEquals((await call(router, "POST", "usuarios/login", { body: {} })).status, 404); // sin plugin no hay /login
  } finally {
    await close();
  }
});

Deno.test("identidad: login/logout, rutas públicas vs protegidas y validación del token", async () => {
  const { router, cerrar: close } = await setup();
  try {
    const mal = await call(router, "POST", "usuarios/login", { body: { usuario: "admin", password: "otra-cosa" } });
    assertEquals([mal.status, mal.data.error], [401, "Usuario o contraseña inválidos"]);
    assertEquals((await call(router, "POST", "usuarios/login", { body: { usuario: "nadie", password: "x" } })).status, 401);
    assertEquals((await call(router, "POST", "usuarios/login", { body: { usuario: "admin" } })).status, 400);
    const ok = await call(router, "POST", "usuarios/login", { body: { usuario: "admin", password: "admin-12345" } });
    const res = ok.data as LoginResult;
    assertEquals([ok.status, res.tipo, res.usuario.iusuario], [200, "Bearer", "admin"]);
    assertMatch(res.token, /^[\w-]+\.[\w-]+\.[\w-]+$/);
    // públicas: sin token (y un token basura en una pública no bloquea)
    assertEquals((await call(router, "GET", "productos")).status, 200);
    assertEquals((await call(router, "GET", "categorias", { token: "basura" })).status, 200);
    // protegidas
    assertEquals((await call(router, "POST", "producto", { body: { nombre: "A", precio: 1 } })).status, 401);
    const basura = await call(router, "POST", "producto", { token: "a.b.c", body: { nombre: "A", precio: 1 } });
    assertEquals(basura.status, 401);
    assertMatch(basura.data.error, /^Token inválido/);
    assertEquals((await call(router, "POST", "producto", { token: res.token, body: { nombre: "A", precio: 1 } })).status, 201);
    // logout revoca: el mismo token deja de servir
    assertEquals((await call(router, "DELETE", "usuario/logout", { token: res.token })).status, 204);
    const tras = await call(router, "POST", "producto", { token: res.token, body: { nombre: "B", precio: 1 } });
    assertEquals([tras.status, tras.data.error], [401, "Sesión cerrada o inexistente"]);
    assertEquals((await call(router, "DELETE", "usuario/logout")).status, 401);
  } finally {
    await close();
  }
});

Deno.test("identidad: alg distinto de HS384, firma ajena y token vencido se rechazan con códigos distintos", async () => {
  const { router, auth, cerrar: close } = await setup();
  try {
    const now = Math.floor(Date.now() / 1000);
    await auth.controllers["sesiones"]!.post({ jti: "s1", iusuario: "admin", emitido: new Date(), expira: new Date() });
    const expired = await signJwt({ sub: "admin", jti: "s1", iat: now - 100, exp: now - 10 }, SECRET);
    const r1 = await call(router, "POST", "producto", { token: expired, body: { nombre: "A", precio: 1 } });
    assertEquals([r1.status, r1.data.error], [401, "Token vencido"]);
    const ajeno = await signJwt({ sub: "admin", jti: "s1", iat: now, exp: now + 60 }, "otra-secret-con-mas-de-32-caracteres!!");
    assertMatch((await call(router, "POST", "producto", { token: ajeno, body: {} })).data.error, /firma/);
    const [, payload] = expired.split(".");
    const none = `${btoa(JSON.stringify({ alg: "none", typ: "JWT" })).replace(/=+$/, "")}.${payload}.`;
    assertMatch((await call(router, "POST", "producto", { token: none, body: {} })).data.error, /Token inválido/);
  } finally {
    await close();
  }
});

Deno.test("identidad: usuarios con hash PBKDF2+pepper, nunca expuesto ni consultable; pojos indirectos", async () => {
  const { db, router, auth, cerrar: close } = await setup();
  try {
    const admin = await login(router, "admin", "admin-12345");
    const signup = await call(router, "POST", "usuario", { token: admin, body: { iusuario: "ana", nombre: "Ana", password: "ana-secreta-1" } });
    assertEquals(signup.status, 201);
    assertEquals([signup.data.hash, signup.data.password], [undefined, undefined]);
    const corta = await call(router, "POST", "usuario", { token: admin, body: { iusuario: "x", password: "123" } });
    assertEquals([corta.status, corta.data.error], [400, "La contraseña debe tener al menos 8 caracteres"]);
    const got = await call(router, "GET", "usuario/ana", { token: admin });
    assertEquals(Object.keys(got.data).sort(), ["bactivo", "creado", "email", "iusuario", "jdata", "nombre"]);
    assertEquals((await call(router, "GET", `usuarios?q=${encodeQuery({ select: ["hash"] })}`, { token: admin })).status, 400);
    assertEquals((await call(router, "GET", `usuarios?q=${encodeQuery({ where: { hash: "x" } })}`, { token: admin })).status, 400);
    const { rows } = await sql<{ hash: string }>`select hash from id_usuarios where iusuario = 'ana'`.execute(db.kysely);
    const hash = rows[0]?.hash ?? "";
    assertMatch(hash, /^pbkdf2-sha256\$10000\$[\w-]{22}\$[\w-]{43}$/);
    assert(!hash.includes("ana-secreta-1"));
    // misma contraseña → otro hash (sal aleatoria)
    await call(router, "POST", "usuario", { token: admin, body: { iusuario: "bea", password: "ana-secreta-1" } });
    const { rows: r2 } = await sql<{ hash: string }>`select hash from id_usuarios where iusuario = 'bea'`.execute(db.kysely);
    assertNotEquals(r2[0]?.hash, hash);
    assertEquals((await call(router, "POST", "usuarios/login", { body: { usuario: "ana", password: "ana-secreta-1" } })).status, 200);
    // cambio de contraseña por PUT
    await call(router, "PUT", "usuario/ana", { token: admin, body: { password: "nueva-clave-2" } });
    assertEquals((await call(router, "POST", "usuarios/login", { body: { usuario: "ana", password: "ana-secreta-1" } })).status, 401);
    assertEquals((await call(router, "POST", "usuarios/login", { body: { usuario: "ana", password: "nueva-clave-2" } })).status, 200);
    // el plugin no expone clases: los pojos salen del controller o del registro por su plural
    const u = auth.controllers["usuarios"]!.pojo({ iusuario: "caro" });
    assertEquals([u.iusuario, registry.pojo<{ iusuario: string } & typeof u>("usuarios", { iusuario: "dani" }).iusuario], ["caro", "dani"]);
    assertEquals(registry.entity("usuarios").table, "id_usuarios");
  } finally {
    await close();
  }
});

Deno.test("permisos: la puerta del registro decide con la MISMA matriz que ve el front (aliases y denyByDefault)", async () => {
  const { router, cerrar: close } = await setup({ identity: identityCfg(), permisos: { admins: ["admin"], rolAdmin: "admin", aliases: { "DELETE:/producto/{iproducto}": "productos.borrar" }, denyByDefault: true, accionesExtra: [{ clave: "productos.borrar", grupo: "productos", descripcion: "Borrar productos" }] } });
  try {
    const admin = await login(router, "admin", "admin-12345");
    await call(router, "POST", "usuario", { token: admin, body: { iusuario: "ana", password: "ana-clave-123" } });
    const ana = await login(router, "ana", "ana-clave-123");
    const p = (await call(router, "POST", "producto", { token: admin, body: { nombre: "A", precio: 1 } })).data;
    // con denyByDefault, una acción que no está en el catálogo se NIEGA
    const denegada = await call(router, "POST", "producto", { token: ana, body: { nombre: "B", precio: 1 } });
    assertEquals(denegada.status, 403);
    // el admin tiene el comodín: puede
    assertEquals((await call(router, "POST", "producto", { token: admin, body: { nombre: "B", precio: 1 } })).status, 201);
    // el alias traduce el id de ruta a una clave del catálogo: se puede negar por clave
    const negada = await call(router, "DELETE", `producto/${p.iproducto}`, { token: ana });
    assertEquals(negada.status, 403);
    // el front ve el mismo mapa de permisos que usa la puerta
    const mios = (await call(router, "GET", "permisos/s/mios", { token: ana })).data;
    assertEquals(mios.permisos["productos.borrar"], false);
    assertEquals(mios.permisos["productos.editar"], undefined);
  } finally {
    await close();
  }
});

Deno.test("permisos: sólo identidad (sin plugin de permisos = sólo sesión)", async () => {
  const onlyJwt = await setup({ identity: identityCfg() });
  try {
    const admin = await login(onlyJwt.router, "admin", "admin-12345");
    assertEquals((await call(onlyJwt.router, "DELETE", "producto/1", { token: admin })).status, 404);
    assertEquals((await call(onlyJwt.router, "DELETE", "producto/1")).status, 401);
    assertEquals((await call(onlyJwt.router, "GET", "permisos/s/mios")).status, 404);
  } finally {
    await onlyJwt.cerrar();
  }
});

Deno.test("hermeticidad: permisos con un sistema de identidad propio del consumidor (sin plugin de identidad)", async () => {
  const db = sqliteDatabase();
  registry.secure(null);
  try {
    // el consumidor define su propia extracción de sesión: `x-user` → sesión
    registry.secure({ extract: (req) => (req.headers.get("x-user") ? { id: req.headers.get("x-user")! } : null) });
    const permissions = createServer(permissionsServer, { db, cfg: { acciones: ACTIONS_SEMILLA, roles: ROLES_SEMILLA, admins: ["root"], rolAdmin: "root" } });
    const router = createRouter(controllers(db), { basePath: "/api", plugins: [permissions] });
    await router.seed();
    const as = (u: string) => ({ headers: { "x-user": u } });
    assertEquals((await call(router, "POST", "producto", { body: { nombre: "A", precio: 1 } })).status, 401);
    assertEquals((await call(router, "POST", "producto", { ...as("root"), body: { nombre: "A", precio: 1 } })).status, 201);
    // el que no tiene rol, no puede ni ver sus permisos
    assertEquals((await call(router, "GET", "permisos/s/mios", as("pepe"))).status, 200);
    assertEquals((await call(router, "GET", "permisos/s/mios", as("root"))).status, 200);
  } finally {
    registry.secure(null);
    await db.destroy();
  }
});

Deno.test("hermeticidad: identidad con un sistema de permisos propio del consumidor (sin plugin de permisos)", async () => {
  const db = sqliteDatabase();
  registry.secure(null);
  try {
    const vistos: string[] = [];
    registry.secure({ permissions: (info, action) => { vistos.push(`${info?.id}:${action}`); return { allowed: action !== "DELETE:/producto/{iproducto}", value: "ok" }; } });
    const auth = createServer(identityServer, { db, cfg: identityCfg() });
    const router = createRouter(controllers(db), { basePath: "/api", plugins: [auth] });
    await router.seed();
    const admin = await login(router, "admin", "admin-12345");
    assertEquals((await call(router, "POST", "producto", { token: admin, body: { nombre: "A", precio: 1 } })).status, 201);
    assertEquals((await call(router, "DELETE", "producto/1", { token: admin })).status, 403);
    assertEquals(vistos, ["admin:POST:/producto", "admin:DELETE:/producto/{iproducto}"]);
  } finally {
    registry.secure(null);
    await db.destroy();
  }
});

Deno.test("seguridad: /doc es pública por defecto (contexto para agentes), salvo que se proteja explícitamente", async () => {
  const db = sqliteDatabase();
  const ctrls = [new ServerController(CategoryEntity, { db, table: "categorias", security, exposeDoc: true }), new ServerController(ProductoEntity, { db, table: "productos", exposeDoc: true, security: { protected: ["post", "doc"] } })];
  const { router, cerrar: close } = await apiConPlugins(db, ctrls, { identity: identityCfg(), permisos: { acciones: ACTIONS_SEMILLA, roles: ROLES_SEMILLA, admins: ["admin"], rolAdmin: "admin" } });
  try {
    const doc = (p: string) => router.fetch(new Request(`http://t/api/${p}`)); // markdown, no JSON
    assertEquals((await doc("categorias/doc")).status, 200);
    assertEquals((await call(router, "GET", "categorias")).status, 401);
    assertEquals((await doc("productos/doc")).status, 401); // protegida a propósito
  } finally {
    await close();
  }
});

Deno.test("config: JSON inválido, env ausente, secret corto, env del runtime y resolveEnv", () => {
  const db = sqliteDatabase();
  registry.secure(null);
  try {
    assertThrows(() => createServer(identityServer, { db, cfg: { secret: "x".repeat(40), extra: 1 } }), Error, "inválida");
    assertThrows(() => createServer(identityServer, { db, cfg: { secret: "env:NO_EXISTE_ESTA_VAR" } }), Error, "NO_EXISTE_ESTA_VAR");
    assertThrows(() => createServer(identityServer, { db, cfg: { secret: "corta" } }), Error, "32");
    assertThrows(() => createServer(identityServer, { db, cfg: { secret: SECRET, security: { maxAttempts: 0 } } }));
    assertThrows(() => createServer(identityServer, { db, cfg: { secret: SECRET, security: { password: { minLength: 4 } } } }));
    assertEquals(resolveEnv("env:MI_VAR", { MI_VAR: "valor" }), "valor");
    assertEquals(resolveEnv("literal"), "literal");
    const ok = createServer(identityServer, { db, cfg: { secret: "env:S", security: { maxAttempts: 3, travel: { enabled: true, minMinutes: 10 } } }, env: { S: SECRET } });
    assertEquals([ok.cfg["secret"], ok.state["maxAttempts"], ok.list.length], [SECRET, 3, 4]);
  } finally {
    db.destroy();
    registry.secure(null);
  }
});
