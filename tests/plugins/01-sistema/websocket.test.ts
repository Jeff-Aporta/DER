/**
 * WebSocket de DER: el token manda (sin token valido no entra), el contrato manda (Zod en los dos lados) y los
 * limites cortan el abuso. Nada que mute datos pasa por el socket.
 */
import { assert, assertEquals } from "@std/assert";
import { adaptarWebSocket, crearSalaWebSocket, SalaWebSocket } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/index.ts";
import { FILTROS, MAX_BYTES, MAX_POR_MINUTO, TIPOS_AVISO, TIPOS_PETICION, TIPOS_PETICION_V2, ZAviso, ZPeticion } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/index.ts";
import { signJwtHs256 } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { Filtro, Socket } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/index.ts";

const SECRETO = "secreto-de-prueba-para-el-websocket-con-32-caracteres";

/** Un socket de mentira: guarda lo que se le envia. */
function socketFalso() {
  const enviados: string[] = [];
  const cierres: { codigo?: number; motivo?: string}[] = [];
  const s: Socket = {
    enviar: (t) => enviados.push(t),
    cerrar: (codigo, motivo) => cierres.push({ ...(codigo === undefined ? {} : { codigo }), ...(motivo === undefined ? {} : { motivo }) }),
  };
  return { s, enviados, cierres };
}

const token = (claims: Record<string, unknown> = {}, secreto = SECRETO) =>
  signJwtHs256({ sub: "1094955983", rol: "ADMIN", ...claims }, secreto, { expiresIn: 3600, issuer: "peon" });

Deno.test("websocket: sin token o con token invalido, el socket se cierra y NO entra en la sala", async () => {
  const sala = new SalaWebSocket({ secreto: SECRETO, emisor: "peon" });
  try {
    const a = socketFalso();
    assertEquals(await sala.entrar(a.s, null), null, "sin token no entra");
    assertEquals(a.cierres[0]?.codigo, 4401, "se cierra con 4401");

    const b = socketFalso();
    assertEquals(await sala.entrar(b.s, "no-es-un-token"), null, "token invalido no entra");
    assertEquals(b.cierres[0]?.codigo, 4401);

    const c = socketFalso();
    assertEquals(
      await sala.entrar(c.s, await token({}, "otro-secreto-distinto-de-32-caracteres")),
      null,
      "firma ajena no entra",
    );
    assertEquals(c.cierres[0]?.codigo, 4401);

    assertEquals(sala.cantidad, 0, "no entro ninguno");
  } finally {
    sala.cerrar();
  }
});

Deno.test("websocket: con token valido entra, y recibe el aviso «hola» con su identidad", async () => {
  const sala = new SalaWebSocket({ secreto: SECRETO, emisor: "peon" });
  try {
    const a = socketFalso();
    const adjunto = await sala.entrar(a.s, await token());
    assert(adjunto, "entra con token valido");
    assertEquals(adjunto.identidad.sub, "1094955983");
    assertEquals(adjunto.identidad.rol, "ADMIN");
    assertEquals(sala.cantidad, 1);
    const hola = JSON.parse(a.enviados[0] ?? "{}");
    assertEquals(hola.tipo, "hola");
    assertEquals(hola.version, "2.0.0", "el contrato vivo es el de la version 2");
  } finally {
    sala.cerrar();
  }
});

Deno.test("websocket: la sesion revocada deja entrar al socket pero no a la sala", async () => {
  const sala = new SalaWebSocket({
    secreto: SECRETO,
    emisor: "peon",
    sesionValida: () => false,
  });
  try {
    const a = socketFalso();
    assertEquals(await sala.entrar(a.s, await token()), null, "una sesion cerrada no entra");
    assertEquals(a.cierres[0]?.codigo, 4403);
    assertEquals(sala.cantidad, 0);
  } finally {
    sala.cerrar();
  }
});

Deno.test("websocket: los avisos llegan solo a quien son (y «todos» a los que no filtran)", async () => {
  const sala = new SalaWebSocket({ secreto: SECRETO, emisor: "peon" });
  try {
    const ana = socketFalso();
    const beto = socketFalso();
    await sala.entrar(ana.s, await token({ sub: "111" }));
    await sala.entrar(beto.s, await token({ sub: "222" }));
    sala.publicar({ tipo: "cambio", para: ["111"], datos: { entidad: "persona" } });
    const deAna = ana.enviados.filter((t) => t.includes("cambio"));
    const deBeto = beto.enviados.filter((t) => t.includes("cambio"));
    assertEquals(deAna.length, 1, "ana recibe su aviso");
    assertEquals(deBeto.length, 0, "beto no recibe lo de ana");
  } finally {
    sala.cerrar();
  }
});

