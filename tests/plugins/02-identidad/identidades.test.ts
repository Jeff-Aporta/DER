/**
 * Las IDENTIDADES por canal, las INVITACIONES y los USUARIOS LOCALES del plugin de identidad:
 *
 *   IDE-01 una identidad es de una sola persona; sin verificar cede ante quien la demuestre
 *   INV-01 una invitación sirve una vez y enlaza a quien la manda
 *   INV-02 vencida, anulada o de otro canal no sirve; un choque no la gasta
 *   LOC-01 el apodo es único por app: el mismo en dos apps son dos personas
 *   LOC-02 la contraseña inicial se cambia en la primera entrada
 *   LOC-03 desactivar corta la sesión en la petición siguiente
 *   LOC-04 la sesión de una app no sirve en otra, ni el apodo por la puerta general
 */
import { assert, assertEquals, assertNotEquals, assertRejects } from "@std/assert";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer, sql } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { identityServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/index.ts";
import type { InvitacionCreada, LocalCreado } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/index.ts";
import { call, identityCfg } from "@Jeff-Aporta/DER/tests/_util.ts";

/** Una API con usuarios locales donde la app sale de la cabecera `x-app`, y dos personas: «ana» y «beto». */
async function monta() {
  registry.secure(null);
  const db = sqliteDatabase();
  const auth = createServer(identityServer, { db, cfg: identityCfg({ locales: true }), services: { appDe: (r: Request) => r.headers.get("x-app") } });
  const router = createRouter([], { basePath: "/api", plugins: [auth] });
  await router.seed();
  for (const iusuario of ["ana", "beto"]) await auth.controllers["usuarios"]!.post({ iusuario, password: `${iusuario}-secreta-1` });
  const entra = (app: string, apodo: string, password: string, nueva?: string) => call(router, "POST", "usuarios/login/local", { body: { apodo, password, ...(nueva ? { nueva } : {}) }, headers: { "x-app": app } });
  const cerrar = async (): Promise<void> => {
    registry.secure(null);
    await db.destroy();
  };
  return { db, auth, router, entra, cerrar };
}

Deno.test("IDE-01 una identidad es de una sola persona; sin verificar cede ante quien la demuestre", async () => {
  const { auth, cerrar } = await monta();
  try {
    const de = (iusuario: string, verificada: boolean, valor = "CO.abc") => auth["enlazarIdentidad"]({ iusuario, canal: "whatsapp", valor, cuenta: "negocio-1", verificada });
    await de("ana", false);
    await assertRejects(() => de("beto", false), Error, "ya es de otra persona");
    assertEquals(await de("beto", true), { iusuario: "beto", canal: "whatsapp", valor: "CO.abc", cuenta: "negocio-1", verificada: true });
    await assertRejects(() => de("ana", true), Error, "ya es de otra persona");
    // repetir la propia no la desverifica
    assertEquals((await de("beto", false)).verificada, true);
    assertEquals((await auth["buscarIdentidad"]("whatsapp", "CO.abc")).iusuario, "beto");
    assertEquals([await auth["soltarIdentidad"]("ana", "whatsapp", "CO.abc"), await auth["soltarIdentidad"]("beto", "whatsapp", "CO.abc")], [false, true]);
    assertEquals(await auth["identidadesDe"]("beto"), []);
    // dos a la vez por la misma: gana una
    const r = await Promise.allSettled([de("ana", true, "CO.x"), de("beto", true, "CO.x")]);
    assertEquals(r.filter((x) => x.status === "fulfilled").length, 1);
  } finally {
    await cerrar();
  }
});

Deno.test("INV-01 una invitación sirve una vez y enlaza a quien la manda", async () => {
  const { auth, db, cerrar } = await monta();
  try {
    const inv: InvitacionCreada = await auth["crearInvitacion"]({ iusuario: "ana", canal: "whatsapp", creadaPor: "beto" });
    assertEquals(Math.round((new Date(inv.expira).getTime() - Date.now()) / 3_600_000), 48);
    const { rows } = await sql<Record<string, unknown>>`select * from id_invitaciones`.execute(db.kysely);
    assert(!JSON.stringify(rows).includes(inv.codigo), "el código no queda en la base");
    const manda = (valor: string) => auth["canjearInvitacion"]({ codigo: inv.codigo.toLowerCase(), canal: "whatsapp", valor, cuenta: "negocio-1" });
    const r = await Promise.all([manda("CO.1"), manda("CO.2"), manda("CO.3")]);
    assertEquals(r.filter((x) => x !== null).length, 1);
    assertEquals((await auth["identidadesDe"]("ana")).map((i: { verificada: boolean; cuenta: string }) => [i.verificada, i.cuenta]), [[true, "negocio-1"]]);
    assertEquals(await manda("CO.4"), null);
    await assertRejects(() => auth["crearInvitacion"]({ iusuario: "nadie", canal: "whatsapp", creadaPor: "beto" }), Error, "no existe");
  } finally {
    await cerrar();
  }
});

Deno.test("INV-02 vencida, anulada o de otro canal no sirve; un choque no la gasta", async () => {
  const { auth, cerrar } = await monta();
  const real = Date.now;
  try {
    const crea = (): Promise<InvitacionCreada> => auth["crearInvitacion"]({ iusuario: "ana", canal: "whatsapp", creadaPor: "beto" });
    const canjea = (codigo: string, valor: string, canal = "whatsapp") => auth["canjearInvitacion"]({ codigo, canal, valor });
    const anulada = await crea();
    assertEquals([await auth["anularInvitacion"](anulada.invitacion, "beto"), await auth["anularInvitacion"](anulada.invitacion, "beto")], [true, false]);
    assertEquals(await canjea(anulada.codigo, "CO.1"), null);
    const viva = await crea();
    assertEquals([await canjea(viva.codigo, "CO.1", "telegram"), await canjea("NOEXISTE22", "CO.1")], [null, null]);
    await auth["enlazarIdentidad"]({ iusuario: "beto", canal: "whatsapp", valor: "CO.beto", verificada: true });
    await assertRejects(() => canjea(viva.codigo, "CO.beto"), Error, "ya es de otra persona");
    assertEquals((await canjea(viva.codigo, "CO.ana"))?.iusuario, "ana");
    const vieja = await crea();
    Date.now = () => real() + 48 * 3_600_000;
    assertEquals(await canjea(vieja.codigo, "CO.2"), null);
  } finally {
    Date.now = real;
    await cerrar();
  }
});

Deno.test("LOC-01 el apodo es único por app: el mismo en dos apps son dos personas", async () => {
  const { auth, cerrar } = await monta();
  try {
    const crea = (app: string, apodo = "Caja.1"): Promise<LocalCreado> => auth["crearLocal"]({ app, apodo });
    const a = await crea("hotel");
    const b = await crea("tienda");
    assertEquals([a.apodo, b.apodo], ["caja.1", "caja.1"]);
    assertNotEquals(a.iusuario, b.iusuario);
    assert(a.password.length >= 8);
    await assertRejects(() => crea("hotel", "CAJA.1"), Error, "ya está en uso");
    await assertRejects(() => crea("hotel", "a b"), Error, "apodo");
    await assertRejects(() => auth["crearLocal"]({ app: "hotel", apodo: "caja2", password: "corta" }), Error, "8 caracteres");
    assertEquals((await auth["listarLocales"]("hotel")), [{ iusuario: a.iusuario, app: "hotel", apodo: "caja.1", debeCambiar: true }]);
    const r = await Promise.allSettled([crea("hotel", "nuevo"), crea("hotel", "nuevo")]);
    assertEquals(r.filter((x) => x.status === "fulfilled").length, 1);
  } finally {
    await cerrar();
  }
});

Deno.test("LOC-02 la contraseña inicial se cambia en la primera entrada, y se puede reponer", async () => {
  const { auth, router, entra, cerrar } = await monta();
  try {
    const { iusuario, password } = await auth["crearLocal"]({ app: "hotel", apodo: "caja", telefono: "573000000123" }) as LocalCreado;
    const primera = await entra("hotel", "caja", password);
    assertEquals([primera.status, primera.data.motivo], [403, "debe_cambiar"]);
    assertEquals([(await entra("hotel", "caja", password, password)).status, (await entra("hotel", "caja", "mala-del-todo", "nueva-clave-1")).status], [400, 401]);
    const r = await entra("hotel", "CAJA", password, "nueva-clave-1");
    assertEquals(r.status, 200, JSON.stringify(r.data));
    assertEquals([(await entra("hotel", "caja", password)).status, (await entra("hotel", "caja", "nueva-clave-1")).status], [401, 200]);
    // el teléfono es un dato: no quedó como forma de entrar
    assertEquals((await auth.controllers["usuarios"]!.get({ iusuario }))?.telefono ?? null, null);
    const otra: string = await auth["reponerLocal"](iusuario);
    assertEquals((await call(router, "GET", "usuario/sessions", { token: r.data.token, headers: { "x-app": "hotel" } })).status, 401);
    assertEquals((await entra("hotel", "caja", otra)).data.motivo, "debe_cambiar");
    await assertRejects(() => auth["reponerLocal"]("ana"), Error, "no es de una app");
  } finally {
    await cerrar();
  }
});

Deno.test("LOC-03 desactivar corta la sesión en la petición siguiente", async () => {
  const { auth, router, entra, cerrar } = await monta();
  try {
    const { iusuario, password } = await auth["crearLocal"]({ app: "hotel", apodo: "caja" }) as LocalCreado;
    const { token } = (await entra("hotel", "caja", password, "nueva-clave-1")).data;
    const mira = () => call(router, "GET", "usuario/sessions", { token, headers: { "x-app": "hotel" } });
    assertEquals((await mira()).status, 200);
    await auth.controllers["usuarios"]!.put({ iusuario, bactivo: false });
    assertEquals((await mira()).status, 401);
    const r = await entra("hotel", "caja", "nueva-clave-1");
    assertEquals([r.status, r.data.motivo], [403, "inactivo"]);
  } finally {
    await cerrar();
  }
});

Deno.test("LOC-04 la sesión de una app no sirve en otra, ni el apodo por la puerta general", async () => {
  const { auth, router, entra, cerrar } = await monta();
  try {
    const { iusuario, password } = await auth["crearLocal"]({ app: "hotel", apodo: "caja" }) as LocalCreado;
    const { token } = (await entra("hotel", "caja", password, "nueva-clave-1")).data;
    const en = (app: string, t: string) => call(router, "GET", "usuario/sessions", { token: t, headers: { "x-app": app } });
    assertEquals([(await en("hotel", token)).status, (await en("tienda", token)).status], [200, 401]);
    assertEquals((await entra("tienda", "caja", "nueva-clave-1")).status, 401);
    assertEquals((await call(router, "POST", "usuarios/login", { body: { usuario: iusuario, password: "nueva-clave-1" } })).status, 401);
    // quien entra por la puerta general no queda atado a una app
    const general = (await call(router, "POST", "usuarios/login", { body: { usuario: "ana", password: "ana-secreta-1" } })).data.token as string;
    assertEquals([(await en("hotel", general)).status, (await en("tienda", general)).status], [200, 200]);
  } finally {
    await cerrar();
  }
});
