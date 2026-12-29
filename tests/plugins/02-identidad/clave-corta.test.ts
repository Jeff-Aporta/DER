/**
 * La CLAVE CORTA del plugin de identidad, con el reloj simulado y sobre una API que no es el CRM (un catálogo de productos):
 *
 *   CLA-01 qué claves se aceptan
 *   CLA-02 la tabla de esperas exacta: 1.º y 2.º sin espera, 3.º 30 s, 4.º 2 min, 5.º cerrada y WhatsApp la reabre
 *   CLA-03 diez intentos a la vez cuentan diez
 *   CLA-04 la respuesta es la misma exista o no la cuenta
 *   CLA-05 un equipo desconocido no entra solo con la clave
 *   CLA-06 topes por dirección de red y por app; el de la app avisa una vez
 *   CLA-07 entrar por código de WhatsApp reabre la clave y recuerda el equipo
 *   CLA-08 cambiar la clave exige la actual, y sus fallos cuentan
 */
import { assert, assertEquals, assertRejects } from "@std/assert";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer, ServerController, sql } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { identityServer, reparoDeClave } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/index.ts";
import type { AvisoIdentidad, IdentityConfig } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/index.ts";
import { CategoriaEntity, ProductoEntity } from "@Jeff-Aporta/DER/agents/labs/examples/domain.ts";
import { ADMIN, call, identityCfg, serviceOtp } from "@Jeff-Aporta/DER/tests/_util.ts";

const TELEFONO = "573000000123";
const CLAVE = "K7M2";

/** Un catálogo de productos con clave corta, una persona («ana») con clave y un equipo que ya entró. */
async function monta(clave: IdentityConfig["clave"] = {}, extra: Partial<IdentityConfig> = {}) {
  registry.secure(null);
  const db = sqliteDatabase();
  const avisos: AvisoIdentidad[] = [];
  const auth = createServer(identityServer, { db, cfg: identityCfg({ clave, ...extra }), services: { appDe: () => "catalogo", avisar: (a: AvisoIdentidad) => { avisos.push(a); } } });
  const productos = new ServerController(ProductoEntity, { db, table: "productos", security: { public: ["list"] } });
  const router = createRouter([new ServerController(CategoriaEntity, { db, table: "categorias" }), productos], { basePath: "/api", plugins: [auth] });
  await router.seed();
  await auth.controllers["usuarios"]!.post({ iusuario: "ana", nombre: "Ana", password: "ana-secreta-1" });
  await auth["enlazarIdentidad"]({ iusuario: "ana", canal: "whatsapp", valor: TELEFONO, verificada: true });
  await auth["ponerClave"]("ana", CLAVE);
  const equipo: string = await auth["recordarEquipo"]("ana");
  const real = Date.now;
  let ahora = real();
  Date.now = () => ahora;
  const entra = (c: string, mas: Record<string, unknown> = {}) => call(router, "POST", "usuarios/login/clave", { body: { identificador: TELEFONO, clave: c, equipo, ...mas } });
  const cerrar = async (): Promise<void> => {
    Date.now = real;
    registry.secure(null);
    await db.destroy();
  };
  return { db, auth, router, avisos, equipo, entra, avanza: (s: number) => { ahora += s * 1000; }, cerrar };
}

Deno.test("CLA-01 qué claves se aceptan", () => {
  const reparo = (c: string) => reparoDeClave(c, [TELEFONO], ["GATO"]);
  for (const mala of ["AAAA", "1111", "1234", "4321", "abcd", "DCBA", "0123", "2580", "gato", "K7M", "K7M22", "K7-2", "Ñ7M2"]) assert(reparo(mala), `${mala} no debería valer`);
  for (const buena of [CLAVE, "k7m2", "9X4B", "1357"]) assertEquals(reparo(buena), null, buena);
});

