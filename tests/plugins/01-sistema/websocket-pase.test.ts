/**
 * websocket-pase.test.ts — el canal en vivo se abre con un PASE de un solo uso: la credencial de la sesion NO viaja
 * en la direccion. Con servidor y WebSocket REALES (nada de sockets de mentira).
 *
 * Lo que se comprueba (el QUÉ):
 * - con un pase valido, el socket entra y recibe el «hola»;
 * - el mismo pase no abre dos veces, y un pase vencido tampoco;
 * - al reconectar, el cliente pide OTRO pase;
 * - si pedir el pase falla, el cliente reintenta (con la espera creciente que ya tiene);
 * - con el tope lleno, la memoria no crece;
 * - la direccion que recibe el servidor no lleva la sesion.
 */
import { assert, assertEquals } from "@std/assert";
import { AlmacenPases, adaptarWebSocket, crearClienteWebSocket, SalaWebSocket } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/index.ts";
import { signJwtHs256, verifyJwtHs256 } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { ClaimsPase, ClienteWebSocket } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-websocket/index.ts";

const SECRETO = "secreto-de-prueba-para-el-pase-con-32-caracteres";

/** El montaje: el servidor real, la sala con su almacen de pases y la sesion de la que salen los claims. */
type Montaje = { url: string; sala: SalaWebSocket; almacen: AlmacenPases; direcciones: string[]; sesion: string; claims: ClaimsPase; cerrarSockets: () => void; parar: () => Promise<void> };

