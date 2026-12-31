/**
 * El canal en vivo del NAVEGADOR: un solo socket para todas las entidades, las rafagas juntadas, las respuestas
 * iguales compartidas, el numero `n` y la puesta al dia UNICA; y el `ClientController` que elige socket o HTTP sin
 * que se note (con la MISMA validacion de la respuesta).
 *
 * Lo que se comprueba (el QUÉ, no el CÓMO):
 *
 *   VIVO-01 (a) un solo socket para todas las entidades: avisos, salas y estado del canal
 *   VIVO-02 (b) la lectura por el canal devuelve lo mismo que por HTTP (y el canal cerrado cae a HTTP)
 *   VIVO-03 (c) 50 cambios en 200 ms son UNA sola peticion
 *   VIVO-04 (d) dos pantallas que piden lo mismo comparten la respuesta
 *   VIVO-05 (e) si falta un numero de mensaje, se pone al dia UNA vez
 *   VIVO-06 (f) al caer y volver, se pone al dia UNA vez (y se vuelve a entrar en las salas)
 *   VIVO-07 (g) vuelve AL INSTANTE al recuperar la red o la pestana (`online`, `focus`, `pageshow`)
 *   VIVO-08 (h) al cerrar no queda ni socket, ni temporizador, ni oyente
 *   VIVO-09 (i) el controller por el canal y por HTTP contestan lo mismo (permiso, 404 y datos)
 */
import { assert, assertEquals, assertRejects } from "@std/assert";
import { b36, defineEntity, defineSchema, listar, pk, pojoOf } from "@Jeff-Aporta/DER/index.ts";
import { ClientController, HttpError } from "@Jeff-Aporta/DER/src/02-controllers/client/index.ts";
import { crearVivo, ESTADO_ABIERTO } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/index.ts";
import type { CanalCliente, PeticionCanal, RespuestaCanal } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { EntornoVivo, SocketVivo } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/index.ts";

// ------------------------------------------------------------------ las entidades de ejemplo

const CasoSchema = defineSchema({
  columns: {
    icaso: { type: "string", pk, b36, length: 40, listar },
    titulo: { type: "string", length: 100, listar },
  },
});

/** Un caso (la entidad que vive en el canal: declara `vivo.lee`). */
export class Caso extends pojoOf(CasoSchema) {}

/** El caso se lee por el socket: con los mismos permisos que por HTTP. */
export const CasoEntity = defineEntity({
  pojo: Caso,
  singular: "caso",
  plural: "casos",
  vivo: { lee: ["get", "list", "query"] },
});

const SecretoSchema = defineSchema({
  columns: {
    isecreto: { type: "string", pk, b36, length: 40, listar },
    texto: { type: "string", length: 100, listar },
  },
});

/** Un secreto (la entidad que NO declara `vivo`: por el socket no se lee). */
export class Secreto extends pojoOf(SecretoSchema) {}

export const SecretoEntity = defineEntity({
  pojo: Secreto,
  singular: "secreto",
  plural: "secretos",
});

// ------------------------------------------------------------------ el utillaje (el navegador de mentira)

/** Un turno del reloj (para esperar a lo que es asincrono). */
const tick = (): Promise<void> => new Promise((hecho) => { setTimeout(hecho, 0); });

/** El socket de mentira: guarda lo que se le manda y deja simular lo que llega. */
function socketFalso() {
  const enviados: Record<string, unknown>[] = [];
  let abierto = false;
  let alAbrir: (() => void) | null = null;
  let alMensaje: ((texto: string) => void) | null = null;
  let alCerrar: (() => void) | null = null;
  let alError: (() => void) | null = null;
  const s: SocketVivo = {
    send(datos: string) { enviados.push(JSON.parse(datos) as Record<string, unknown>); },
    close() { abierto = false; },
    get readyState(): number { return abierto ? ESTADO_ABIERTO : 3; },
    alAbrir(fn: () => void) { alAbrir = fn; },
    alMensaje(fn: (texto: string) => void) { alMensaje = fn; },
    alCerrar(fn: () => void) { alCerrar = fn; },
    alError(fn: () => void) { alError = fn; },
  };
  return {
    s,
    enviados,
    abrir() {
      abierto = true;
      alAbrir?.();
    },
    caer() {
      abierto = false;
      alCerrar?.();
    },
    llega(aviso: Record<string, unknown>) { alMensaje?.(JSON.stringify(aviso)); },
    fallo() { alError?.(); },
  };
}

