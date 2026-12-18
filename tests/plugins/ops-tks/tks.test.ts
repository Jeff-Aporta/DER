/**
 * Tiquetes (tks), mensajes, calificaciones y reacciones juntos sobre el router real: el tk unificado (tablero + tiquete
 * de negocio), numeración autoincremental, defaults del servidor, regla de cierre, baja lógica, visibilidad por
 * asignación, catálogo de tipos por empresa, historial, índice del hilo (x.y.z), historial de versiones de mensajes,
 * calificación sin borrado y reacción cambiable.
 */
import { assert, assertEquals } from "@std/assert";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { ratingsServer } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-ratings/index.ts";
import { messagesServer } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-messages/index.ts";
import { reactionsServer } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-reactions/index.ts";
import { tksServer } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/ops-tks/index.ts";
import type { Rating } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-ratings/index.ts";
import type { Message, MessageNode } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-messages/index.ts";
import type { Tk } from "@Jeff-Aporta/DER/src/03-plugins/05-operations-and-payments/ops-tks/index.ts";
import { call } from "@Jeff-Aporta/DER/tests/_util.ts";

/** Sesión sin JWT: la cabecera `x-usuario` dice quién es y `x-roles`/`x-grupos` qué roles y grupos tiene. */
function sessionOf(req: Request): { id: string; claims: Record<string, unknown> } | null {
  const usuario = req.headers.get("x-usuario");
  if (!usuario) return null;
  const roles = (req.headers.get("x-roles") ?? "").split(",").filter(Boolean);
  const groups = (req.headers.get("x-grupos") ?? "").split(",").filter(Boolean);
  return { id: usuario, claims: { roles, grupos: groups } };
}

/** API con los cuatro plugins sobre SQLite en memoria. */
async function mount() {
  registry.secure(null);
  const db = sqliteDatabase();
  const tks = createServer(tksServer, { db, cfg: { estadosCierran: ["FINALIZADO"] } });
  const messages = createServer(messagesServer, { db, cfg: {} });
  const ratings = createServer(ratingsServer, { db, cfg: {} });
  const reactions = createServer(reactionsServer, { db, cfg: {} });
  const router = createRouter([], { basePath: "/api", plugins: [tks, messages, ratings, reactions] });
  registry.secure({ extract: sessionOf });
  await router.seed();
  const close = async () => {
    registry.secure(null);
    await db.destroy();
  };
  return { router, cerrar: close };
}

const like = (usuario: string, extra: Record<string, string> = {}) => ({ "x-usuario": usuario, ...extra });

Deno.test("tks: alta con numeracion autoincremental y los defaults del servidor", async () => {
  const { router, cerrar: close } = await mount();
  const r = await call(router, "POST", "tk", { body: { contenido: "#1 Arreglar el login", titulo: "El login no guarda" }, headers: like("ana") });
  assertEquals(r.status, 201, JSON.stringify(r.data));
  const tk = r.data as Tk;
  assertEquals(tk.id, "000001", "la numeracion es base 36 con relleno a 6 digitos (y es la llave)");
  assertEquals(tk.estado, "POR_HACER");
  assertEquals(tk.tipo, "GENERAL", "el tipo por defecto es el general (sin catalogo de negocio)");
  assertEquals(tk.iusuario, "ana");
  assertEquals(tk.bactivo, true);
  assertEquals(tk.bfinalizado, false);
  assert(tk.fhcre, "debe poner la fecha de alta");
  const r2 = await call(router, "POST", "tk", { body: { contenido: "#2 otro" }, headers: like("beto") });
  assertEquals((r2.data as Tk).id, "000002");
  await close();
});

Deno.test("tks: la numeracion es base 36 con relleno a 6 digitos (despues del 9 aparecen letras)", async () => {
  const { router, cerrar: close } = await mount();
  let last = "";
  for (let i = 0; i < 11; i++) {
    const r = await call(router, "POST", "tk", { body: { contenido: "#" + i }, headers: like("ana") });
    last = (r.data as Tk).id ?? "";
  }
  assertEquals(last, "00000B", "el 11 se quema como 'B' en base 36, en mayusculas");
  const list = await call(router, "GET", "tks/s", { headers: like("ana") });
  const numbers = (list.data as Tk[]).map((t) => t.id);
  assertEquals(numbers.includes("00000A"), true, "el 10 es 'A'");
  assertEquals(numbers.includes("000001"), true);
  await close();
});

Deno.test("tks: la regla de cierre marca bfinalizado y manda sobre el manual", async () => {
  const { router, cerrar: close } = await mount();
  const signup = await call(router, "POST", "tk", { body: { contenido: "#1" }, headers: like("ana") });
  const id = (signup.data as Tk).id;
  const end = await call(router, "PUT", `tk/${id}`, { body: { estado: "FINALIZADO" }, headers: like("ana") });
  assertEquals((end.data as Tk).bfinalizado, true);
  const other = await call(router, "PUT", `tk/${id}`, { body: { estado: "EN_PROCESO" }, headers: like("ana") });
  assertEquals((other.data as Tk).bfinalizado, false);
  const manual = await call(router, "PUT", `tk/${id}`, { body: { bfinalizado: true }, headers: like("ana") });
  assertEquals((manual.data as Tk).bfinalizado, false, "con regla declarada manda el estado, no el manual");
  await close();
});