/** Levanta el servidor real: el socket se abre con `?pase=` y sin pase no se sube (401). */
async function montar(almacen: AlmacenPases = new AlmacenPases()): Promise<Montaje> {
  const sesion = await signJwtHs256({ sub: "1094955983", rol: "ADMIN" }, SECRETO, { expiresIn: 3600, issuer: "peon" });
  const claims = await verifyJwtHs256(sesion, SECRETO, { issuer: "peon" });
  const sala = new SalaWebSocket({
    secreto: SECRETO,
    emisor: "peon",
    pases: almacen,
    soloPase: true,
    sesionValida: () => true,
  });
  const direcciones: string[] = [];
  const sockets: WebSocket[] = [];
  const servidor = Deno.serve({ hostname: "127.0.0.1", port: 0, onListen: () => {} }, (req) => {
    const url = new URL(req.url);
    direcciones.push(url.toString());
    if (req.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("no es un websocket", { status: 400 });
    const pase = url.searchParams.get("pase");
    if (!pase) return new Response("sin pase", { status: 401 });
    const { socket, response } = Deno.upgradeWebSocket(req);
    sockets.push(socket);
    let id = "";
    socket.onmessage = (e) => {
      if (!id) return;
      void sala.mensaje(id, String(e.data));
    };
    // En Deno el socket sale del upgrade en estado CONNECTING: se entra cuando esta abierto (si no, el «hola» se pierde).
    const entrar = (): void => {
      if (socket.readyState !== WebSocket.OPEN) {
        setTimeout(entrar, 5);
        return;
      }
      void sala.entrar(adaptarWebSocket(socket), pase).then((adjunto) => { id = adjunto?.id ?? ""; });
    };
    entrar();
    return response;
  });
  const url = `ws://127.0.0.1:${servidor.addr.port}/ws`;
  return {
    url,
    sala,
    almacen,
    direcciones,
    sesion,
    claims,
    cerrarSockets: () => {
      for (const s of sockets) {
        try {
          s.close(1000, "prueba");
        } catch { /* ya estaba cerrado */ }
      }
    },
    parar: async () => {
      sala.cerrar();
      await servidor.shutdown();
    },
  };
}

/** Golpea el canal con un WebSocket de verdad: devuelve el primer aviso (o `null` si no entra). */
function golpear(url: string, ms = 3000): Promise<Record<string, unknown> | null> {
  return new Promise((hecho) => {
    const socket = new WebSocket(url);
    const reloj = setTimeout(() => fin(null), ms);
    const fin = (aviso: Record<string, unknown> | null): void => {
      clearTimeout(reloj);
      try {
        socket.close();
      } catch { /* ya estaba cerrado */ }
      hecho(aviso);
    };
    socket.onmessage = (e) => {
      try {
        fin(JSON.parse(String(e.data)) as Record<string, unknown>);
      } catch {
        fin(null);
      }
    };
    socket.onclose = () => fin(null);
    socket.onerror = () => fin(null);
  });
}

/** Los «hola» que recibe el cliente (uno por conexion). */
function escucharHolas(ws: ClienteWebSocket): { primero: () => Promise<Record<string, unknown> | null>; cuantos: () => number } {
  let total = 0;
  let resolver: ((aviso: Record<string, unknown> | null) => void) | null = null;
  let reloj: ReturnType<typeof setTimeout> | undefined;
  ws.alRecibir("hola", (datos) => {
    total++;
    if (resolver) {
      const resuelve = resolver;
      resolver = null;
      if (reloj !== undefined) clearTimeout(reloj);
      resuelve({ ok: true, ...datos });
    }
  });
  return {
    primero: () => new Promise((hecho) => {
      if (total > 0) {
        hecho({ ok: true });
        return;
      }
      resolver = hecho;
      reloj = setTimeout(() => {
        resolver = null;
        hecho(null);
      }, 8000);
    }),
    cuantos: () => total,
  };
}

Deno.test("websocket: el pase abre el canal una vez y la direccion no lleva la sesion", async () => {
  const m = await montar();
  try {
    const creado = m.almacen.crear(m.claims);
    assert(creado, "el servidor crea el pase");
    assert((creado.pase.length >= 32), "el pase es largo y dificil de adivinar");

    const dentro = await golpear(`${m.url}?pase=${creado.pase}`);
    assert(dentro, "con un pase valido entra");
    assertEquals(dentro?.["tipo"], "hola");

    assertEquals(m.direcciones.length, 1);
    const direccion = m.direcciones[0] ?? "";
    assert(!direccion.includes(m.sesion), "la direccion no lleva la sesion");
    assertEquals(new URL(direccion).searchParams.get("token"), null, "la direccion no lleva el token");
    assertEquals(new URL(direccion).searchParams.get("pase"), creado.pase, "la direccion lleva el pase");

    assertEquals(await golpear(`${m.url}?pase=${creado.pase}`), null, "el mismo pase no abre dos veces");
    assertEquals(await golpear(`${m.url}?pase=inventado`), null, "un pase que no existe no abre");
  } finally {
    await m.parar();
  }
});

Deno.test("websocket: un pase vencido no abre", async () => {
  let ahora = 0;
  const almacen = new AlmacenPases({ ttlMs: 1000, ahora: () => ahora });
  const m = await montar(almacen);
  try {
    const creado = almacen.crear(m.claims);
    assert(creado);
    ahora = 2000;
    assertEquals(await golpear(`${m.url}?pase=${creado.pase}`), null, "el pase vencido no abre");
  } finally {
    await m.parar();
  }
});

Deno.test("websocket: con el tope lleno no crece la memoria (y lo vencido se va)", async () => {
  let ahora = 0;
  const almacen = new AlmacenPases({ tope: 3, ttlMs: 1000, ahora: () => ahora });
  const sesion = await signJwtHs256({ sub: "1094955983", rol: "ADMIN" }, SECRETO, { expiresIn: 3600, issuer: "peon" });
  const claims = await verifyJwtHs256(sesion, SECRETO, { issuer: "peon" });
  const pases: string[] = [];
  for (let i = 0; i < 5; i++) {
    const creado = almacen.crear(claims);
    if (creado) pases.push(creado.pase);
  }
  assertEquals(pases.length, 3, "con el tope lleno no hay pase nuevo (el consumidor responde 429)");
  assertEquals(almacen.cantidad, 3, "la memoria no crece");
  ahora = 2000;
  assert(almacen.crear(claims), "con el tope lleno pero lo vencido fuera, vuelve a haber pase");
  assertEquals(almacen.cantidad, 1, "lo vencido se va antes de ocupar sitio");
});

Deno.test("websocket: al reconectar el cliente pide otro pase", async () => {
  const m = await montar();
  const pedidos: string[] = [];
  let cantidad = 0;
  const ws = crearClienteWebSocket({
    url: m.url,
    pase: () => {
      cantidad++;
      const creado = m.almacen.crear(m.claims);
      const pase = creado?.pase ?? "";
      pedidos.push(pase);
      return Promise.resolve(pase);
    },
  });
  const holas = escucharHolas(ws);
  try {
    const primero = await holas.primero();
    assert(primero, "entra con el pase pedido");

    m.cerrarSockets();
    const segundo = await new Promise<Record<string, unknown> | null>((hecho) => {
      const t = setTimeout(() => hecho(null), 8000);
      ws.alRecibir("hola", () => {
        clearTimeout(t);
        hecho({ ok: true });
      });
    });
    assert(segundo, "vuelve a entrar con otro pase");
    assertEquals(cantidad, 2, "pide un pase nuevo en cada reconexion");
    assert(pedidos[0] !== pedidos[1], "el segundo pase es distinto del primero");
    assertEquals(m.direcciones.length, 2);
    for (const d of m.direcciones) assert(!d.includes(m.sesion), "ninguna direccion lleva la sesion");
  } finally {
    ws.cerrar();
    await m.parar();
  }
});

Deno.test("websocket: si pedir el pase falla, el cliente reintenta", async () => {
  const m = await montar();
  let intentos = 0;
  const ws = crearClienteWebSocket({
    url: m.url,
    pase: () => {
      intentos++;
      if (intentos === 1) return Promise.reject(new Error("el servidor del pase no responde"));
      const creado = m.almacen.crear(m.claims);
      return Promise.resolve(creado?.pase ?? "");
    },
  });
  const holas = escucharHolas(ws);
  try {
    const dentro = await holas.primero();
    assert(dentro, "reintenta hasta entrar");
    assertEquals(intentos, 2, "lo reintenta (con la espera creciente que ya tenia)");
  } finally {
    ws.cerrar();
    await m.parar();
  }
});

Deno.test("websocket: con «soloPase», una credencial en la direccion no entra", async () => {
  const m = await montar();
  try {
    const cerrados: { codigo?: number; motivo?: string }[] = [];
    const falso = {
      enviar: () => {},
      cerrar: (codigo?: number, motivo?: string) => cerrados.push({ ...(codigo === undefined ? {} : { codigo }), ...(motivo === undefined ? {} : { motivo }) }),
    };
    assertEquals(await m.sala.entrar(falso, m.sesion), null, "el token en la direccion no entra");
    assertEquals(cerrados[0]?.codigo, 4401);
  } finally {
    await m.parar();
  }
});
