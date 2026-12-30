/**
 * El canal en vivo (protocolo v2): `pedir` entra al MISMO Router que HTTP, las salas exigen permiso al entrar y al
 * enviar, la presencia se cuenta por persona y la revision en vivo respeta el cambio de permisos y el cierre de sesion.
 *
 * Lo que se comprueba (el QUÉ, no el CÓMO):
 *
 *   C-CANAL-01 (a) HTTP y socket contestan lo mismo, con cada rol, en cada entidad de ejemplo
 *   C-CANAL-02 (b) por el socket solo se lee lo que la entidad declara en `vivo.lee` (lo demas, 405)
 *   C-CANAL-03 (c) a la sala solo entra quien puede mirar lo que la sala mira (403, sin decir si existe)
 *   C-CANAL-04 (d) la presencia se cuenta por persona, no por pestana
 *   C-CANAL-05 (e) quitar el rol: deja de recibir, y se le avisa (sin sondeos)
 *   C-CANAL-06 (f) la sesion cerrada: el socket se cierra
 *   C-CANAL-07 (g) el bus: la interfaz y la implementacion en memoria
 *   C-CANAL-08 (h) la version 1 del contrato sigue entrando
 */
import { assert, assertEquals } from "@std/assert";
import { b36, defineEntity, defineSchema, listar, pk, pojoOf } from "@Jeff-Aporta/DER/index.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer, ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { identityServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/index.ts";
import { permisosServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/index.ts";
import { AlmacenPases, crearBusEnMemoria, crearSalaWebSocket } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/index.ts";
import type { SalaWebSocket, Socket } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/index.ts";
import { ACCIONES_SEMILLA, ROLES_SEMILLA } from "@Jeff-Aporta/DER/tests/_semilla.ts";
import { call, identityCfg, login, SECRET } from "@Jeff-Aporta/DER/tests/_util.ts";

// ------------------------------------------------------------------ las entidades de ejemplo

const CasoSchema = defineSchema({
  columns: {
    icaso: { type: "string", pk, b36, length: 40, listar },
    titulo: { type: "string", length: 100, nullable: false, listar },
    estado: { type: "string", length: 20, default: "abierto" },
  },
});

/** Un caso (la entidad que vive en el canal: declara `vivo.lee`). */
export class Caso extends pojoOf(CasoSchema) {}

/** El caso vive en el canal: se puede leer por el socket, con los mismos permisos que por HTTP. */
export const CasoEntity = defineEntity({
  pojo: Caso,
  singular: "caso",
  plural: "casos",
  vivo: { lee: ["get", "list", "query"] },
});

const SecretoSchema = defineSchema({
  columns: {
    isecreto: { type: "string", pk, b36, length: 40, listar },
    texto: { type: "string", length: 100, nullable: false, listar },
  },
});

/** Un secreto (la entidad que NO vive en el canal: por defecto, no). */
export class Secreto extends pojoOf(SecretoSchema) {}

/** El secreto no declara `vivo`: por el socket no se lee (405), aunque por HTTP se lea. */
export const SecretoEntity = defineEntity({
  pojo: Secreto,
  singular: "secreto",
  plural: "secretos",
});

// ------------------------------------------------------------------ el utillaje

/** Un socket de mentira: guarda lo que se le envia. */
function socketFalso() {
  const enviados: string[] = [];
  const cierres: { codigo?: number; motivo?: string }[] = [];
  const s: Socket = {
    enviar: (t) => enviados.push(t),
    cerrar: (codigo, motivo) => cierres.push({ ...(codigo === undefined ? {} : { codigo }), ...(motivo === undefined ? {} : { motivo }) }),
  };
  return { s, enviados, cierres };
}

/** Los mensajes de un tipo que ha recibido el socket. */
function deTipo(enviados: string[], tipo: string): Record<string, unknown>[] {
  return enviados.map((t) => JSON.parse(t) as Record<string, unknown>).filter((m) => m["tipo"] === tipo);
}

/** El ultimo mensaje de un tipo (el que responde a la ultima peticion). */
function ultimoDeTipo(enviados: string[], tipo: string): Record<string, unknown> | undefined {
  return deTipo(enviados, tipo).at(-1);
}

/** El API de prueba: identidad, permisos y las entidades de ejemplo (una en el canal y otra no). */
async function setup() {
  registry.secure(null);
  const db = sqliteDatabase();
  const casos = new ServerController(CasoEntity, { db, table: "casos", security: { actions: { list: "tiquetes.ver", get: "tiquetes.ver", post: "tiquetes.crear" } } });
  const secretos = new ServerController(SecretoEntity, { db, table: "secretos", security: { actions: { list: "chat.ver", get: "chat.ver" } } });
  const auth = createServer(identityServer, { db, cfg: identityCfg() });
  const permisos = createServer(permisosServer, { db, cfg: { acciones: ACCIONES_SEMILLA, roles: ROLES_SEMILLA, admins: ["jefa"], rolAdmin: "root" } });
  const router = createRouter([casos, secretos], { basePath: "/api", plugins: [auth, permisos] });
  await router.seed();
  const usuarios = auth.controllers["usuarios"]!;
  await usuarios.post({ iusuario: "jefa", nombre: "Jefa", password: "jefa-12345" });
  await usuarios.post({ iusuario: "ana", nombre: "Ana", password: "ana-12345" });
  await usuarios.post({ iusuario: "beto", nombre: "Beto", password: "beto-12345" });
  await permisos["ponerRoles"]("jefa", "*", ["root"]);
  await permisos["ponerRoles"]("ana", "*", ["lector"]);
  await permisos["ponerRoles"]("beto", "*", ["cliente"]);
  const caso = await casos.post(casos.pojo({ titulo: "El primero" }));
  const secreto = await secretos.post(secretos.pojo({ texto: "no se lee por el canal" }));
  const tokens = {
    jefa: await login(router, "jefa", "jefa-12345"),
    ana: await login(router, "ana", "ana-12345"),
    beto: await login(router, "beto", "beto-12345"),
  };
  const pases = new AlmacenPases();
  const sala = crearSalaWebSocket({ secreto: SECRET, enrutador: router, revisionMs: 0, pases, soloPase: true, consultar: (p) => Promise.resolve({ ref: p.ref ?? null }) });
  const cerrar = async () => {
    sala.cerrar();
    registry.secure(null);
    await db.destroy();
  };
  return { db, router, sala, pases, auth, permisos: permisos as ServerPlugin, caso, secreto, tokens, cerrar };
}

/** El pase con el que se abre el canal (el servidor verifica la sesion y lo entrega: el token no viaja). */
async function pidePase(pases: AlmacenPases, auth: ServerPlugin, token: string): Promise<string> {
  const sesion = await auth["verify"](token);
  const pase = pases.crear(sesion.claims ?? {}, { authorization: `Bearer ${token}` });
  assert(pase, "el pase se crea");
  return pase.pase;
}

/** Abre un socket con el pase y pide una ruta por el canal: contesta lo mismo que por HTTP. */
async function pedir(sala: SalaWebSocket, socket: { s: Socket; enviados: string[] }, pase: string, ruta: string): Promise<{ estado: number; datos: unknown }> {
  const adjunto = await sala.entrar(socket.s, pase);
  assert(adjunto, "el socket entra");
  await sala.mensaje(adjunto.id, JSON.stringify({ tipo: "pedir", id: "p1", ts: "2026-12-28T00:00:00.000Z", accion: "GET", ruta }));
  const respuesta = ultimoDeTipo(socket.enviados, "respuesta");
  assert(respuesta, "el canal contesta");
  const contenido = respuesta["datos"] as { estado: number; datos: unknown };
  return { estado: contenido.estado, datos: contenido.datos };
}

// ------------------------------------------------------------------ las pruebas

Deno.test("C-CANAL-01 (a) HTTP y socket contestan lo mismo, con cada rol, en cada entidad de ejemplo", async () => {
  const { router, sala, pases, auth, tokens, cerrar } = await setup();
  try {
    for (const [nombre, token] of Object.entries(tokens)) {
      const http = await call(router, "GET", "casos", { token });
      const socket = await pedir(sala, socketFalso(), await pidePase(pases, auth, token), "casos");
      assertEquals(socket.estado, http.status, `${nombre}: la lista por el socket y por HTTP`);
      const httpUno = await call(router, "GET", "casos?x=1", { token });
      const socketUno = await pedir(sala, socketFalso(), await pidePase(pases, auth, token), "casos?x=1");
      assertEquals(socketUno.estado, httpUno.status, `${nombre}: el detalle por el socket y por HTTP`);
    }
  } finally {
    await cerrar();
  }
});

Deno.test("C-CANAL-02 (b) por el socket solo se lee lo que la entidad declara en vivo.lee", async () => {
  const { router, sala, pases, auth, tokens, cerrar } = await setup();
  try {
    const ana = socketFalso();
    const declarado = await pedir(sala, ana, await pidePase(pases, auth, tokens.ana), "casos");
    assertEquals(declarado.estado, 200, "la entidad que declara `vivo.lee` se lee por el socket");
    const sinDeclarar = await pedir(sala, socketFalso(), await pidePase(pases, auth, tokens.ana), "secretos");
    assertEquals(sinDeclarar.estado, 405, "la entidad que no declara `vivo.lee` no se lee por el socket");
    const porHttp = await call(router, "GET", "secretos", { token: tokens.ana });
    assertEquals(porHttp.status, 200, "por HTTP si se lee (el canal es mas estricto, no mas laxo)");
    const adjunto = await sala.entrar(ana.s, await pidePase(pases, auth, tokens.ana));
    assert(adjunto);
    await sala.mensaje(adjunto.id, JSON.stringify({ tipo: "pedir", id: "p2", ts: "2026-12-28T00:00:00.000Z", accion: "POST", ruta: "casos" }));
    const escritura = ultimoDeTipo(ana.enviados, "respuesta");
    assert(escritura, "contesta");
    assertEquals((escritura["datos"] as { estado: number }).estado, 405, "escribir por el socket no se puede");
  } finally {
    await cerrar();
  }
});

Deno.test("C-CANAL-03 (c) a la sala solo entra quien puede mirar lo que la sala mira (403, sin decir si existe)", async () => {
  const { sala, pases, auth, caso, tokens, cerrar } = await setup();
  try {
    const ana = socketFalso();
    const anexo = await sala.entrar(ana.s, await pidePase(pases, auth, tokens.ana));
    assert(anexo);
    await sala.mensaje(anexo.id, JSON.stringify({ tipo: "entrar", id: "s1", ts: "2026-12-28T00:00:00.000Z", sala: `caso/${caso.icaso}` }));
    const dentro = ultimoDeTipo(ana.enviados, "respuesta");
    assert(dentro, "contesta");
    assertEquals((dentro["datos"] as { estado: number }).estado, 200, "quien puede mirar el caso entra");
    const beto = socketFalso();
    const ajeno = await sala.entrar(beto.s, await pidePase(pases, auth, tokens.beto));
    assert(ajeno);
    await sala.mensaje(ajeno.id, JSON.stringify({ tipo: "entrar", id: "s2", ts: "2026-12-28T00:00:00.000Z", sala: `caso/${caso.icaso}` }));
    const fuera = ultimoDeTipo(beto.enviados, "respuesta");
    assert(fuera, "contesta");
    assertEquals((fuera["datos"] as { estado: number }).estado, 403, "quien no puede, no entra");
    const inexistente = socketFalso();
    const otro = await sala.entrar(inexistente.s, await pidePase(pases, auth, tokens.ana));
    assert(otro);
    await sala.mensaje(otro.id, JSON.stringify({ tipo: "entrar", id: "s3", ts: "2026-12-28T00:00:00.000Z", sala: "casos/no-existe" }));
    const fantasma = ultimoDeTipo(inexistente.enviados, "respuesta");
    assert(fantasma, "contesta");
    assertEquals((fantasma["datos"] as { estado: number }).estado, 403, "no dice si el registro existe");
  } finally {
    await cerrar();
  }
});

Deno.test("C-CANAL-04 (d) la presencia se cuenta por persona, no por pestana", async () => {
  const { sala, pases, auth, caso, tokens, cerrar } = await setup();
  try {
    const primera = socketFalso();
    const segunda = socketFalso();
    for (const socket of [primera, segunda]) {
      const adjunto = await sala.entrar(socket.s, await pidePase(pases, auth, tokens.ana));
      assert(adjunto);
      await sala.mensaje(adjunto.id, JSON.stringify({ tipo: "entrar", id: "s1", ts: "2026-12-28T00:00:00.000Z", sala: `caso/${caso.icaso}` }));
    }
    const presencia = ultimoDeTipo(primera.enviados, "presencia");
    assert(presencia, "llega la presencia");
    const contenido = presencia["datos"] as { sala: string; total: number; personas: string[] };
    assertEquals(contenido.total, 1, "dos pestanas de la misma persona son una persona");
    assertEquals(contenido.personas, ["ana"]);
    assertEquals(sala.presencia(`caso/${caso.icaso}`).total, 1);
  } finally {
    await cerrar();
  }
});

Deno.test("C-CANAL-05 (e) quitar el rol: deja de recibir, y se le avisa (sin sondeos)", async () => {
  const { sala, pases, permisos, auth, caso, tokens, cerrar } = await setup();
  try {
    const ana = socketFalso();
    const adjunto = await sala.entrar(ana.s, await pidePase(pases, auth, tokens.ana));
    assert(adjunto);
    await sala.mensaje(adjunto.id, JSON.stringify({ tipo: "entrar", id: "s1", ts: "2026-12-28T00:00:00.000Z", sala: `caso/${caso.icaso}` }));
    assertEquals(sala.presencia(`caso/${caso.icaso}`).total, 1, "ana esta en la sala");
    await permisos["quitarRol"]("jefa", "*", "ana", "lector");
    await new Promise((r) => setTimeout(r, 50));
    assertEquals(sala.presencia(`caso/${caso.icaso}`).total, 0, "sin el rol, se sale de la sala");
    assert(deTipo(ana.enviados, "permisos").length >= 1, "se le avisa de que cambio lo que puede hacer");
    sala.publicarEnSala(`caso/${caso.icaso}`, { tipo: "cambio", datos: { id: caso.icaso } });
    assertEquals(deTipo(ana.enviados, "cambio").length, 0, "y ya no le llega lo de la sala");
  } finally {
    await cerrar();
  }
});

Deno.test("C-CANAL-06 (f) la sesion cerrada: el socket se cierra", async () => {
  const { router, pases, auth, tokens, cerrar } = await setup();
  let viva = true;
  const sala = crearSalaWebSocket({ secreto: SECRET, enrutador: router, revisionMs: 20, sesionValida: () => viva, pases, soloPase: true });
  const socket = socketFalso();
  try {
    const adjunto = await sala.entrar(socket.s, await pidePase(pases, auth, tokens.ana));
    assert(adjunto, "entra con la sesion viva");
    viva = false;
    await new Promise((r) => setTimeout(r, 80));
    assertEquals(socket.cierres[0]?.codigo, 4403, "la sesion cerrada cierra el socket");
    assertEquals(sala.cantidad, 0);
  } finally {
    sala.cerrar();
    await cerrar();
  }
});

Deno.test("C-CANAL-07 (g) el bus: la interfaz y la implementacion en memoria", async () => {
  const { sala, pases, auth, caso, tokens, cerrar } = await setup();
  try {
    const recibidos: string[] = [];
    const bus = crearBusEnMemoria();
    const soltar = bus.suscribir((evento) => recibidos.push(evento.mensaje.tipo));
    bus.publicar({ destino: "todos", mensaje: { tipo: "cambio", ts: "2026-12-28T00:00:00.000Z", version: "2.0.0", para: [], datos: {} } });
    assertEquals(recibidos, ["cambio"], "el bus entrega lo que se publica");
    soltar();
    bus.publicar({ destino: "todos", mensaje: { tipo: "cambio", ts: "2026-12-28T00:00:00.000Z", version: "2.0.0", para: [], datos: {} } });
    assertEquals(recibidos.length, 1, "soltarse deja de recibir");
    const ana = socketFalso();
    const adjunto = await sala.entrar(ana.s, await pidePase(pases, auth, tokens.ana));
    assert(adjunto);
    await sala.mensaje(adjunto.id, JSON.stringify({ tipo: "entrar", id: "s1", ts: "2026-12-28T00:00:00.000Z", sala: `caso/${caso.icaso}` }));
    sala.publicarEnSala(`caso/${caso.icaso}`, { tipo: "cambio", datos: { id: caso.icaso } });
    assertEquals(deTipo(ana.enviados, "cambio").length, 1, "lo publicado en la sala llega a quien esta dentro");
  } finally {
    await cerrar();
  }
});

Deno.test("C-CANAL-08 (h) la version 1 del contrato sigue entrando", async () => {
  const { sala, pases, auth, tokens, cerrar } = await setup();
  try {
    const ana = socketFalso();
    const adjunto = await sala.entrar(ana.s, await pidePase(pases, auth, tokens.ana));
    assert(adjunto);
    await sala.mensaje(adjunto.id, JSON.stringify({ tipo: "consultar", id: "q1", ts: "2026-12-28T00:00:00.000Z", ref: "nix123" }));
    await sala.mensaje(adjunto.id, JSON.stringify({ tipo: "suscribir", id: "q2", ts: "2026-12-28T00:00:00.000Z", filtro: "para" }));
    const hola = deTipo(ana.enviados, "hola");
    assertEquals(hola.length, 2, "la version 1 sigue entrando");
    assertEquals((hola[1]!["datos"] as { filtro: string }).filtro, "para");
  } finally {
    await cerrar();
  }
});
