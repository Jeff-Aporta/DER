/**
 * El acceso por CÓDIGO DE UN SOLO USO (OTP) del plugin de identidad y la sesión que abre:
 *
 *   OTP-01 el código lo manda el CANAL (WhatsApp) y el plugin guarda la copia (actor `sistema-otp`)
 *   OTP-02 el código correcto abre la MISMA sesión que el login con contraseña (mismo token, mismos permisos)
 *   OTP-03 el código incorrecto cuenta el intento; agotados los intentos, el código se anula (429)
 *   OTP-04 el código caducado no abre sesión (401) y el número sin usuario no recibe código (404)
 *   SES-01 el token revocado (logout) y el vencido no sirven (401)
 */
import { assertEquals } from "@std/assert";
import { sql } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import type { LoginResult } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/index.ts";
import { signJwt } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { ADMIN, apiConPlugins, call, identityCfg, login, serviceOtp } from "@Jeff-Aporta/DER/tests/_util.ts";

/** API de prueba con el plugin de identidad y el canal de OTP simulado. */
async function setup(maxIntentos?: number) {
  const canal = await serviceOtp();
  const db = sqliteDatabase();
  const api = await apiConPlugins(db, [], { identity: identityCfg({ otp: { canal: canal.url, adminToken: "secreto-del-canal", proposito: "crm", ...(maxIntentos === undefined ? {} : { maxIntentos }) } }) });
  return { ...api, canal };
}

/** El usuario de prueba con su número en E.164. */
async function usuarioConTelefono(router: Parameters<typeof call>[0], telefono = "573107257814"): Promise<void> {
  const admin = await login(router, ADMIN.usuario, ADMIN.password);
  const alta = await call(router, "POST", "usuario", { token: admin, body: { iusuario: "ana", nombre: "Ana", password: "ana-secreta-1", telefono } });
  assertEquals(alta.status, 201, JSON.stringify(alta.data));
}

Deno.test("OTP-01 el código lo manda el canal y el plugin guarda la copia con su actor", async () => {
  const { router, canal, db, cerrar } = await setup();
  try {
    await usuarioConTelefono(router);
    const pedir = await call(router, "POST", "usuarios/otp", { body: { telefono: "310 725 7814" } });
    assertEquals([pedir.status, pedir.data.enviado, pedir.data.telefono], [200, true, "573107257814"]);
    assertEquals(canal.peticiones[0]?.ruta, "/otp");
    assertEquals(canal.peticiones[0]?.cuerpo["para"], "573107257814");
    assertEquals(canal.peticiones[0]?.cuerpo["proposito"], "crm");
    const { rows } = await sql<{ estado: string; actor: string; telefono: string; intentos: number }>`select estado, actor, telefono, intentos from id_codigos`.execute(db.kysely);
    assertEquals(rows[0]?.estado, "pendiente");
    assertEquals(rows[0]?.actor, "sistema-otp");
    assertEquals(rows[0]?.telefono, "573107257814");
    assertEquals(rows[0]?.intentos, 0);
  } finally {
    await cerrar();
  }
});

Deno.test("OTP-02 el código correcto abre la misma sesión que el login con contraseña", async () => {
  const { router, db, cerrar } = await setup();
  try {
    await usuarioConTelefono(router);
    await call(router, "POST", "usuarios/otp", { body: { telefono: "573107257814" } });
    const verificar = await call(router, "POST", "usuarios/otp/verificar", { body: { telefono: "573107257814", codigo: "123456" } });
    assertEquals(verificar.status, 200, JSON.stringify(verificar.data));
    const sesion = verificar.data as LoginResult;
    assertEquals(sesion.tipo, "Bearer");
    assertEquals(sesion.usuario.iusuario, "ana");
    // el token sirve para lo protegido: es una sesión de verdad
    assertEquals((await call(router, "GET", "usuario/ana", { token: sesion.token })).status, 200);
    // el código queda usado y no sirve otra vez
    const { rows } = await sql<{ estado: string; intentos: number }>`select estado, intentos from id_codigos`.execute(db.kysely);
    assertEquals(rows[0]?.estado, "usado");
    assertEquals(rows[0]?.intentos, 1);
    assertEquals((await call(router, "POST", "usuarios/otp/verificar", { body: { telefono: "573107257814", codigo: "123456" } })).status, 401);
  } finally {
    await cerrar();
  }
});

Deno.test("OTP-03 el código incorrecto cuenta el intento y al agotarlo se anula (429)", async () => {
  const { router, db, cerrar } = await setup(2);
  try {
    await usuarioConTelefono(router);
    await call(router, "POST", "usuarios/otp", { body: { telefono: "573107257814" } });
    const primero = await call(router, "POST", "usuarios/otp/verificar", { body: { telefono: "573107257814", codigo: "000000" } });
    assertEquals(primero.status, 401);
    const segundo = await call(router, "POST", "usuarios/otp/verificar", { body: { telefono: "573107257814", codigo: "000000" } });
    assertEquals(segundo.status, 429);
    assertEquals(segundo.data.error, "Se agotaron los intentos de este código.");
    const { rows } = await sql<{ estado: string; intentos: number }>`select estado, intentos from id_codigos`.execute(db.kysely);
    assertEquals(rows[0]?.estado, "agotado");
    assertEquals(rows[0]?.intentos, 2);
    assertEquals((await call(router, "POST", "usuarios/otp/verificar", { body: { telefono: "573107257814", codigo: "123456" } })).status, 429);
  } finally {
    await cerrar();
  }
});

Deno.test("OTP-04 el código caducado no abre sesión y un número sin usuario no recibe código", async () => {
  const { router, canal, cerrar } = await setup();
  try {
    await usuarioConTelefono(router);
    await call(router, "POST", "usuarios/otp", { body: { telefono: "573107257814" } });
    canal.expirar("573107257814");
    const caducado = await call(router, "POST", "usuarios/otp/verificar", { body: { telefono: "573107257814", codigo: "123456" } });
    assertEquals(caducado.status, 401);
    assertEquals(caducado.data.error, "el codigo expiro");
    const sinUsuario = await call(router, "POST", "usuarios/otp", { body: { telefono: "573109999999" } });
    assertEquals([sinUsuario.status, sinUsuario.data.error], [404, "No hay ningún usuario con ese número."]);
    const invalido = await call(router, "POST", "usuarios/otp", { body: { telefono: "12" } });
    assertEquals(invalido.status, 400);
    const sinCodigo = await call(router, "POST", "usuarios/otp/verificar", { body: { telefono: "573107257814" } });
    assertEquals(sinCodigo.status, 400);
  } finally {
    await cerrar();
  }
});

Deno.test("SES-01 el token revocado y el vencido no sirven (401)", async () => {
  const { router, cerrar } = await setup();
  try {
    await usuarioConTelefono(router);
    const token = await login(router, "ana", "ana-secreta-1");
    assertEquals((await call(router, "GET", "usuario/ana", { token })).status, 200);
    assertEquals((await call(router, "DELETE", "usuario/logout", { token })).status, 204);
    assertEquals((await call(router, "GET", "usuario/ana", { token })).status, 401);
    const ahora = Math.floor(Date.now() / 1000);
    const vencido = await signJwt({ sub: "ana", jti: "inventado", iat: ahora - 600, exp: ahora - 10 }, "una-secret-key-de-pruebas-con-mas-de-32-caracteres");
    assertEquals((await call(router, "GET", "usuario/ana", { token: vencido })).status, 401);
  } finally {
    await cerrar();
  }
});