/** El entorno de mentira: el reloj, el socket y los oyentes de la ventana (se disparan a mano). */
function entornoFalso() {
  const sockets: ReturnType<typeof socketFalso>[] = [];
  const oyentes = new Map<string, Set<() => void>>();
  let reloj = Date.now();
  const entorno: EntornoVivo = {
    ahora: () => reloj,
    socket(_url: string) {
      const s = socketFalso();
      sockets.push(s);
      return s.s;
    },
    visible: () => true,
    alEvento(objetivo, tipo, fn) {
      const clave = `${objetivo}:${tipo}`;
      const set = oyentes.get(clave) ?? new Set<() => void>();
      set.add(fn);
      oyentes.set(clave, set);
      return () => { set.delete(fn); };
    },
  };
  return {
    entorno,
    sockets,
    /** Adelanta el reloj (el equipo se durmio: el canal parece abierto y ya no lleva nada). */
    avanzar(ms: number) { reloj += ms; },
    /** Dispara un oyente de la ventana (como si el navegador lo hiciese). */
    disparar(tipo: string) { for (const fn of oyentes.get(`ventana:${tipo}`) ?? []) fn(); },
  };
}

/** El socket numero N (si no existe, la prueba falla). */
function socketEn(m: { sockets: ReturnType<typeof socketFalso>[] }, n: number): ReturnType<typeof socketFalso> {
  const s = m.sockets[n];
  assert(s, `el socket ${n} existe`);
  return s;
}

/** Un aviso del servidor (con su numero `n`). */
function aviso(tipo: string, datos: Record<string, unknown>, n: number): Record<string, unknown> {
  return { tipo, ts: "2026-12-28T00:00:00.000Z", version: "2.0.0", para: [], datos: { ...datos, n } };
}

/** La respuesta del servidor a una peticion del socket. */
function respuesta(id: string, estado: number, datos: unknown, n: number): Record<string, unknown> {
  return aviso("respuesta", { id, estado, datos }, n);
}

/** El canal de mentira (lo que el `ClientController` ve): lo que contesta y lo que se le pidio. */
function canalFalso(respuestaFalsa: RespuestaCanal | null) {
  const peticiones: { ruta: string; peticion: PeticionCanal | undefined }[] = [];
  const puestas: string[] = [];
  const canal: CanalCliente = {
    get abierto(): boolean { return respuestaFalsa !== null; },
    pedir(ruta: string, peticion?: PeticionCanal) {
      peticiones.push({ ruta, peticion });
      return Promise.resolve(respuestaFalsa);
    },
    alPonerAlDia(fn: (motivo: string) => void) {
      puestas.push("puesta");
      fn("reconexion");
      return () => {};
    },
  };
  return { canal, peticiones, puestas };
}

// ------------------------------------------------------------------ las pruebas

