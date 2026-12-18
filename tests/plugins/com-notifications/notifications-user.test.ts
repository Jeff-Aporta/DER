/**
 * La campana de notificaciones por usuario (estilo Facebook): los avisos se guardan aunque el usuario no esté
 * conectado, se listan paginados por cursor (lo más reciente primero), se cuenta lo no leído, se marca leído,
 * cada usuario tiene sus preferencias por canal y lo nuevo se avisa en vivo (evento «notificacion»).
 */
import { assert, assertEquals } from "@std/assert";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import type { Aviso, PageNotices, PreferenceNotice, PreferencesNotice, SummaryNotices } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-notifications/index.ts";
import { createNotifications } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-notifications/index.ts";
import { call } from "@Jeff-Aporta/DER/tests/_util.ts";

/** Sesión sin JWT: la cabecera `x-usuario` dice quién es. */
function sessionOf(req: Request): { id: string; claims: Record<string, unknown> } | null {
  const usuario = req.headers.get("x-usuario");
  if (!usuario) return null;
  return { id: usuario, claims: { roles: [], grupos: [] } };
}

/** API con el plugin de notificaciones: la campana y los avisos que entran en vivo. */
async function mount(cfg: Record<string, unknown> = {}) {
  registry.secure(null);
  const db = sqliteDatabase();
  const enAlive: Aviso[] = [];
  const notif = createNotifications({
    db,
    cfg,
    services: { alAviso: (a: Aviso) => { enAlive.push(a); } },
  });
  const router = createRouter([], { basePath: "/api", plugins: [notif] });
  registry.secure({ extract: sessionOf });
  await router.seed();
  const close = async () => {
    registry.secure(null);
    await db.destroy();
  };
  return { router, notif, enVivo: enAlive, cerrar: close };
}

const like = (usuario: string) => ({ "x-usuario": usuario });

Deno.test("campana: el aviso se guarda y se lista lo más reciente primero", async () => {
  const { router, notif, cerrar: close } = await mount();
  await notif.crearAviso({ iusuario: "ana", titulo: "Primero", origen: "pago" });
  await notif.crearAviso({ iusuario: "ana", titulo: "Segundo", origen: "tiquete", enlace: "/tks/1?s=urgente" });
  const r = await call(router, "GET", "notificaciones/avisos", { headers: like("ana") });
  assertEquals(r.status, 200, JSON.stringify(r.data));
  const p = r.data as PageNotices;
  assertEquals(p.items.length, 2);
  assertEquals(p.items[0]?.titulo, "Segundo", "el más reciente primero");
  assertEquals(p.items[0]?.enlace, "/tks/1?s=urgente", "el enlace lo interpreta el front");
  assertEquals(p.items[0]?.origen, "tiquete");
  assertEquals(p.items[0]?.leida_en, null);
  assertEquals(p.items[0]?.creada_en.length, 24, "fecha ISO");
  assertEquals(p.noLeidas, 2, "la campana cuenta lo no leído");
  assertEquals(p.hayMas, false);
  assertEquals(p.cursor, null);
  await close();
});

Deno.test("campana: el cursor trae la página siguiente sin repetir ni perder", async () => {
  const { router, notif, cerrar: close } = await mount();
  for (let i = 1; i <= 5; i++) await notif.crearAviso({ iusuario: "ana", titulo: `Aviso ${i}` });
  const primera = (await call(router, "GET", "notificaciones/avisos?limite=2", { headers: like("ana") })).data as PageNotices;
  assertEquals(primera.items.map((a) => a.titulo), ["Aviso 5", "Aviso 4"]);
  assertEquals(primera.hayMas, true);
  assert(primera.cursor, "hay cursor para seguir");
  const segunda = (await call(router, "GET", `notificaciones/avisos?limite=2&cursor=${primera.cursor}`, { headers: like("ana") })).data as PageNotices;
  assertEquals(segunda.items.map((a) => a.titulo), ["Aviso 3", "Aviso 2"]);
  const tercera = (await call(router, "GET", `notificaciones/avisos?limite=2&cursor=${segunda.cursor}`, { headers: like("ana") })).data as PageNotices;
  assertEquals(tercera.items.map((a) => a.titulo), ["Aviso 1"]);
  assertEquals(tercera.hayMas, false);
  assertEquals(tercera.cursor, null);
  await close();
});