Deno.test("tks: la baja es logica (archiva, no borra)", async () => {
  const { router, cerrar: close } = await mount();
  const signup = await call(router, "POST", "tk", { body: { contenido: "#1" }, headers: like("ana") });
  const id = (signup.data as Tk).id;
  const of = await call(router, "DELETE", `tk/${id}`, { headers: like("ana") });
  assertEquals(of.status, 200);
  assertEquals((of.data as Tk).bactivo, false);
  const sigue = await call(router, "GET", `tk/${id}`, { headers: like("ana") });
  assertEquals(sigue.status, 200, "la fila se conserva");
  assertEquals((sigue.data as Tk).bactivo, false);
  await close();
});

Deno.test("tks: mis ve por usuario, rol, grupo y comodin, y pagina", async () => {
  const { router, cerrar: close } = await mount();
  const ids: string[] = [];
  for (const [n, assigned] of [["uno", undefined], ["dos", { usuarios: ["beto"], roles: [], grupos: [] }], ["tres", { usuarios: [], roles: ["tecnico"], grupos: [] }], ["cuatro", { usuarios: [], roles: [], grupos: ["soporte"] }], ["cinco", { usuarios: [], roles: [], grupos: ["*"] }]] as [string, unknown][]) {
    const r = await call(router, "POST", "tk", { body: { contenido: "#" + n, titulo: n, ...(assigned ? { jasignados: assigned } : {}) }, headers: like("ana") });
    ids.push((r.data as Tk).id);
  }
  const r = await call(router, "GET", "tks/s/mis", { headers: like("carlos", { "x-roles": "tecnico", "x-grupos": "soporte" }) });
  const vistos = ((r.data as { tks: Tk[]; total: number }).tks).map((t) => t.id).sort();
  assertEquals(vistos, [ids[2], ids[3], ids[4]].sort(), "ve por rol, por grupo y el comodin; no ve los de otro usuario");
  assertEquals((r.data as { tks: Tk[]; total: number }).total, 3, "el total es de los visibles, no de la tabla");
  const own = await call(router, "GET", "tks/s/mis", { headers: like("ana") });
  assertEquals((own.data as { tks: Tk[] }).tks.map((t) => t.id).sort(), [...ids].sort(), "quien lo creo lo ve siempre");
  const pag = await call(router, "GET", "tks/s/mis?page=1&pageSize=2", { headers: like("carlos", { "x-roles": "tecnico", "x-grupos": "soporte" }) });
  assertEquals((pag.data as { tks: Tk[]; total: number }).tks.length, 2);
  assertEquals((pag.data as { tks: Tk[]; total: number }).total, 3, "el total no depende de la pagina");
  await close();
});

Deno.test("tks: el catalogo de tipos es declarativo y valida los datos del tipo", async () => {
  const { router, cerrar: close } = await mount();
  const def = await call(router, "PUT", "tks/s/catalogo/RESERVA", { body: { nombre: "Reserva", campos: [{ clave: "habitacion", etiqueta: "Habitacion", tipo: "texto", requerido: true }] }, headers: like("ana") });
  assertEquals(def.status, 200, JSON.stringify(def.data));
  const cat = await call(router, "GET", "tks/s/catalogo", { headers: like("ana") });
  const tipos = (cat.data as { tipo: string }[]).map((t) => t.tipo);
  assert(tipos.includes("RESERVA"), "el tipo declarado aparece en el catalogo");
  const missing = await call(router, "POST", "tk", { body: { tipo: "RESERVA", titulo: "R", datos: {} }, headers: like("ana") });
  assertEquals(missing.status, 400, "falta el campo requerido del tipo");
  const ok = await call(router, "POST", "tk", { body: { tipo: "RESERVA", titulo: "R", datos: { habitacion: "12" } }, headers: like("ana") });
  assertEquals(ok.status, 201, JSON.stringify(ok.data));
  await close();
});

Deno.test("tks: el historial guarda el alta, el estado y los comentarios", async () => {
  const { router, cerrar: close } = await mount();
  const signup = await call(router, "POST", "tk", { body: { contenido: "#1", titulo: "Algo" }, headers: like("ana") });
  const id = (signup.data as Tk).id;
  await call(router, "POST", `tk/${id}/estado`, { body: { estado: "EN_PROCESO" }, headers: like("ana") });
  const com = await call(router, "POST", `tk/${id}/comentario`, { body: { texto: "va" }, headers: like("ana") });
  assertEquals(com.status, 200, JSON.stringify(com.data));
  const hist = await call(router, "GET", `tk/${id}/historial`, { headers: like("ana") });
  const classes = ((hist.data as { eventos: { clase: string }[] }).eventos).map((e) => e.clase);
  assert(classes.includes("creado"), JSON.stringify(classes));
  assert(classes.includes("estado"), JSON.stringify(classes));
  assert(classes.includes("comentario"), JSON.stringify(classes));
  await close();
});

