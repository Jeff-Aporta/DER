/**
 * El plugin de mensajes por dentro: el autor y la fecha los puede fijar quien publica (un chat que llega de
 * otro sitio conserva su hora), las versiones se acumulan sin perder lo anterior, la baja es lógica y el hilo
 * es un árbol (x, x.y, x.y.z…).
 */
import { assert, assertEquals } from "@std/assert";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import type { Message, MessageNode } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-messages/index.ts";
import { messagesServer } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-messages/index.ts";
import { call } from "@Jeff-Aporta/DER/tests/_util.ts";

/** Sesión sin JWT: la cabecera `x-usuario` dice quién es. */
function sessionOf(req: Request): { id: string; claims: Record<string, unknown> } | null {
  const usuario = req.headers.get("x-usuario");
  if (!usuario) return null;
  return { id: usuario, claims: { roles: [], grupos: [] } };
}

/** API con el plugin de mensajes sobre SQLite en memoria. */
async function mount() {
  registry.secure(null);
  const db = sqliteDatabase();
  const messages = createServer(messagesServer, { db, cfg: {} });
  const router = createRouter([], { basePath: "/api", plugins: [messages] });
  registry.secure({ extract: sessionOf });
  await router.seed();
  const close = async () => {
    registry.secure(null);
    await db.destroy();
  };
  return { router, cerrar: close };
}

const like = (usuario: string) => ({ "x-usuario": usuario });

Deno.test("mensajes: publicar puede fijar el autor y la fecha de la versión", async () => {
  const { router, cerrar: close } = await mount();
  const r = await call(router, "POST", "mensajes/publicar", {
    body: {
      tdespacio: "telegram",
      iref: "-100123:7",
      contenido: "hola",
      iusuario: "tg:4242",
      fhcre: "2026-11-13T10:00:00.000Z",
    },
    headers: like("ana"),
  });
  assertEquals(r.status, 200, JSON.stringify(r.data));
  const m = r.data as Message;
  assertEquals(m.iusuario, "tg:4242", "el autor lo fija quien publica");
  assertEquals(m.imensaje, "0");
  assertEquals(m.jcontenido?.[0]?.fhcre, "2026-11-13T10:00:00.000Z", "la fecha original se conserva");
  await close();
});

Deno.test("mensajes: sin autor ni fecha, mandan la sesión y la hora de ahora", async () => {
  const { router, cerrar: close } = await mount();
  const antes = new Date().toISOString();
  const r = await call(router, "POST", "mensajes/publicar", {
    body: { tdespacio: "telegram", iref: "-100123:7", contenido: "hola" },
    headers: like("ana"),
  });
  const m = r.data as Message;
  assertEquals(m.iusuario, "ana", "sin autor explícito, es la sesión");
  assert((m.jcontenido?.[0]?.fhcre ?? "") >= antes, "sin fecha explícita, es la de ahora");
  await close();
});

Deno.test("mensajes: una fecha que no es ISO se rechaza", async () => {
  const { router, cerrar: close } = await mount();
  const r = await call(router, "POST", "mensajes/publicar", {
    body: { tdespacio: "telegram", iref: "-100123:7", contenido: "hola", fhcre: "ayer" },
    headers: like("ana"),
  });
  assertEquals(r.status, 400);
  await close();
});

Deno.test("mensajes: editar puede fijar la fecha de la versión nueva y no pierde lo anterior", async () => {
  const { router, cerrar: close } = await mount();
  const uno = await call(router, "POST", "mensajes/publicar", {
    body: { tdespacio: "telegram", iref: "-100123:7", contenido: "pensando", fhcre: "2026-11-13T10:00:00.000Z" },
    headers: like("ana"),
  });
  const ed = await call(router, "PUT", "mensaje/telegram/-100123:7/0/editar", {
    body: { contenido: "respondido", fhcre: "2026-11-13T10:00:05.000Z" },
    headers: like("ana"),
  });
  assertEquals(ed.status, 200, JSON.stringify(ed.data));
  const history = (ed.data as Message).jcontenido ?? [];
  assertEquals(history.length, 2);
  assertEquals(history[0]?.contenido, "pensando");
  assertEquals(history[0]?.fhcre, "2026-11-13T10:00:00.000Z");
  assertEquals(history[1]?.contenido, "respondido");
  assertEquals(history[1]?.fhcre, "2026-11-13T10:00:05.000Z");
  assertEquals((uno.data as Message).imensaje, "0");
  await close();
});

Deno.test("mensajes: la baja es lógica (la fila se conserva)", async () => {
  const { router, cerrar: close } = await mount();
  await call(router, "POST", "mensajes/publicar", {
    body: { tdespacio: "telegram", iref: "-100123:7", contenido: "hola" },
    headers: like("ana"),
  });
  const of = await call(router, "DELETE", "mensaje/telegram/-100123:7/0", { headers: like("ana") });
  assertEquals(of.status, 200, JSON.stringify(of.data));
  assertEquals((of.data as Message).bactivo, false);
  const sigue = await call(router, "GET", "mensaje/telegram/-100123:7/0", { headers: like("ana") });
  assertEquals(sigue.status, 200, "la fila se conserva");
  assertEquals((sigue.data as Message).bactivo, false);
  await close();
});

Deno.test("mensajes: el hilo es un árbol y las respuestas se anidan", async () => {
  const { router, cerrar: close } = await mount();
  await call(router, "POST", "mensajes/publicar", {
    body: { tdespacio: "telegram", iref: "-100123:7", contenido: "pregunta" },
    headers: like("ana"),
  });
  await call(router, "POST", "mensajes/publicar", {
    body: { tdespacio: "telegram", iref: "-100123:7", contenido: "respuesta", indexcita: "0" },
    headers: like("ana"),
  });
  const anidada = await call(router, "POST", "mensajes/publicar", {
    body: { tdespacio: "telegram", iref: "-100123:7", contenido: "otra", indexcita: "0.0" },
    headers: like("ana"),
  });
  assertEquals((anidada.data as Message).imensaje, "0.0.0");
  const thread = await call(router, "GET", "mensajes/hilo?tdespacio=telegram&iref=-100123:7", { headers: like("ana") });
  const raices = thread.data as MessageNode[];
  assertEquals(raices.length, 1);
  assertEquals(raices[0]?.hijos.length, 1);
  assertEquals(raices[0]?.hijos[0]?.hijos[0]?.imensaje, "0.0.0");
  await close();
});

Deno.test("mensajes: un adjunto se registra y se cuelga de la versión", async () => {
  const { router, cerrar: close } = await mount();
  const adj = await call(router, "POST", "adjuntos/registrar", {
    body: { nombre: "nota.ogg", mime: "audio/ogg", bytes: 1234, clave: "tg/file/1", jmeta: { duracion: 3 } },
    headers: like("ana"),
  });
  assertEquals(adj.status, 200, JSON.stringify(adj.data));
  const id = (adj.data as { iadjunto: string }).iadjunto;
  const pub = await call(router, "POST", "mensajes/publicar", {
    body: { tdespacio: "telegram", iref: "-100123:7", contenido: "nota de voz", adjuntos: [id] },
    headers: like("ana"),
  });
  assertEquals((pub.data as Message).jcontenido?.[0]?.adjuntos?.[0], id);
  await close();
});