Deno.test("campana: el filtro de no leídas y el contador bajan al leer", async () => {
  const { router, notif, cerrar: close } = await mount();
  const a = await notif.crearAviso({ iusuario: "ana", titulo: "A" });
  const b = await notif.crearAviso({ iusuario: "ana", titulo: "B" });
  await notif.crearAviso({ iusuario: "ana", titulo: "C" });
  const account = await call(router, "GET", "notificaciones/avisos/contador", { headers: like("ana") });
  assertEquals((account.data as { noLeidas: number }).noLeidas, 3);
  const leidos = await call(router, "POST", "notificaciones/avisos/leer", { body: { ids: [a.id, b.id] }, headers: like("ana") });
  assertEquals((leidos.data as { marcadas: number }).marcadas, 2);
  const quedan = (await call(router, "GET", "notificaciones/avisos?noLeidas=1", { headers: like("ana") })).data as PageNotices;
  assertEquals(quedan.items.map((x) => x.titulo), ["C"], "el filtro trae sólo lo no leído");
  assertEquals(quedan.noLeidas, 1);
  const todas = await call(router, "POST", "notificaciones/avisos/leer-todas", { body: {}, headers: like("ana") });
  assertEquals((todas.data as { marcadas: number }).marcadas, 1);
  const cuenta2 = await call(router, "GET", "notificaciones/avisos/contador", { headers: like("ana") });
  assertEquals((cuenta2.data as { noLeidas: number }).noLeidas, 0);
  await close();
});

Deno.test("campana: cada uno ve lo suyo y nadie marca lo de otro", async () => {
  const { router, notif, cerrar: close } = await mount();
  const ofBeto = await notif.crearAviso({ iusuario: "beto", titulo: "De Beto" });
  await notif.crearAviso({ iusuario: "ana", titulo: "De Ana" });
  const ofAna = (await call(router, "GET", "notificaciones/avisos", { headers: like("ana") })).data as PageNotices;
  assertEquals(ofAna.items.map((a) => a.titulo), ["De Ana"], "Ana no ve los avisos de Beto");
  const mark = await call(router, "POST", "notificaciones/avisos/leer", { body: { ids: [ofBeto.id] }, headers: like("ana") });
  assertEquals((mark.data as { marcadas: number }).marcadas, 0, "nadie marca los de otro");
  assertEquals(await notif.contadorAvisos("beto"), 1, "el de Beto sigue sin leer");
  await close();
});

Deno.test("campana: las preferencias son por usuario y canal, y lo configurado manda si el usuario no guardó nada", async () => {
  const { router, cerrar: close } = await mount({ canales: ["inapp", "email"], preferencias: { email: { bactivo: false } } });
  const porDefault = (await call(router, "GET", "notificaciones/preferencias", { headers: like("ana") })).data as PreferencesNotice;
  assertEquals(porDefault.canales, ["inapp", "email"]);
  const email = porDefault.items.find((p) => p.canal === "email");
  assertEquals(email?.bactivo, false, "lo configurado por la app");
  assertEquals(email?.id, null, "viene de la configuración, no de una fila");
  const save = await call(router, "PUT", "notificaciones/preferencias/inapp", { body: { origenes: ["pago"] }, headers: like("ana") });
  assertEquals(save.status, 200, JSON.stringify(save.data));
  const row = save.data as PreferenceNotice;
  assertEquals(row.canal, "inapp");
  assertEquals(row.origenes, ["pago"]);
  assert(row.id, "ahora hay fila propia");
  const despues = (await call(router, "GET", "notificaciones/preferencias", { headers: like("ana") })).data as PreferencesNotice;
  assertEquals(despues.items.find((p) => p.canal === "inapp")?.origenes, ["pago"], "lo guardado manda");
  const ofBeto = (await call(router, "GET", "notificaciones/preferencias", { headers: like("beto") })).data as PreferencesNotice;
  assertEquals(ofBeto.items.find((p) => p.canal === "inapp")?.origenes, null, "las preferencias son de cada uno");
  const borrado = await call(router, "DELETE", "notificaciones/preferencias/inapp", { headers: like("ana") });
  assertEquals((borrado.data as { borradas: number }).borradas, 1);
  const final = (await call(router, "GET", "notificaciones/preferencias", { headers: like("ana") })).data as PreferencesNotice;
  assertEquals(final.items.find((p) => p.canal === "inapp")?.origenes, null, "vuelve a lo configurado");
  await close();
});

