/**
 * El canal en vivo contra HTTP: el socket es otro transporte, no otra API. La petición lleva las credenciales del
 * pase y la empresa del mensaje como cabeceras, y el Router decide igual que por la red.
 *
 *   C-CANAL-09 (a) con cada rol, mismo estado y mismo cuerpo por HTTP y por el socket
 *   C-CANAL-10 (b) la empresa del mensaje la valida el `contexto` del Router, como la cabecera en HTTP
 *   C-CANAL-11 (c) la sesión cerrada deja de leer en el acto, sin que el consumidor escriba nada más
 *   C-CANAL-12 (d) las salas son de su empresa: un aviso de una no llega a otra
 *   C-CANAL-13 (e) una pestaña que sale de la sala no deja sin avisos a la otra de la misma persona
 *   C-CANAL-14 (f) un flujo (SSE) no se lee por el canal
 */
import { assert, assertEquals } from "@std/assert";
import { b36, defineEntity, defineSchema, listar, pk, pojoOf } from "@Jeff-Aporta/DER/index.ts";
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer, ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { identityServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/index.ts";
import { permisosServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-permisos/index.ts";
import { AlmacenPases, crearSalaWebSocket } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/index.ts";
import type { SalaWebSocket, Socket } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/index.ts";
import { ACCIONES_SEMILLA, ROLES_SEMILLA } from "@Jeff-Aporta/DER/tests/_semilla.ts";
import { call, identityCfg, login, SECRET } from "@Jeff-Aporta/DER/tests/_util.ts";

const NotaSchema = defineSchema({
  columns: {
    inota: { type: "string", pk, b36, length: 40, listar },
    titulo: { type: "string", length: 100, nullable: false, listar },
  },
});

/** Una nota (la entidad de ejemplo de estas pruebas). */
export class Nota extends pojoOf(NotaSchema) {}

/** La nota vive en el canal. */
export const NotaEntity = defineEntity({ pojo: Nota, singular: "nota", plural: "notas", vivo: { lee: ["get", "list", "query"] } });

/** De qué empresas es cada quien (lo que valida el `contexto` del consumidor). */
const MIEMBROS: Record<string, string[]> = { jefa: ["e1", "e2"], ana: ["e1"], beto: ["e2"] };

type Falso = { s: Socket; enviados: string[]; cierres: number[] };

/** Un socket de mentira. */
function socketFalso(): Falso {
  const enviados: string[] = [];
  const cierres: number[] = [];
  return { s: { enviar: (t) => enviados.push(t), cerrar: (codigo) => cierres.push(codigo ?? 1000) }, enviados, cierres };
}

/** Los datos de los mensajes de un tipo. */
function datosDe(f: Falso, tipo: string): Record<string, unknown>[] {
  return f.enviados.map((t) => JSON.parse(t) as { tipo: string; datos: Record<string, unknown> }).filter((m) => m.tipo === tipo).map((m) => m.datos);
}

async function setup() {
  registry.secure(null);
  const db = sqliteDatabase();
  const notas = new ServerController(NotaEntity, { db, table: "notas", sse: { list: async function* () { yield "una"; } }, security: { actions: { list: "tiquetes.ver", get: "tiquetes.ver", query: "tiquetes.ver" } } });
  const auth = createServer(identityServer, { db, cfg: identityCfg() });
  const permisos = createServer(permisosServer, { db, cfg: { acciones: ACCIONES_SEMILLA, roles: ROLES_SEMILLA, admins: ["jefa"], rolAdmin: "root" } });
  const router = createRouter([notas], {
    basePath: "/api",
    plugins: [auth, permisos],
    capacidades: {
      contexto: {
        ambito({ request, sesion }) {
          const pedida = request.headers.get("x-empresa");
          const propias = MIEMBROS[sesion?.id ?? ""] ?? [];
          if (pedida && !propias.includes(pedida)) throw new HttpError(403, "No eres de esa empresa");
          return { app: null, empresa: pedida ?? propias[0] ?? null };
        },
      },
    },
  });
  await router.seed();
  const usuarios = auth.controllers["usuarios"]!;
  for (const u of ["jefa", "ana", "beto"]) await usuarios.post({ iusuario: u, nombre: u, password: `${u}-12345` });
  await permisos["ponerRoles"]("jefa", "*", ["root"]);
  await permisos["ponerRoles"]("ana", "*", ["lector"]);
  await permisos["ponerRoles"]("beto", "*", ["cliente"]);
  const nota = await notas.post(notas.pojo({ titulo: "La primera" }));
  const tokens: Record<string, string> = {};
  for (const u of ["jefa", "ana", "beto"]) tokens[u] = await login(router, u, `${u}-12345`);
  const pases = new AlmacenPases();
  const sala = crearSalaWebSocket({ secreto: SECRET, enrutador: router, revisionMs: 0, pases, soloPase: true });
  /** Abre un canal como lo haría la app: el pase guarda las cabeceras de la petición HTTP que lo pidió. */
  const abrir = async (quien: string) => {
    const token = tokens[quien]!;
    const sesion = await auth["verify"](token);
    const pase = pases.crear(sesion.claims ?? {}, { authorization: `Bearer ${token}` });
    assert(pase);
    const f = socketFalso();
    const adjunto = await sala.entrar(f.s, pase.pase);
    assert(adjunto);
    return { ...f, id: adjunto.id };
  };
  const cerrar = async () => {
    sala.cerrar();
    registry.secure(null);
    await db.destroy();
  };
  return { router, sala, auth, nota, tokens, abrir, cerrar };
}

let serie = 0;

/** Manda una petición v2 y devuelve su respuesta. */
async function manda(sala: SalaWebSocket, f: Falso & { id: string }, cuerpo: Record<string, unknown>): Promise<{ estado: number; datos: unknown }> {
  const id = `m${++serie}`;
  await sala.mensaje(f.id, JSON.stringify({ id, ts: "2026-12-28T00:00:00.000Z", ...cuerpo }));
  const r = datosDe(f, "respuesta").find((d) => d["id"] === id);
  assert(r, `el canal contesta ${JSON.stringify(cuerpo)}`);
  return { estado: r["estado"] as number, datos: r["datos"] };
}

const pide = (sala: SalaWebSocket, f: Falso & { id: string }, ruta: string, empresa?: string) => manda(sala, f, { tipo: "pedir", accion: "GET", ruta, ...(empresa ? { empresa } : {}) });

Deno.test("C-CANAL-09 (a) con cada rol, mismo estado y mismo cuerpo por HTTP y por el socket", async () => {
  const { router, sala, nota, tokens, abrir, cerrar } = await setup();
  try {
    for (const quien of ["jefa", "ana", "beto"]) {
      const f = await abrir(quien);
      for (const ruta of ["notas", `nota/${nota.inota}`, "nota/no-existe", "notas?q=%7B%7D"]) {
        const http = await call(router, "GET", ruta, { token: tokens[quien]! });
        const socket = await pide(sala, f, ruta);
        assertEquals([socket.estado, socket.datos], [http.status, http.data], `${quien} ${ruta}`);
      }
    }
  } finally {
    await cerrar();
  }
});

Deno.test("C-CANAL-10 (b) la empresa del mensaje la valida el contexto del Router, como la cabecera en HTTP", async () => {
  const { router, sala, tokens, abrir, cerrar } = await setup();
  try {
    const f = await abrir("ana");
    const http = await call(router, "GET", "notas", { token: tokens["ana"]!, headers: { "x-empresa": "e2" } });
    assertEquals(http.status, 403);
    assertEquals((await pide(sala, f, "notas", "e2")).estado, 403, "no se salta la validación de la empresa");
    assertEquals((await pide(sala, f, "notas", "e1")).estado, 200);
    assertEquals((await manda(sala, f, { tipo: "entrar", sala: "notas", empresa: "e2" })).estado, 403);
  } finally {
    await cerrar();
  }
});

Deno.test("C-CANAL-11 (c) la sesión cerrada deja de leer en el acto", async () => {
  const { router, sala, tokens, abrir, cerrar } = await setup();
  try {
    const f = await abrir("ana");
    assertEquals((await pide(sala, f, "notas")).estado, 200);
    assertEquals((await call(router, "DELETE", "usuario/logout", { token: tokens["ana"]! })).status < 300, true);
    assertEquals((await pide(sala, f, "notas")).estado, 401);
  } finally {
    await cerrar();
  }
});

Deno.test("C-CANAL-12 (d) las salas son de su empresa: un aviso de una no llega a otra", async () => {
  const { sala, abrir, cerrar } = await setup();
  try {
    const ana = await abrir("ana");
    const jefa = await abrir("jefa");
    assertEquals((await manda(sala, ana, { tipo: "entrar", sala: "notas" })).estado, 200);
    assertEquals((await manda(sala, jefa, { tipo: "entrar", sala: "notas", empresa: "e2" })).estado, 200);
    sala.publicarEnSala("notas", { tipo: "cambio", datos: { id: "x" } }, "e2");
    assertEquals([datosDe(ana, "cambio").length, datosDe(jefa, "cambio").length], [0, 1]);
    assertEquals(sala.presencia("notas", "e1").personas, ["ana"]);
    assertEquals(sala.presencia("notas", "e2").personas, ["jefa"]);
  } finally {
    await cerrar();
  }
});

Deno.test("C-CANAL-13 (e) una pestaña que sale de la sala no deja sin avisos a la otra", async () => {
  const { sala, abrir, cerrar } = await setup();
  try {
    const una = await abrir("ana");
    const otra = await abrir("ana");
    for (const f of [una, otra]) await manda(sala, f, { tipo: "entrar", sala: "notas" });
    await manda(sala, una, { tipo: "salir", sala: "notas" });
    sala.publicarEnSala("notas", { tipo: "cambio", datos: { id: "x" } }, "e1");
    assertEquals([datosDe(una, "cambio").length, datosDe(otra, "cambio").length], [0, 1]);
  } finally {
    await cerrar();
  }
});

Deno.test("C-CANAL-14 (f) un flujo (SSE) no se lee por el canal", async () => {
  const { router, sala, abrir, cerrar } = await setup();
  try {
    const flujo = router.routes.find((r) => r.sse && r.method === "GET" && r.entity === "nota" && r.name === "list");
    assert(flujo, "la entidad tiene su lista en flujo");
    assertEquals((await pide(sala, await abrir("ana"), flujo.path)).estado, 405);
  } finally {
    await cerrar();
  }
});