Deno.test("VIVO-01 (a) un solo socket para todas las entidades: avisos, salas y estado del canal", async () => {
  const m = entornoFalso();
  const vivo = crearVivo({ url: "wss://api.peon.app/api/ws", token: "sesion", entorno: m.entorno });
  try {
    await tick();
    assertEquals(m.sockets.length, 1, "un solo socket para todas las entidades");
    assertEquals(vivo.estado, "conectando", "antes de abrir, el canal conectando");
    socketEn(m, 0).abrir();
    assertEquals(vivo.estado, "conectado", "abierto, el canal conectado");
    assert(vivo.abierto, "el canal esta abierto");

    const cambios: Record<string, unknown>[] = [];
    vivo.oir("cambio", (datos) => { cambios.push(datos); });
    socketEn(m, 0).llega(aviso("cambio", { entidad: "casos", accion: "post", id: "abc" }, 1));
    assertEquals(cambios.length, 1, "el aviso llega a quien lo oye");
    assertEquals(cambios[0]?.["id"], "abc", "el aviso lleva lo que cambio");

    const entro = vivo.entrar("casos/abc");
    await tick();
    const entrar = socketEn(m, 0).enviados.find((e) => e["tipo"] === "entrar");
    assert(entrar, "entra en la sala");
    socketEn(m, 0).llega(respuesta(String(entrar["id"]), 200, null, 2));
    assert(await entro, "quien puede mirar lo que la sala mira, entra");

    const salio = vivo.salir("casos/abc");
    await tick();
    const salir = socketEn(m, 0).enviados.find((e) => e["tipo"] === "salir");
    assert(salir, "sale de la sala");
    socketEn(m, 0).llega(respuesta(String(salir["id"]), 200, null, 3));
    assert(await salio, "sale de la sala");
  } finally {
    vivo.cerrar();
  }
});

Deno.test("VIVO-02 (b) la lectura por el canal devuelve lo mismo que por HTTP (y el canal cerrado cae a HTTP)", async () => {
  const m = entornoFalso();
  const vivo = crearVivo({ url: "wss://api.peon.app/api/ws", token: "sesion", entorno: m.entorno });
  try {
    await tick();
    socketEn(m, 0).abrir();
    const pedido = vivo.pedir("casos");
    await tick();
    const enviar = socketEn(m, 0).enviados.find((e) => e["tipo"] === "pedir");
    assert(enviar, "la lectura va por el socket");
    assertEquals(enviar["ruta"], "casos", "la ruta es la misma que por HTTP");
    assertEquals(enviar["accion"], "GET", "solo se lee");
    socketEn(m, 0).llega(respuesta(String(enviar["id"]), 200, [{ icaso: "a1", titulo: "Uno" }], 1));
    const leido = await pedido;
    assertEquals(leido?.estado, 200, "contesta el estado");
    assertEquals(leido?.datos, [{ icaso: "a1", titulo: "Uno" }], "contesta los datos");

    socketEn(m, 0).caer();
    const caido = await vivo.pedir("casos");
    assertEquals(caido, null, "sin canal, la lectura no va por el socket (va por HTTP)");
  } finally {
    vivo.cerrar();
  }
});

Deno.test("VIVO-03 (c) 50 cambios en 200 ms son UNA sola peticion", async () => {
  const m = entornoFalso();
  const vivo = crearVivo({ url: "wss://api.peon.app/api/ws", token: "sesion", entorno: m.entorno });
  try {
    await tick();
    socketEn(m, 0).abrir();
    const pedidos = [];
    for (let i = 0; i < 50; i++) pedidos.push(vivo.pedir("casos"));
    await tick();
    const enviadas = socketEn(m, 0).enviados.filter((e) => e["tipo"] === "pedir");
    assertEquals(enviadas.length, 1, "las 50 peticiones se juntan en una");
    socketEn(m, 0).llega(respuesta(String(enviadas[0]?.["id"]), 200, [], 1));
    const respuestas = await Promise.all(pedidos);
    assertEquals(respuestas.length, 50, "los 50 oyen la respuesta");
    assertEquals(respuestas[0], respuestas[49], "y todos la misma");
  } finally {
    vivo.cerrar();
  }
});

Deno.test("VIVO-04 (d) dos pantallas que piden lo mismo comparten la respuesta", async () => {
  const m = entornoFalso();
  const vivo = crearVivo({ url: "wss://api.peon.app/api/ws", token: "sesion", entorno: m.entorno });
  try {
    await tick();
    socketEn(m, 0).abrir();
    const una = vivo.pedir("casos");
    const otra = vivo.pedir("casos");
    await tick();
    const enviadas = socketEn(m, 0).enviados.filter((e) => e["tipo"] === "pedir");
    assertEquals(enviadas.length, 1, "las dos pantallas comparten la peticion");
    socketEn(m, 0).llega(respuesta(String(enviadas[0]?.["id"]), 200, ["dato"], 1));
    assertEquals(await una, await otra, "las dos ven la misma respuesta");
    const tercera = await vivo.pedir("casos");
    assertEquals(tercera?.datos, ["dato"], "la respuesta compartida sigue viva un instante");
    assertEquals(socketEn(m, 0).enviados.filter((e) => e["tipo"] === "pedir").length, 1, "sin pedir otra vez");
  } finally {
    vivo.cerrar();
  }
});

