/**
 * El plugin de roles (`id-roles`): roles GLOBALES (usuario) y POR APP (usuario ↔ app ↔ rol), sin nombres quemados.
 *
 * - Los helpers puros leen `sesion.roles` (o `sesion.claims.roles`): un rol en otra app no cuenta.
 * - El plugin asigna/quita (idempotente), respeta el catálogo de la app, siembra desde la config y carga los roles
 *   en la sesión (`conRoles`); `GET roles/s/mios` devuelve los del usuario de la sesión.
 * - Integración: con identidad (login real) y con vistas (`enriquecer` + `politicaPorRoles`).
 */
import { assert, assertEquals, assertRejects } from "@std/assert";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { identityServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-identity/index.ts";
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { politicaPorRoles, rolesOfSession, rolesServer, tieneRoleEnApp, tieneRoleGlobal } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-roles/index.ts";
import { cleanCacheTemplates, viewsServer } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-views/index.ts";
import type { ViewCtx } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-views/index.ts";
import { call, identityCfg, login } from "@Jeff-Aporta/DER/tests/_util.ts";

const ANA: SessionInfo = { id: "ana", roles: { globales: [], apps: { "7": ["admn_main"], "8": ["usr_cli"] } } };
const ROOT: SessionInfo = { id: "raiz", claims: { roles: { globales: ["root"], apps: {} } } };

Deno.test("roles (puro): tieneRolGlobal / tieneRolEnApp leen la sesión; un rol en otra app no cuenta", () => {
  assert(tieneRoleEnApp(ANA, "7", "admn_main"));
  assert(!tieneRoleEnApp(ANA, "8", "admn_main"), "admn_main en la 7 no lo es en la 8");
  assert(tieneRoleEnApp(ANA, "8", "usr_cli"));
  assert(!tieneRoleGlobal(ANA, "root"));
  assert(tieneRoleGlobal(ROOT, "root"), "también desde claims.roles (JWT)");
  assertEquals(rolesOfSession(null), { globales: [], apps: {} });
  assertEquals(rolesOfSession({ id: "x", roles: "basura" }), { globales: [], apps: {} }, "roles mal formados = sin roles");
});

Deno.test("roles (puro): politicaPorRoles — algún global, o algún rol de la app pedida", () => {
  const politica = politicaPorRoles({ globales: ["root"], app: ["admn_main"] });
  assert(politica(ROOT, null));
  assert(politica(ANA, "7"));
  assert(!politica(ANA, "8"));
  assert(!politica(ANA, null));
});

Deno.test("roles (plugin): asignar/quitar idempotente, catálogo, semilla, conRoles y usuariosConRolEnApp", async () => {
  const db = sqliteDatabase();
  const roles = createServer(rolesServer, { db, cfg: { catalogo: { globales: ["root"], app: ["admn_main", "usr_cli"] }, semilla: { globales: [{ iusuario: "env:ROOT_INICIAL", rol: "root" }] } }, env: { ROOT_INICIAL: "3000000000" } });
  try {
    for (const c of roles.list) await c.seed();
    await roles.seed();
    await roles.seed();
    await roles["asignarEnApp"]("ana", "7", "admn_main");
    await roles["asignarEnApp"]("ana", "7", "admn_main");
    await roles["asignarEnApp"]("ana", "8", "usr_cli");
    await roles["asignarEnApp"]("beto", "8", "admn_main");
    assertEquals(await roles["rolesDe"]("3000000000"), { globales: ["root"], apps: {} }, "la semilla viene de la config (env)");
    assertEquals(await roles["rolesDe"]("ana"), { globales: [], apps: { "7": ["admn_main"], "8": ["usr_cli"] } });
    assertEquals(await roles["usuariosConRolEnApp"]("8", "admn_main"), ["beto"], "sólo los admins de esa app");
    await assertRejects(() => roles["asignarGlobal"]("ana", "jefe"), Error, "catálogo");
    await assertRejects(() => roles["asignarEnApp"]("ana", "7", "Mayus"), Error, "Rol inválido");
    const session = await roles["conRoles"]({ id: "ana" });
    assert(tieneRoleEnApp(session, "7", "admn_main"));
    await roles["quitarEnApp"]("ana", "7", "admn_main");
    await roles["quitarEnApp"]("ana", "7", "admn_main");
    assertEquals(await roles["rolesDe"]("ana"), { globales: [], apps: { "8": ["usr_cli"] } });
  } finally {
    await db.destroy();
  }
});

Deno.test("roles + identidad + vistas: GET roles/s/mios y una vista protegida por roles (root global o admn_main de la app)", async () => {
  cleanCacheTemplates();
  const db = sqliteDatabase();
  registry.secure(null);
  const auth = createServer(identityServer, { db, cfg: identityCfg() });
  const roles = createServer(rolesServer, { db, cfg: {} });
  const traer = (): Promise<Response> => Promise.resolve(new Response("<p>{{quien}} en {{app}}</p>"));
  const views = createServer(viewsServer, {
    db,
    cfg: {},
    services: {
      fetch: traer,
      enriquecer: (s: SessionInfo) => roles["conRoles"](s),
      vistas: [{
        nombre: "admin",
        template: { url: "https://x.test/admin.template.html" },
        acceso: "protegido",
        politica: politicaPorRoles({ globales: ["root"], app: ["admn_main"] }),
        vars: ({ sesion: session, app }: ViewCtx) => ({ quien: session?.id ?? "", app: app ?? "" }),
      }],
    },
  });
  const router = createRouter([], { basePath: "/api", plugins: [auth, roles, views] });
  try {
    await router.seed();
    await auth.controllers["usuarios"]!.post({ iusuario: "ana", nombre: "Ana", password: "ana-12345678" });
    await roles["asignarEnApp"]("ana", "7", "admn_main");
    const token = await login(router, "ana", "ana-12345678");
    const mios = await call(router, "GET", "roles/s/mios", { token });
    assertEquals(mios.status, 200);
    assertEquals(mios.data, { globales: [], apps: { "7": ["admn_main"] } });
    const without = await call(router, "GET", "roles/s/mios");
    assertEquals(without.status, 401);
    const pedir = (route: string, t?: string): Promise<Response> => router.fetch(new Request(`http://t/${route}`, { headers: t ? { authorization: `Bearer ${t}` } : {} }));
    const ok = await pedir("views/admin?app=7", token);
    assertEquals(ok.status, 200);
    assertEquals(await ok.text(), "<p>ana en 7</p>");
    const other = await pedir("views/admin?app=8", token);
    assertEquals(other.status, 403);
    await other.body?.cancel();
    const adminToken = await login(router, "admin", "admin-12345");
    const noRoot = await pedir("views/admin?app=7", adminToken);
    assertEquals(noRoot.status, 403, "sin rol no entra");
    await noRoot.body?.cancel();
    await roles["asignarGlobal"]("admin", "root");
    const root = await pedir("views/admin?app=99", adminToken);
    assertEquals(root.status, 200, "root global entra a cualquier app");
    await root.body?.cancel();
  } finally {
    registry.secure(null);
    await db.destroy();
  }
});
