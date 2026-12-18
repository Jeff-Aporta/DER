/**
 * WebSocket de DER: el token manda (sin token valido no entra), el contrato manda (Zod en los dos lados) y los
 * limites cortan el abuso. Nada que mute datos pasa por el socket.
 */
import { assert, assertEquals } from "@std/assert";
import { adaptWebSocket, createWebSocketRoom, RoomWebSocket } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-websocket/index.ts";
import { FILTERS, MAX_BYTES, MAX_POR_MINUTE, TIPOS_NOTICE, TIPOS_REQUEST, ZNotice, ZRequest } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-websocket/index.ts";
import { signJwtHs256 } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { Filter, Socket } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-websocket/index.ts";

const SECRET = "secreto-de-prueba-para-el-websocket-con-32-caracteres";

/** Un socket de mentira: guarda lo que se le envia. */
function socketFalso() {
  const enviados: string[] = [];
  const cierres: { codigo?: number; motivo?: string}[] = [];
  const s: Socket = {
    enviar: (t) => enviados.push(t),
    cerrar: (code, reason) => cierres.push({ ...(code === undefined ? {} : { codigo: code }), ...(reason === undefined ? {} : { motivo: reason }) }),
  };
  return { s, enviados, cierres };
}

const token = (claims: Record<string, unknown> = {}, secret = SECRET) =>
  signJwtHs256({ sub: "1094955983", rol: "ADMIN", ...claims }, secret, { expiresIn: 3600, issuer: "peon" });

Deno.test("websocket: sin token o con token invalido, el socket se cierra y NO entra en la sala", async () => {
  const room = new RoomWebSocket({ secreto: SECRET, emisor: "peon" });
  try {
    const a = socketFalso();
    assertEquals(await room.entrar(a.s, null), null, "sin token no entra");
    assertEquals(a.cierres[0]?.codigo, 4401, "se cierra con 4401");

    const b = socketFalso();
    assertEquals(await room.entrar(b.s, "no-es-un-token"), null, "token invalido no entra");
    assertEquals(b.cierres[0]?.codigo, 4401);

    const c = socketFalso();
    assertEquals(
      await room.entrar(c.s, await token({}, "otro-secreto-distinto-de-32-caracteres")),
      null,
      "firma ajena no entra",
    );
    assertEquals(c.cierres[0]?.codigo, 4401);

    assertEquals(room.cantidad, 0, "no entro ninguno");
  } finally {
    room.cerrar();
  }
});

Deno.test("websocket: con token valido entra, y recibe el aviso «hola» con su identidad", async () => {
  const room = new RoomWebSocket({ secreto: SECRET, emisor: "peon" });
  try {
    const a = socketFalso();
    const attachment = await room.entrar(a.s, await token());
    assert(attachment, "entra con token valido");
    assertEquals(attachment.identidad.sub, "1094955983");
    assertEquals(attachment.identidad.rol, "ADMIN");
    assertEquals(room.cantidad, 1);
    const hola = JSON.parse(a.enviados[0] ?? "{}");
    assertEquals(hola.tipo, "hola");
    assertEquals(hola.version, "1.0.0");
  } finally {
    room.cerrar();
  }
});

Deno.test("websocket: la sesion revocada deja entrar al socket pero no a la sala", async () => {
  const room = new RoomWebSocket({
    secreto: SECRET,
    emisor: "peon",
    sesionValida: () => false,
  });
  try {
    const a = socketFalso();
    assertEquals(await room.entrar(a.s, await token()), null, "una sesion cerrada no entra");
    assertEquals(a.cierres[0]?.codigo, 4403);
    assertEquals(room.cantidad, 0);
  } finally {
    room.cerrar();
  }
});

Deno.test("websocket: los avisos llegan solo a quien son (y «todos» a los que no filtran)", async () => {
  const room = new RoomWebSocket({ secreto: SECRET, emisor: "peon" });
  try {
    const ana = socketFalso();
    const beto = socketFalso();
    await room.entrar(ana.s, await token({ sub: "111" }));
    await room.entrar(beto.s, await token({ sub: "222" }));
    room.publicar({ tipo: "cambio", para: ["111"], datos: { entidad: "persona" } });
    const ofAna = ana.enviados.filter((t) => t.includes("cambio"));
    const ofBeto = beto.enviados.filter((t) => t.includes("cambio"));
    assertEquals(ofAna.length, 1, "ana recibe su aviso");
    assertEquals(ofBeto.length, 0, "beto no recibe lo de ana");
  } finally {
    room.cerrar();
  }
});