Deno.test("CLA-02 la tabla de esperas exacta, y WhatsApp reabre la clave cerrada", async () => {
  const t = await monta();
  try {
    const mala = async () => {
      const r = await t.entra("ZZ99");
      return [r.status, r.data.motivo, r.data.espera ?? 0];
    };
    assertEquals(await mala(), [401, "clave", 0]);
    assertEquals(await mala(), [401, "clave", 0]);
    assertEquals(await mala(), [401, "clave", 30]);
    t.avanza(30);
    assertEquals(await mala(), [401, "clave", 120]);
    t.avanza(120);
    assertEquals(await mala(), [401, "cerrada", 0]);
    // cerrada: ni la clave buena ni el tiempo la abren
    t.avanza(30 * 24 * 3600);
    const cerrada = await t.entra(CLAVE);
    assertEquals([cerrada.status, cerrada.data.motivo], [429, "cerrada"]);
    await t.auth["reabrirClave"]("ana");
    assertEquals((await t.entra(CLAVE)).status, 200);
  } finally {
    await t.cerrar();
  }
});

Deno.test("CLA-02b durante la espera ni la clave buena entra; al cumplirse sí, y el contador vuelve a cero", async () => {
  const t = await monta();
  try {
    for (let i = 0; i < 3; i++) await t.entra("ZZ99");
    t.avanza(29);
    const pronto = await t.entra(CLAVE);
    assertEquals([pronto.status, pronto.data.motivo], [429, "espera"]);
    t.avanza(120);
    const r = await t.entra(CLAVE.toLowerCase());
    assertEquals(r.status, 200, JSON.stringify(r.data));
    assertEquals(await t.auth["estadoDeClave"]("ana"), { fallos: 0, cerrada: false, espera: 0 });
    // es una sesión como las demás: sirve en las rutas protegidas de la app
    assertEquals((await call(t.router, "POST", "producto", { token: r.data.token, body: { nombre: "Taza", precio: 9 } })).status, 201);
  } finally {
    await t.cerrar();
  }
});

Deno.test("CLA-03 diez intentos a la vez cuentan diez", async () => {
  const t = await monta();
  try {
    const r = await Promise.all(Array.from({ length: 10 }, () => t.entra("ZZ99")));
    assertEquals(r.filter((x) => x.status === 200).length, 0);
    assertEquals((await t.auth["estadoDeClave"]("ana")).fallos, 10);
    // solo los tres primeros llegaron a comparar la clave
    assertEquals(r.filter((x) => x.status === 401).length, 3);
  } finally {
    await t.cerrar();
  }
});

Deno.test("CLA-04 la respuesta es la misma exista o no la cuenta", async () => {
  const t = await monta();
  try {
    for (let i = 0; i < 7; i++) {
      const [de, nadie] = [await t.entra("ZZ99"), await t.entra("ZZ99", { identificador: "573000000999" })];
      assertEquals(nadie, de, `intento ${i + 1}`);
      t.avanza(i < 5 ? 120 : 1);
    }
  } finally {
    await t.cerrar();
  }
});

Deno.test("CLA-05 un equipo desconocido no entra solo con la clave, y no sirve para adivinarla sin límite", async () => {
  const t = await monta();
  try {
    for (const equipo of [undefined, "otro-equipo"]) {
      const r = await t.entra(CLAVE, { equipo });
      assertEquals([r.status, r.data.motivo], [403, "equipo_nuevo"]);
    }
    assertEquals((await t.auth["estadoDeClave"]("ana")).fallos, 2);
    assertEquals((await t.entra(CLAVE)).status, 200);
    // el secreto del equipo no queda en la base
    const { rows } = await sql<{ iequipo: string }>`select iequipo from id_equipos`.execute(t.db.kysely);
    assertEquals([rows.length, rows.some((f) => f.iequipo.includes(t.equipo))], [1, false]);
    assertEquals(await t.auth["olvidarEquipos"]("ana"), 1);
    assertEquals((await t.entra(CLAVE)).data.motivo, "equipo_nuevo");
  } finally {
    await t.cerrar();
  }
});