Deno.test("websocket: una peticion que no encaja en el contrato se rechaza sin tumbar el socket", async () => {
  const sala = new SalaWebSocket({ secreto: SECRETO, emisor: "peon" });
  try {
    const a = socketFalso();
    const adjunto = await sala.entrar(a.s, await token());
    assert(adjunto);
    await sala.mensaje(adjunto.id, JSON.stringify({ tipo: "borrar_todo", id: "1", ts: "2026-01-01" }));
    const errores = a.enviados.filter((t) => t.includes("peticion invalida"));
    assertEquals(errores.length, 1, "avisa del error");
    assertEquals(a.cierres.length, 0, "no cierra el socket por un mensaje raro");
    assertEquals(sala.cantidad, 1, "sigue en la sala");
  } finally {
    sala.cerrar();
  }
});

Deno.test("websocket: un mensaje enorme cierra el socket (no se traga la memoria)", async () => {
  const sala = new SalaWebSocket({ secreto: SECRETO, emisor: "peon" });
  try {
    const a = socketFalso();
    const adjunto = await sala.entrar(a.s, await token());
    assert(adjunto);
    await sala.mensaje(adjunto.id, "x".repeat(MAX_BYTES + 1));
    assertEquals(a.cierres[0]?.codigo, 1009);
    assertEquals(sala.cantidad, 0);
  } finally {
    sala.cerrar();
  }
});

Deno.test("websocket: el limite de mensajes por minuto corta el abuso", async () => {
  const sala = new SalaWebSocket({ secreto: SECRETO, emisor: "peon" });
  try {
    const a = socketFalso();
    const adjunto = await sala.entrar(a.s, await token());
    assert(adjunto);
    const peticion = JSON.stringify({ tipo: "suscribir", id: "1", ts: "2026-01-01" });
    for (let i = 0; i < MAX_POR_MINUTO + 5; i++) await sala.mensaje(adjunto.id, peticion);
    const errores = a.enviados.filter((t) => t.includes("demasiados mensajes"));
    assert(errores.length >= 1, "avisa del limite");
  } finally {
    sala.cerrar();
  }
});

Deno.test("websocket: «consultar» responde por el socket y solo de lectura", async () => {
  const sala = new SalaWebSocket({
    secreto: SECRETO,
    emisor: "peon",
    consultar: (p) => Promise.resolve({ ref: p.ref ?? null, ok: true }),
  });
  try {
    const a = socketFalso();
    const adjunto = await sala.entrar(a.s, await token());
    assert(adjunto);
    await sala.mensaje(
      adjunto.id,
      JSON.stringify({ tipo: "consultar", id: "q1", ts: "2026-01-01", ref: "nix123" }),
    );
    const respuesta = a.enviados.filter((t) => t.includes("consulta")).map((t) => JSON.parse(t));
    const ultima = respuesta[respuesta.length - 1];
    assertEquals(ultima.datos.ref, "nix123");
    assertEquals(ultima.datos.ok, true);
  } finally {
    sala.cerrar();
  }
});

Deno.test("websocket: el cableado monta la sala y adapta el socket del transporte", async () => {
  const enviados: string[] = [];
  const cierres: { codigo?: number; motivo?: string}[] = [];
  const ws = {
    send: (datos: string) => enviados.push(datos),
    close: (codigo?: number, motivo?: string) => cierres.push({ ...(codigo === undefined ? {} : { codigo }), ...(motivo === undefined ? {} : { motivo }) }),
  };
  const sala = crearSalaWebSocket({ secreto: SECRETO, emisor: "peon" });
  try {
    const adjunto = await sala.entrar(adaptarWebSocket(ws), await token());
    assert(adjunto, "entra con token valido");
    assertEquals(enviados.length, 1, "manda el «hola» por el transporte");
    assertEquals(JSON.parse(enviados[0] ?? "{}").tipo, "hola");
    sala.cerrar();
    assertEquals(cierres[0]?.codigo, 1001, "al cerrar la sala, el socket se cierra");
  } finally {
    sala.cerrar();
  }
});

Deno.test("websocket: el contrato manda: el Zod acepta exactamente las listas cerradas", () => {
  const filtros: Filtro[] = ["todos", "para", "mencion"];
  assertEquals([...FILTROS], filtros, "los filtros son los del contrato");
  assertEquals(TIPOS_PETICION.length, 2, "las peticiones de la version 1 son las del contrato");
  assertEquals(TIPOS_PETICION_V2.length, 3, "las peticiones de la version 2 son las del contrato");
  assertEquals(TIPOS_AVISO.length, 11, "los avisos son los del contrato");
  const peticion = ZPeticion.safeParse({ tipo: "suscribir", id: "1", ts: "2026-01-01", filtro: "para" });
  assert(peticion.success, "una peticion del contrato se acepta");
  const aviso = ZAviso.safeParse({
    tipo: "hola",
    ts: "2026-01-01",
    version: "1.0.0",
    para: ["1094955983"],
    datos: {},
  });
  assert(aviso.success, "un aviso del contrato se acepta");
  assertEquals(ZPeticion.safeParse({ tipo: "inventado", id: "1", ts: "2026-01-01" }).success, false);
});