Deno.test("websocket: una peticion que no encaja en el contrato se rechaza sin tumbar el socket", async () => {
  const room = new RoomWebSocket({ secreto: SECRET, emisor: "peon" });
  try {
    const a = socketFalso();
    const attachment = await room.entrar(a.s, await token());
    assert(attachment);
    await room.mensaje(attachment.id, JSON.stringify({ tipo: "borrar_todo", id: "1", ts: "2026-01-01" }));
    const errors = a.enviados.filter((t) => t.includes("peticion invalida"));
    assertEquals(errors.length, 1, "avisa del error");
    assertEquals(a.cierres.length, 0, "no cierra el socket por un mensaje raro");
    assertEquals(room.cantidad, 1, "sigue en la sala");
  } finally {
    room.cerrar();
  }
});

Deno.test("websocket: un mensaje enorme cierra el socket (no se traga la memoria)", async () => {
  const room = new RoomWebSocket({ secreto: SECRET, emisor: "peon" });
  try {
    const a = socketFalso();
    const attachment = await room.entrar(a.s, await token());
    assert(attachment);
    await room.mensaje(attachment.id, "x".repeat(MAX_BYTES + 1));
    assertEquals(a.cierres[0]?.codigo, 1009);
    assertEquals(room.cantidad, 0);
  } finally {
    room.cerrar();
  }
});

Deno.test("websocket: el limite de mensajes por minuto corta el abuso", async () => {
  const room = new RoomWebSocket({ secreto: SECRET, emisor: "peon" });
  try {
    const a = socketFalso();
    const attachment = await room.entrar(a.s, await token());
    assert(attachment);
    const request = JSON.stringify({ tipo: "suscribir", id: "1", ts: "2026-01-01" });
    for (let i = 0; i < MAX_POR_MINUTE + 5; i++) await room.mensaje(attachment.id, request);
    const errors = a.enviados.filter((t) => t.includes("demasiados mensajes"));
    assert(errors.length >= 1, "avisa del limite");
  } finally {
    room.cerrar();
  }
});

Deno.test("websocket: «consultar» responde por el socket y solo de lectura", async () => {
  const room = new RoomWebSocket({
    secreto: SECRET,
    emisor: "peon",
    consultar: (p) => Promise.resolve({ ref: p.ref ?? null, ok: true }),
  });
  try {
    const a = socketFalso();
    const attachment = await room.entrar(a.s, await token());
    assert(attachment);
    await room.mensaje(
      attachment.id,
      JSON.stringify({ tipo: "consultar", id: "q1", ts: "2026-01-01", ref: "nix123" }),
    );
    const respuesta = a.enviados.filter((t) => t.includes("consulta")).map((t) => JSON.parse(t));
    const ultima = respuesta[respuesta.length - 1];
    assertEquals(ultima.datos.ref, "nix123");
    assertEquals(ultima.datos.ok, true);
  } finally {
    room.cerrar();
  }
});

Deno.test("websocket: el cableado monta la sala y adapta el socket del transporte", async () => {
  const enviados: string[] = [];
  const cierres: { codigo?: number; motivo?: string}[] = [];
  const ws = {
    send: (data: string) => enviados.push(data),
    close: (code?: number, reason?: string) => cierres.push({ ...(code === undefined ? {} : { codigo: code }), ...(reason === undefined ? {} : { motivo: reason }) }),
  };
  const room = createWebSocketRoom({ secreto: SECRET, emisor: "peon" });
  try {
    const attachment = await room.entrar(adaptWebSocket(ws), await token());
    assert(attachment, "entra con token valido");
    assertEquals(enviados.length, 1, "manda el «hola» por el transporte");
    assertEquals(JSON.parse(enviados[0] ?? "{}").tipo, "hola");
    room.cerrar();
    assertEquals(cierres[0]?.codigo, 1001, "al cerrar la sala, el socket se cierra");
  } finally {
    room.cerrar();
  }
});

Deno.test("websocket: el contrato manda: el Zod acepta exactamente las listas cerradas", () => {
  const filters: Filter[] = ["todos", "para", "mencion"];
  assertEquals([...FILTERS], filters, "los filtros son los del contrato");
  assertEquals(TIPOS_REQUEST.length, 2, "las peticiones son las del contrato");
  assertEquals(TIPOS_NOTICE.length, 8, "los avisos son los del contrato");
  const request = ZRequest.safeParse({ tipo: "suscribir", id: "1", ts: "2026-01-01", filtro: "para" });
  assert(request.success, "una peticion del contrato se acepta");
  const notice = ZNotice.safeParse({
    tipo: "hola",
    ts: "2026-01-01",
    version: "1.0.0",
    para: ["1094955983"],
    datos: {},
  });
  assert(notice.success, "un aviso del contrato se acepta");
  assertEquals(ZRequest.safeParse({ tipo: "inventado", id: "1", ts: "2026-01-01" }).success, false);
});
