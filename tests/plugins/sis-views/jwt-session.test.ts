/**
 * El JWT de sesión de identidad: 48 h por defecto (configurable), renovable, verificado en las rutas protegidas y en
 * `/views` (por `Authorization: Bearer` o por la cookie de sesión `cfg.cookie`).
 *
 * - El token vence exactamente a las 48 h de emitido: antes sirve, después es 401 (sin volver a pedir login antes).
 * - `POST usuario/renovar` con un token vigente da otro de la MISMA sesión con la vigencia completa; vencido no renueva.
 * - Firma alterada → 401. `renovable: false` → 403.
 * - Con `cfg.cookie`, el login deja la cookie HttpOnly y una vista protegida la acepta; el logout la borra.
 */
import { assert, assertEquals, assertStringIncludes } from "@std/assert";
import { security } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer, ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import type { LoginResult } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-identity/index.ts";
import { identityServer, VIGENCIA_JWT_DEFAULT } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-identity/index.ts";
import { cleanCacheTemplates, viewsServer } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-views/index.ts";
import { CategoryEntity, ProductoEntity } from "@Jeff-Aporta/DER/labs/examples/domain.ts";
import { ADMIN, call, identityCfg } from "@Jeff-Aporta/DER/tests/_util.ts";
import type { IdentityConfig } from "@Jeff-Aporta/DER/src/03-plugins/02-identity/id-identity/index.ts";

const HOUR = 3_600_000;

/** API con identidad, una entidad protegida y una vista protegida. */
async function mount(extra: Partial<IdentityConfig> = {}) {
  cleanCacheTemplates();
  registry.secure(null);
  const db = sqliteDatabase();
  const ctrls = [new ServerController(CategoryEntity, { db, table: "categorias" }), new ServerController(ProductoEntity, { db, table: "productos", security })];
  const auth = createServer(identityServer, { db, cfg: identityCfg(extra) });
  const traer = (): Promise<Response> => Promise.resolve(new Response("<p>{{quien}}</p>"));
  const views = createServer(viewsServer, { db, cfg: {}, services: { fetch: traer, vistas: [{ nombre: "panel", template: { url: "https://x.test/p.html" }, acceso: "protegido", vars: ({ sesion: session }: { sesion: { id: string } | null }) => ({ quien: session?.id ?? "" }) }] } });
  const router = createRouter(ctrls, { basePath: "/api", plugins: [auth, views] });
  await router.seed();
  const close = async (): Promise<void> => {
    registry.secure(null);
    await db.destroy();
  };
  return { router, cerrar: close };
}

/** Corre `fn` con el reloj adelantado `ms` (Date.now falso) y lo restaura. */
async function conClock<T>(ms: number, fn: () => Promise<T>): Promise<T> {
  const real = Date.now;
  Date.now = (): number => real() + ms;
  try {
    return await fn();
  } finally {
    Date.now = real;
  }
}

/** Login del admin de pruebas. */
async function loginAdmin(router: Awaited<ReturnType<typeof mount>>["router"]): Promise<LoginResult> {
  const r = await call(router, "POST", "usuarios/login", { body: ADMIN });
  assertEquals(r.status, 200, JSON.stringify(r.data));
  return r.data as LoginResult;
}

Deno.test("jwt sesión: por defecto vence a las 48 h (antes sirve, después 401)", async () => {
  const { router, cerrar: close } = await mount();
  try {
    assertEquals(VIGENCIA_JWT_DEFAULT, 48 * 3600);
    const antes = Date.now();
    const r = await loginAdmin(router);
    const vigencia = new Date(r.expira).getTime() - antes;
    assert(Math.abs(vigencia - 48 * HOUR) < 5000, `vigencia de 48 h (fue ${vigencia} ms)`);
    const casi = await conClock(47 * HOUR, () => call(router, "GET", "productos", { token: r.token }));
    assertEquals(casi.status, 200, "a las 47 h no se pide login");
    const expired = await conClock(48 * HOUR + 5000, () => call(router, "GET", "productos", { token: r.token }));
    assertEquals(expired.status, 401, "a las 48 h vence");
  } finally {
    await close();
  }
});