Deno.test("CLA-06 topes por dirección de red y por app; el de la app avisa una vez", async () => {
  const red = await monta({ topeRed: 3 });
  try {
    for (let i = 0; i < 3; i++) assertEquals((await red.entra("ZZ99", { identificador: `57300000090${i}` })).status, 401);
    assertEquals((await red.entra(CLAVE)).status, 429);
    red.avanza(901);
    // las entradas buenas no gastan el tope
    for (let i = 0; i < 5; i++) assertEquals((await red.entra(CLAVE)).status, 200, `entrada ${i + 1}`);
  } finally {
    await red.cerrar();
  }
  const app = await monta({ topeApp: 4 });
  try {
    for (let i = 0; i < 4; i++) assertEquals((await app.entra("ZZ99", { identificador: `57300000090${i}` })).status, 401);
    for (let i = 0; i < 3; i++) assertEquals((await app.entra(CLAVE)).status, 429);
    assertEquals(app.avisos, [{ tipo: "tope_app", app: "catalogo", fallos: 4 }]);
  } finally {
    await app.cerrar();
  }
});

Deno.test("CLA-07 entrar por código de WhatsApp reabre la clave y recuerda el equipo", async () => {
  const canal = await serviceOtp();
  const t = await monta({}, { otp: { canal: canal.url, adminToken: "secreto-del-canal", proposito: "catalogo" } });
  try {
    await t.auth.controllers["usuarios"]!.put({ iusuario: "ana", telefono: TELEFONO });
    for (let i = 0; i < 6; i++) await t.entra("ZZ99");
    assertEquals((await t.auth["estadoDeClave"]("ana")).cerrada, true);
    await call(t.router, "POST", "usuarios/otp", { body: { telefono: TELEFONO } });
    const r = await call(t.router, "POST", "usuarios/otp/verificar", { body: { telefono: TELEFONO, codigo: "123456" } });
    assertEquals([r.status, typeof r.data.equipo], [200, "string"], JSON.stringify(r.data));
    assertEquals((await t.entra(CLAVE, { equipo: r.data.equipo })).status, 200);
  } finally {
    await t.cerrar();
    await canal.apagar();
  }
});

Deno.test("CLA-08 cambiar la clave exige la actual, y sus fallos cuentan", async () => {
  const t = await monta();
  try {
    const token = (await t.entra(CLAVE)).data.token as string;
    const cambia = (body: Record<string, unknown>) => call(t.router, "PUT", "usuario/clave-corta", { token, body });
    assertEquals((await call(t.router, "PUT", "usuario/clave-corta", { body: { nueva: "9X4B" } })).status, 401);
    assertEquals((await cambia({ nueva: "9X4B" })).status, 400);
    assertEquals((await cambia({ nueva: "9X4B", actual: "ZZ99" })).status, 401);
    assertEquals((await t.auth["estadoDeClave"]("ana")).fallos, 1);
    assertEquals((await cambia({ nueva: "0123", actual: CLAVE })).status, 400);
    assertEquals((await cambia({ nueva: "9X4B", actual: CLAVE })).status, 200);
    assertEquals([(await t.entra(CLAVE)).status, (await t.entra("9x4b")).status], [401, 200]);
    // se guarda con hash, nunca la clave
    const { rows } = await sql<{ hash: string }>`select hash from id_claves`.execute(t.db.kysely);
    assert(rows[0]!.hash.startsWith("pbkdf2-sha256$"));
  } finally {
    await t.cerrar();
  }
});

Deno.test("CLA-09 sin configurarla, la puerta de la clave no existe y las de siempre siguen", async () => {
  registry.secure(null);
  const db = sqliteDatabase();
  const auth = createServer(identityServer, { db, cfg: identityCfg() });
  const router = createRouter([], { basePath: "/api", plugins: [auth] });
  try {
    await router.seed();
    assertEquals((await call(router, "POST", "usuarios/login/clave", { body: { identificador: TELEFONO, clave: CLAVE } })).status, 404);
    assertEquals((await call(router, "POST", "usuarios/login/local", { body: { apodo: "ana", password: "x" } })).status, 404);
    await assertRejects(() => auth["ponerClave"](ADMIN.usuario, CLAVE), Error, "no está configurado");
    assertEquals((await call(router, "POST", "usuarios/login", { body: { usuario: ADMIN.usuario, password: ADMIN.password } })).status, 200);
  } finally {
    registry.secure(null);
    await db.destroy();
  }
});