Deno.test("mensajes: el índice del hilo es x, x.y, x.y.z… y el árbol sale bien", async () => {
  const { router, cerrar: close } = await mount();
  const uno = await call(router, "POST", "mensajes/publicar", { body: { tdespacio: "tks", iref: "42", contenido: "primero" }, headers: like("ana") });
  assertEquals(uno.status, 200, JSON.stringify(uno.data));
  assertEquals((uno.data as Message).imensaje, "0");
  const dos = await call(router, "POST", "mensajes/publicar", { body: { tdespacio: "tks", iref: "42", contenido: "segundo" }, headers: like("beto") });
  assertEquals((dos.data as Message).imensaje, "1");
  const res1 = await call(router, "POST", "mensajes/publicar", { body: { tdespacio: "tks", iref: "42", contenido: "respuesta", indexcita: "1" }, headers: like("carla") });
  assertEquals((res1.data as Message).imensaje, "1.0");
  assertEquals((res1.data as Message).indexcita, "1");
  const res2 = await call(router, "POST", "mensajes/publicar", { body: { tdespacio: "tks", iref: "42", contenido: "otra", indexcita: "1" }, headers: like("carla") });
  assertEquals((res2.data as Message).imensaje, "1.1");
  const res3 = await call(router, "POST", "mensajes/publicar", { body: { tdespacio: "tks", iref: "42", contenido: "anidada", indexcita: "1.0" }, headers: like("ana") });
  assertEquals((res3.data as Message).imensaje, "1.0.0");
  const thread = await call(router, "GET", "mensajes/hilo?tdespacio=tks&iref=42", { headers: like("ana") });
  const raices = thread.data as MessageNode[];
  assertEquals(raices.length, 2);
  assertEquals(raices[1]?.hijos.length, 2);
  assertEquals(raices[1]?.hijos[0]?.hijos[0]?.imensaje, "1.0.0");
  await close();
});

Deno.test("mensajes: editar agrega una versión y nada se pierde", async () => {
  const { router, cerrar: close } = await mount();
  const uno = await call(router, "POST", "mensajes/publicar", { body: { tdespacio: "tks", iref: "42", contenido: "primero" }, headers: like("ana") });
  const m = uno.data as Message;
  const ed = await call(router, "PUT", "mensaje/tks/42/0/editar", { body: { contenido: "corregido" }, headers: like("ana") });
  assertEquals(ed.status, 200, JSON.stringify(ed.data));
  const history = (ed.data as Message).jcontenido ?? [];
  assertEquals(history.length, 2);
  assertEquals(history[0]?.contenido, "primero");
  assertEquals(history[1]?.contenido, "corregido");
  assertEquals(m.imensaje, "0");
  await close();
});

Deno.test("mensajes: qtotalrespuestas cuenta las respuestas anidadas", async () => {
  const { router, cerrar: close } = await mount();
  await call(router, "POST", "mensajes/publicar", { body: { tdespacio: "tks", iref: "42", contenido: "padre" }, headers: like("ana") });
  await call(router, "POST", "mensajes/publicar", { body: { tdespacio: "tks", iref: "42", contenido: "hija", indexcita: "0" }, headers: like("ana") });
  await call(router, "POST", "mensajes/publicar", { body: { tdespacio: "tks", iref: "42", contenido: "neta", indexcita: "0.0" }, headers: like("ana") });
  const list = await call(router, "GET", "mensajes?q=" + encodeURIComponent(JSON.stringify({ where: { tdespacio: "tks", iref: "42" }, orderBy: "imensaje" })), { headers: like("ana") });
  const rows = list.data as Message[];
  assertEquals(rows[0]?.qtotalrespuestas, 2, "el padre tiene dos respuestas anidadas");
  assertEquals(rows[1]?.qtotalrespuestas, 1);
  assertEquals(rows[2]?.qtotalrespuestas, 0);
  await close();
});

Deno.test("calificaciones: una por usuario, se recalifica y no se borra", async () => {
  const { router, cerrar: close } = await mount();
  const uno = await call(router, "POST", "calificaciones/calificar", { body: { tdespacio: "tks", iref: "42", valor: 8 }, headers: like("ana") });
  assertEquals(uno.status, 200, JSON.stringify(uno.data));
  assertEquals((uno.data as Rating).valor, 8);
  assertEquals((uno.data as Rating).iusuario, "ana");
  const dos = await call(router, "POST", "calificaciones/calificar", { body: { tdespacio: "tks", iref: "42", valor: -3 }, headers: like("ana") });
  assertEquals((dos.data as Rating).valor, -3);
  const list = await call(router, "GET", "calificaciones", { headers: like("ana") });
  assertEquals((list.data as Rating[]).length, 1, "recalificar no crea otra fila");
  const of = await call(router, "DELETE", "calificacion/tks/42/ana", { headers: like("ana") });
  assertEquals(of.status, 400);
  const fuera = await call(router, "POST", "calificaciones/calificar", { body: { tdespacio: "tks", iref: "42", valor: 11 }, headers: like("ana") });
  assertEquals(fuera.status, 400);
  await close();
});