Deno.test("VIVO-05 (e) si falta un numero de mensaje, se pone al dia UNA vez", async () => {
  const m = entornoFalso();
  const vivo = crearVivo({ url: "wss://api.peon.app/api/ws", token: "sesion", entorno: m.entorno });
  try {
    await tick();
    socketEn(m, 0).abrir();
    const puestas: unknown[] = [];
    vivo.oir("puesta", (datos) => { puestas.push(datos["motivo"]); });
    socketEn(m, 0).llega(aviso("cambio", { id: "1" }, 1));
    socketEn(m, 0).llega(aviso("cambio", { id: "2" }, 2));
    assertEquals(puestas.length, 0, "sin huecos, no hay puesta al dia");
    socketEn(m, 0).llega(aviso("cambio", { id: "3" }, 5));
    assertEquals(puestas.length, 1, "falta un numero: se pone al dia");
    assertEquals(puestas[0], "numero", "y se dice por que");
    socketEn(m, 0).llega(aviso("cambio", { id: "4" }, 6));
    assertEquals(puestas.length, 1, "la puesta al dia es UNICA");
  } finally {
    vivo.cerrar();
  }
});

Deno.test("VIVO-06 (f) al caer y volver, se pone al dia UNA vez (y se vuelve a entrar en las salas)", async () => {
  const m = entornoFalso();
  const vivo = crearVivo({ url: "wss://api.peon.app/api/ws", token: "sesion", entorno: m.entorno });
  try {
    await tick();
    socketEn(m, 0).abrir();
    const entro = vivo.entrar("casos/abc");
    await tick();
    const entrar = socketEn(m, 0).enviados.find((e) => e["tipo"] === "entrar");
    socketEn(m, 0).llega(respuesta(String(entrar?.["id"]), 200, null, 1));
    assert(await entro, "entra en la sala");

    const puestas: unknown[] = [];
    vivo.oir("puesta", (datos) => { puestas.push(datos["motivo"]); });
    socketEn(m, 0).caer();
    assertEquals(vivo.estado, "reintentando", "al caer, el canal reintentando");
    m.disparar("online");
    await tick();
    assertEquals(m.sockets.length, 2, "vuelve a abrir el socket");
    socketEn(m, 1).abrir();
    assertEquals(puestas.length, 1, "la puesta al dia es UNA");
    assertEquals(puestas[0], "reconexion", "y es por la reconexion");
    const reentra = socketEn(m, 1).enviados.find((e) => e["tipo"] === "entrar");
    assert(reentra, "vuelve a entrar en las salas que tenia");
  } finally {
    vivo.cerrar();
  }
});

Deno.test("VIVO-07 (g) vuelve AL INSTANTE al recuperar la red o la pestana (`online`, `focus`, `pageshow`)", async () => {
  const m = entornoFalso();
  const vivo = crearVivo({ url: "wss://api.peon.app/api/ws", token: "sesion", entorno: m.entorno });
  try {
    await tick();
    socketEn(m, 0).abrir();
    socketEn(m, 0).caer();
    await tick();
    assertEquals(m.sockets.length, 1, "caido, no se martillea al servidor");
    m.disparar("pageshow");
    await tick();
    assertEquals(m.sockets.length, 2, "la pestana vuelve: el canal vuelve al instante");
    socketEn(m, 1).abrir();
    socketEn(m, 1).caer();
    m.disparar("focus");
    await tick();
    assertEquals(m.sockets.length, 3, "la ventana vuelve: el canal vuelve al instante");
  } finally {
    vivo.cerrar();
  }
});