Deno.test("campana: lo silenciado no llega en vivo, pero el aviso queda guardado", async () => {
  const { router, notif, enVivo: enAlive, cerrar: close } = await mount();
  await notif.guardarPreferencia("ana", "inapp", { origenes: ["pago"] });
  await notif.crearAviso({ iusuario: "ana", titulo: "Pago", origen: "pago" });
  await notif.crearAviso({ iusuario: "ana", titulo: "Tiquete", origen: "tiquete" });
  assertEquals(enAlive.map((a) => a.titulo), ["Pago"], "sólo pasa en vivo lo que la campana permite");
  const guardados = (await call(router, "GET", "notificaciones/avisos", { headers: like("ana") })).data as PageNotices;
  assertEquals(guardados.items.length, 2, "los dos quedan guardados");
  await close();
});

Deno.test("campana: los avisos persisten sin conexión y al conectar llega el conteo y las perdidas", async () => {
  const { router, notif, cerrar: close } = await mount();
  await notif.crearAviso({ iusuario: "ana", titulo: "Mientras no estaba" });
  await notif.crearAviso({ iusuario: "ana", titulo: "Otra más" });
  await notif.crearAviso({ iusuario: "ana", titulo: "La tercera" });
  const summary = (await call(router, "GET", "notificaciones/avisos/resumen", { headers: like("ana") })).data as SummaryNotices;
  assertEquals(summary.noLeidas, 3);
  assertEquals(summary.perdidas.length, 3);
  assertEquals(summary.perdidas[0]?.titulo, "La tercera", "las perdidas van de la más reciente a la más vieja");
  const read = await notif.leerAvisos("ana", [summary.perdidas[0]!.id]);
  assertEquals(read.marcadas, 1);
  const resumen2 = (await call(router, "GET", "notificaciones/avisos/resumen", { headers: like("ana") })).data as SummaryNotices;
  assertEquals(resumen2.noLeidas, 2);
  assertEquals(resumen2.perdidas.length, 2);
  await close();
});

Deno.test("campana: el aviso nuevo se avisa en vivo (evento «notificacion»)", async () => {
  const { notif, enVivo: enAlive, cerrar: close } = await mount();
  await notif.crearAviso({ iusuario: "ana", titulo: "Hola", origen: "mensaje" });
  assertEquals(enAlive.length, 1);
  assertEquals(enAlive[0]?.titulo, "Hola");
  assertEquals(enAlive[0]?.iusuario, "ana");
  await close();
});

Deno.test("campana: sin `alAviso`, el aviso se publica en la sala como «notificacion»", async () => {
  registry.secure(null);
  const db = sqliteDatabase();
  const publicadas: { tipo: string; para?: string[] | "todos"; datos: Record<string, unknown> }[] = [];
  const notif = createNotifications({
    db,
    services: { sala: { publicar: (d: { tipo: string; para?: string[] | "todos"; datos: Record<string, unknown> }) => { publicadas.push(d); } } },
  });
  await notif.seed();
  await notif.crearAviso({ iusuario: "ana", titulo: "Hola" });
  assertEquals(publicadas.length, 1);
  assertEquals(publicadas[0]?.tipo, "notificacion");
  assertEquals(publicadas[0]?.para, ["ana"]);
  assertEquals((publicadas[0]?.datos as { evento: string }).evento, "nueva");
  await db.destroy();
});

Deno.test("campana: sin sesión no hay campana; el cursor inválido es un 400", async () => {
  const { router, cerrar: close } = await mount();
  const withoutSession = await call(router, "GET", "notificaciones/avisos");
  assert(withoutSession.status === 401 || withoutSession.status === 403, `sin sesión: ${withoutSession.status}`);
  const cursor = await call(router, "GET", "notificaciones/avisos?cursor=%%", { headers: like("ana") });
  assertEquals(cursor.status, 400);
  await close();
});

Deno.test("campana: crear por HTTP (lo usan los servicios internos) deja el aviso en la campana", async () => {
  const { router, cerrar: close } = await mount();
  const r = await call(router, "POST", "notificaciones/avisos", {
    body: { iusuario: "ana", titulo: "Tu pago quedó aprobado", origen: "pago", enlace: "/pagos/7?s=aprobado", datos: { monto: 100 } },
    headers: like("admin"),
  });
  assertEquals(r.status, 200, JSON.stringify(r.data));
  const creado = r.data as Aviso;
  assertEquals(creado.iusuario, "ana");
  assertEquals(creado.origen, "pago");
  assertEquals(creado.datos?.["monto"], 100);
  const list = (await call(router, "GET", "notificaciones/avisos", { headers: like("ana") })).data as PageNotices;
  assertEquals(list.items.map((a) => a.titulo), ["Tu pago quedó aprobado"]);
  await close();
});
