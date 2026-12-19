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
import { security } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer, ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import type { LoginResult } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/index.ts";
import { identityServer, VIGENCIA_JWT_DEFECTO } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/index.ts";
import { limpiarCacheTemplates, vistasServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-vistas/index.ts";
import { CategoriaEntity, ProductoEntity } from "@Jeff-Aporta/DER/agents/labs/examples/domain.ts";
import { ADMIN, call, identityCfg } from "@Jeff-Aporta/DER/tests/_util.ts";
import type { IdentityConfig } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/index.ts";

const HORA = 3_600_000;

/** API con identidad, una entidad protegida y una vista protegida. */
async function montar(extra: Partial<IdentityConfig> = {}) {
  limpiarCacheTemplates();
  registry.secure(null);
  const db = sqliteDatabase();
  const ctrls = [new ServerController(CategoriaEntity, { db, table: "categorias" }), new ServerController(ProductoEntity, { db, table: "productos", security })];
  const auth = createServer(identityServer, { db, cfg: identityCfg(extra) });
  const traer = (): Promise<Response> => Promise.resolve(new Response("<p>{{quien}}</p>"));
  const vistas = createServer(vistasServer, { db, cfg: {}, services: { fetch: traer, vistas: [{ nombre: "panel", template: { url: "https://x.test/p.html" }, acceso: "protegido", vars: ({ sesion }: { sesion: { id: string } | null }) => ({ quien: sesion?.id ?? "" }) }] } });
  const router = createRouter(ctrls, { basePath: "/api", plugins: [auth, vistas] });
  await router.seed();
  const cerrar = async (): Promise<void> => {
    registry.secure(null);
    await db.destroy();
  };
  return { router, cerrar };
}

/** Corre `fn` con el reloj adelantado `ms` (Date.now falso) y lo restaura. */
async function conReloj<T>(ms: number, fn: () => Promise<T>): Promise<T> {
  const real = Date.now;
  Date.now = (): number => real() + ms;
  try {
    return await fn();
  } finally {
    Date.now = real;
  }
}

/** Login del admin de pruebas. */
async function loginAdmin(router: Awaited<ReturnType<typeof montar>>["router"]): Promise<LoginResult> {
  const r = await call(router, "POST", "usuarios/login", { body: ADMIN });
  assertEquals(r.status, 200, JSON.stringify(r.data));
  return r.data as LoginResult;
}

Deno.test("jwt sesión: por defecto vence a las 48 h (antes sirve, después 401)", async () => {
  const { router, cerrar } = await montar();
  try {
    assertEquals(VIGENCIA_JWT_DEFECTO, 48 * 3600);
    const antes = Date.now();
    const r = await loginAdmin(router);
    const vigencia = new Date(r.expira).getTime() - antes;
    assert(Math.abs(vigencia - 48 * HORA) < 5000, `vigencia de 48 h (fue ${vigencia} ms)`);
    const casi = await conReloj(47 * HORA, () => call(router, "GET", "productos", { token: r.token }));
    assertEquals(casi.status, 200, "a las 47 h no se pide login");
    const vencido = await conReloj(48 * HORA + 5000, () => call(router, "GET", "productos", { token: r.token }));
    assertEquals(vencido.status, 401, "a las 48 h vence");
  } finally {
    await cerrar();
  }
});

Deno.test("jwt sesión: la vigencia es configurable (expiresIn)", async () => {
  const { router, cerrar } = await montar({ expiresIn: 3600 });
  try {
    const r = await loginAdmin(router);
    const vencido = await conReloj(HORA + 5000, () => call(router, "GET", "productos", { token: r.token }));
    assertEquals(vencido.status, 401);
  } finally {
    await cerrar();
  }
});

Deno.test("jwt sesión: renovar da otro token de la misma sesión con 48 h completas; vencido no renueva", async () => {
  const { router, cerrar } = await montar();
  try {
    const r = await loginAdmin(router);
    const renovado = await conReloj(40 * HORA, () => call(router, "POST", "usuario/renovar", { token: r.token }));
    assertEquals(renovado.status, 200, JSON.stringify(renovado.data));
    const nuevo = renovado.data as LoginResult;
    assert(nuevo.token !== r.token, "token nuevo");
    assert(new Date(nuevo.expira).getTime() - new Date(r.expira).getTime() > 39 * HORA, "la vigencia se extiende ~40 h");
    const tarde = await conReloj(60 * HORA, () => call(router, "GET", "productos", { token: nuevo.token }));
    assertEquals(tarde.status, 200, "el renovado sirve a las 60 h");
    const viejo = await conReloj(60 * HORA, () => call(router, "GET", "productos", { token: r.token }));
    assertEquals(viejo.status, 401, "el viejo venció a sus 48 h");
    const sinRenovar = await conReloj(60 * HORA, () => call(router, "POST", "usuario/renovar", { token: r.token }));
    assertEquals(sinRenovar.status, 401, "un token vencido no se renueva");
    const sinToken = await call(router, "POST", "usuario/renovar");
    assertEquals(sinToken.status, 401);
  } finally {
    await cerrar();
  }
});

Deno.test("jwt sesión: firma alterada → 401 (rutas protegidas y /views); renovable:false → 403", async () => {
  const { router, cerrar } = await montar({ renovable: false });
  try {
    const r = await loginAdmin(router);
    const [h, p, s] = r.token.split(".");
    const otra = `${h}.${p}.${(s ?? "").slice(0, -2)}${(s ?? "").endsWith("AA") ? "BB" : "AA"}`;
    const malo = await call(router, "GET", "productos", { token: otra });
    assertEquals(malo.status, 401);
    const vista = await router.fetch(new Request("http://t/views/panel", { headers: { authorization: `Bearer ${otra}` } }));
    assertEquals(vista.status, 401, "la vista protegida no acepta la firma alterada");
    await vista.body?.cancel();
    const ok = await router.fetch(new Request("http://t/views/panel", { headers: { authorization: `Bearer ${r.token}` } }));
    assertEquals(ok.status, 200);
    assertEquals(await ok.text(), "<p>admin</p>");
    const renovar = await call(router, "POST", "usuario/renovar", { token: r.token });
    assertEquals(renovar.status, 403);
  } finally {
    await cerrar();
  }
});

Deno.test("jwt sesión: con cfg.cookie el login deja la cookie HttpOnly, /views la acepta y el logout la borra", async () => {
  const { router, cerrar } = await montar({ cookie: "der_sesion" });
  try {
    const res = await router.fetch(new Request("http://t/api/usuarios/login", { method: "POST", body: JSON.stringify(ADMIN), headers: { "content-type": "application/json" } }));
    assertEquals(res.status, 200);
    const cookie = res.headers.get("set-cookie") ?? "";
    assertStringIncludes(cookie, "der_sesion=");
    assertStringIncludes(cookie, "HttpOnly");
    assertStringIncludes(cookie, `Max-Age=${48 * 3600}`);
    const datos = (await res.json()) as LoginResult;
    const par = cookie.split(";")[0] ?? "";
    const vista = await router.fetch(new Request("http://t/views/panel", { headers: { cookie: `otra=1; ${par}` } }));
    assertEquals(vista.status, 200);
    assertEquals(await vista.text(), "<p>admin</p>");
    const fuera = await router.fetch(new Request("http://t/api/usuario/logout", { method: "DELETE", headers: { authorization: `Bearer ${datos.token}` } }));
    assertEquals(fuera.status, 204);
    assertStringIncludes(fuera.headers.get("set-cookie") ?? "", "Max-Age=0");
    const despues = await router.fetch(new Request("http://t/views/panel", { headers: { cookie: par } }));
    assertEquals(despues.status, 401, "sesión revocada");
    await despues.body?.cancel();
  } finally {
    await cerrar();
  }
});