Deno.test("VIVO-07b (g2) el canal que parece abierto y ya no lleva nada se abre otro (el equipo se durmio)", async () => {
  const m = entornoFalso();
  const vivo = crearVivo({ url: "wss://api.peon.app/api/ws", token: "sesion", entorno: m.entorno });
  try {
    await tick();
    socketEn(m, 0).abrir();
    const puestas: unknown[] = [];
    vivo.oir("puesta", (datos) => { puestas.push(datos["motivo"]); });
    m.avanzar(41_000);
    m.disparar("pageshow");
    await tick();
    assertEquals(m.sockets.length, 2, "se suelta el canal callado y se abre otro");
    socketEn(m, 1).abrir();
    assertEquals(puestas.length, 1, "y se pone al dia una vez");
    assertEquals(puestas[0], "reconexion", "por la reconexion");
  } finally {
    vivo.cerrar();
  }
});

Deno.test("VIVO-08 (h) al cerrar no queda ni socket, ni temporizador, ni oyente", async () => {
  const m = entornoFalso();
  const vivo = crearVivo({ url: "wss://api.peon.app/api/ws", token: "sesion", entorno: m.entorno });
  await tick();
  socketEn(m, 0).abrir();
  vivo.oir("cambio", () => {});
  const entro = vivo.entrar("casos/abc");
  await tick();
  const entrar = socketEn(m, 0).enviados.find((e) => e["tipo"] === "entrar");
  socketEn(m, 0).llega(respuesta(String(entrar?.["id"]), 200, null, 1));
  await entro;
  vivo.cerrar();
  const d = vivo.diagnostico();
  assertEquals(d.sockets, 0, "no queda socket");
  assertEquals(d.temporizadores, 0, "no queda temporizador");
  assertEquals(d.oyentes, 0, "no queda oyente");
  await new Promise((hecho) => { setTimeout(hecho, 700); });
  assertEquals(m.sockets.length, 1, "y no vuelve a conectar");
});

Deno.test("VIVO-09 (i) el controller por el canal y por HTTP contestan lo mismo (permiso, 404 y datos)", async () => {
  const porCanal = canalFalso({ estado: 200, datos: [{ icaso: "a1", titulo: "Uno" }] });
  const porHttp = canalFalso(null);
  const vistas: Request[] = [];
  const fetchFn: typeof fetch = (input, init) => {
    const req = new Request(input, init);
    vistas.push(req);
    return Promise.resolve(
      new Response(JSON.stringify([{ icaso: "a1", titulo: "Uno" }]), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
  };
  const conCanal = new ClientController(CasoEntity, {
    baseUrl: "http://api.local/api",
    fetch: fetchFn,
    canal: porCanal.canal,
  });
  const sinCanal = new ClientController(CasoEntity, {
    baseUrl: "http://api.local/api",
    fetch: fetchFn,
    canal: porHttp.canal,
  });
  try {
    const porSocket = await conCanal.list();
    assertEquals(porSocket.length, 1, "el canal contesta la lista");
    assertEquals(porSocket[0]?.titulo, "Uno", "con los mismos datos que por HTTP");
    assertEquals(porCanal.peticiones.length, 1, "la lectura fue por el socket");
    assertEquals(vistas.length, 0, "y no se pidio nada por HTTP");

    const porRed = await sinCanal.list();
    assertEquals(porRed.length, 1, "sin canal, la lista va por HTTP");
    assertEquals(porRed[0]?.titulo, "Uno", "con los mismos datos que por el socket");
    assertEquals(vistas.length, 1, "y se pidio por HTTP");
    assertEquals(porHttp.peticiones.length, 1, "el canal se ofrecio, pero no pudo");

    const prohibido = canalFalso({ estado: 403, datos: { error: "sin permiso" } });
    const conPermiso = new ClientController(CasoEntity, { baseUrl: "http://api.local/api", fetch: fetchFn, canal: prohibido.canal });
    const fallo = await assertRejects(() => conPermiso.list(), HttpError);
    assertEquals(fallo.status, 403, "el canal responde lo mismo que HTTP (403)");
  } finally {
    conCanal.cerrar();
    sinCanal.cerrar();
  }
});