Deno.test("jwt sesión: la vigencia es configurable (expiresIn)", async () => {
  const { router, cerrar: close } = await mount({ expiresIn: 3600 });
  try {
    const r = await loginAdmin(router);
    const expired = await conClock(HOUR + 5000, () => call(router, "GET", "productos", { token: r.token }));
    assertEquals(expired.status, 401);
  } finally {
    await close();
  }
});

Deno.test("jwt sesión: renovar da otro token de la misma sesión con 48 h completas; vencido no renueva", async () => {
  const { router, cerrar: close } = await mount();
  try {
    const r = await loginAdmin(router);
    const renovado = await conClock(40 * HOUR, () => call(router, "POST", "usuario/renovar", { token: r.token }));
    assertEquals(renovado.status, 200, JSON.stringify(renovado.data));
    const nuevo = renovado.data as LoginResult;
    assert(nuevo.token !== r.token, "token nuevo");
    assert(new Date(nuevo.expira).getTime() - new Date(r.expira).getTime() > 39 * HOUR, "la vigencia se extiende ~40 h");
    const tarde = await conClock(60 * HOUR, () => call(router, "GET", "productos", { token: nuevo.token }));
    assertEquals(tarde.status, 200, "el renovado sirve a las 60 h");
    const old = await conClock(60 * HOUR, () => call(router, "GET", "productos", { token: r.token }));
    assertEquals(old.status, 401, "el viejo venció a sus 48 h");
    const withoutRenovar = await conClock(60 * HOUR, () => call(router, "POST", "usuario/renovar", { token: r.token }));
    assertEquals(withoutRenovar.status, 401, "un token vencido no se renueva");
    const withoutToken = await call(router, "POST", "usuario/renovar");
    assertEquals(withoutToken.status, 401);
  } finally {
    await close();
  }
});

Deno.test("jwt sesión: firma alterada → 401 (rutas protegidas y /views); renovable:false → 403", async () => {
  const { router, cerrar: close } = await mount({ renovable: false });
  try {
    const r = await loginAdmin(router);
    const [h, p, s] = r.token.split(".");
    const other = `${h}.${p}.${(s ?? "").slice(0, -2)}${(s ?? "").endsWith("AA") ? "BB" : "AA"}`;
    const malo = await call(router, "GET", "productos", { token: other });
    assertEquals(malo.status, 401);
    const view = await router.fetch(new Request("http://t/views/panel", { headers: { authorization: `Bearer ${other}` } }));
    assertEquals(view.status, 401, "la vista protegida no acepta la firma alterada");
    await view.body?.cancel();
    const ok = await router.fetch(new Request("http://t/views/panel", { headers: { authorization: `Bearer ${r.token}` } }));
    assertEquals(ok.status, 200);
    assertEquals(await ok.text(), "<p>admin</p>");
    const renovar = await call(router, "POST", "usuario/renovar", { token: r.token });
    assertEquals(renovar.status, 403);
  } finally {
    await close();
  }
});

Deno.test("jwt sesión: con cfg.cookie el login deja la cookie HttpOnly, /views la acepta y el logout la borra", async () => {
  const { router, cerrar: close } = await mount({ cookie: "der_sesion" });
  try {
    const res = await router.fetch(new Request("http://t/api/usuarios/login", { method: "POST", body: JSON.stringify(ADMIN), headers: { "content-type": "application/json" } }));
    assertEquals(res.status, 200);
    const cookie = res.headers.get("set-cookie") ?? "";
    assertStringIncludes(cookie, "der_sesion=");
    assertStringIncludes(cookie, "HttpOnly");
    assertStringIncludes(cookie, `Max-Age=${48 * 3600}`);
    const data = (await res.json()) as LoginResult;
    const pair = cookie.split(";")[0] ?? "";
    const view = await router.fetch(new Request("http://t/views/panel", { headers: { cookie: `otra=1; ${pair}` } }));
    assertEquals(view.status, 200);
    assertEquals(await view.text(), "<p>admin</p>");
    const fuera = await router.fetch(new Request("http://t/api/usuario/logout", { method: "DELETE", headers: { authorization: `Bearer ${data.token}` } }));
    assertEquals(fuera.status, 204);
    assertStringIncludes(fuera.headers.get("set-cookie") ?? "", "Max-Age=0");
    const despues = await router.fetch(new Request("http://t/views/panel", { headers: { cookie: pair } }));
    assertEquals(despues.status, 401, "sesión revocada");
    await despues.body?.cancel();
  } finally {
    await close();
  }
});
