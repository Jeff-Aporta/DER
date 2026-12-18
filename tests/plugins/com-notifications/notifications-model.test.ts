/**
 * El modelo tipo Facebook de las notificaciones: los actores agrupados ("Ana y 3 más"), el verbo y el objeto (con su
 * enlace profundo), los estados vista/leída/archivada, el contador de no leídas, las preferencias por tipo y canal, el
 * silencio de un objeto, el digest y la expiración.
 */
import { assertEquals } from "@std/assert";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import type { Aviso, DigestNotices, PageNotices, PreferenceNotice } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-notifications/index.ts";
import { createNotifications } from "@Jeff-Aporta/DER/src/03-plugins/03-communication/com-notifications/index.ts";
import { call } from "@Jeff-Aporta/DER/tests/_util.ts";

/** Sesión sin JWT: la cabecera `x-usuario` dice quién es. */
function sessionOf(req: Request): { id: string; claims: Record<string, unknown> } | null {
  const usuario = req.headers.get("x-usuario");
  if (!usuario) return null;
  return { id: usuario, claims: { roles: [], grupos: [] } };
}

/** API con el plugin de notificaciones: la campana y lo que entra en vivo. */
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

Deno.test("modelo: los actores se agrupan con su resumen («Ana y 3 más») y el verbo con el objeto", async () => {
  const { notif, cerrar: close } = await mount();
  const [n] = await notif.notificar({
    destinatarios: ["ana"],
    titulo: "Os licensurearon",
    verbo: "comentó",
    tdespacio: "foto",
    iref: "f7",
    actores: [
      { iusuario: "ana", nombre: "Ana", avatar: null },
      { iusuario: "beto", nombre: "Beto", avatar: null },
      { iusuario: "cami", nombre: "Cami", avatar: null },
      { iusuario: "dani", nombre: "Dani", avatar: null },
    ],
  });
  assertEquals(n?.resumen, "Ana y 3 más", "el resumen cuenta los que faltan");
  assertEquals(n?.verbo, "comentó");
  assertEquals(n?.tdespacio, "foto");
  assertEquals(n?.iref, "f7");
  assertEquals(n?.enlace, "/foto/f7", "sin enlace, el deep link sale del objeto");
  await close();
});

Deno.test("modelo: el estado del usuario es vista, leída o archivada, y lo archivado no cuenta", async () => {
  const { router, notif, cerrar: close } = await mount();
  const a = await notif.crearAviso({ iusuario: "ana", titulo: "A" });
  const b = await notif.crearAviso({ iusuario: "ana", titulo: "B" });
  const view = await call(router, "POST", "notificaciones/avisos/estado", {
    body: { ids: [a.id], accion: "ver" },
    headers: like("ana"),
  });
  assertEquals((view.data as { marcadas: number }).marcadas, 1);
  const leida = await call(router, "POST", "notificaciones/avisos/estado", {
    body: { ids: [b.id], accion: "leer" },
    headers: like("ana"),
  });
  assertEquals((leida.data as { marcadas: number }).marcadas, 1);
  const page = (await call(router, "GET", "notificaciones/avisos", { headers: like("ana") })).data as PageNotices;
  assertEquals(page.noLeidas, 1, "sólo queda sin leer la que se vio");
  const archivada = await call(router, "POST", "notificaciones/avisos/estado", {
    body: { ids: [a.id], accion: "archivar" },
    headers: like("ana"),
  });
  assertEquals((archivada.data as { marcadas: number }).marcadas, 1);
  const despues = (await call(router, "GET", "notificaciones/avisos", { headers: like("ana") })).data as PageNotices;
  assertEquals(despues.items.map((x) => x.titulo), ["B"], "lo archivado no sale en la campana");
  assertEquals(despues.noLeidas, 0, "lo archivado tampoco cuenta");
  await close();
});

Deno.test("modelo: las preferencias son por tipo y por canal (lo que se apaga no llega en vivo)", async () => {
  const { notif, enVivo: enAlive, cerrar: close } = await mount();
  await notif.guardarPreferencia("ana", "inapp", { tipos: ["reaccion"], bactivo: true });
  const pref = (await notif.preferencias("ana")).items.find((p) => p.canal === "inapp") as PreferenceNotice;
  assertEquals(pref.tipos, ["reaccion"], "la lista son los tipos que el usuario quiere");
  await notif.crearAviso({ iusuario: "ana", titulo: "Un comentario", tipo: "comentario" });
  await notif.crearAviso({ iusuario: "ana", titulo: "Una reacción", tipo: "reaccion" });
  assertEquals(enAlive.map((a) => a.titulo), ["Una reacción"], "sólo avisa en vivo el tipo que el usuario quiere");
  await close();
});

Deno.test("modelo: silenciar un objeto deja de llegar, aunque el aviso quede guardado", async () => {
  const { router, notif, enVivo: enAlive, cerrar: close } = await mount();
  await notif.silenciar("ana", { tdespacio: "foto", iref: "f7" });
  assertEquals((await notif.silencios("ana")).length, 1);
  await notif.crearAviso({ iusuario: "ana", titulo: "De la foto", tdespacio: "foto", iref: "f7" });
  await notif.crearAviso({ iusuario: "ana", titulo: "De otra foto", tdespacio: "foto", iref: "f8" });
  assertEquals(enAlive.map((a) => a.titulo), ["De otra foto"], "lo silenciado no se avisa en vivo");
  const page = (await call(router, "GET", "notificaciones/avisos", { headers: like("ana") })).data as PageNotices;
  assertEquals(page.items.map((x) => x.titulo), ["De otra foto"], "lo silenciado no sale en la campana");
  await notif.quitarSilencio("ana", { tdespacio: "foto", iref: "f7" });
  assertEquals((await notif.silencios("ana")).length, 0);
  await close();
});

Deno.test("modelo: el digest agrupa lo acumulado por tipo y origen", async () => {
  const { notif, cerrar: close } = await mount();
  await notif.crearAviso({ iusuario: "ana", titulo: "C1", tipo: "comentario", origen: "mensaje" });
  await notif.crearAviso({ iusuario: "ana", titulo: "C2", tipo: "comentario", origen: "mensaje" });
  await notif.crearAviso({ iusuario: "ana", titulo: "P1", tipo: "post", origen: "sistema" });
  const d = await notif.digestAvisos("ana") as DigestNotices;
  assertEquals(d.total, 3);
  assertEquals(d.grupos.length, 2);
  const group = d.grupos.find((g) => g.tipo === "comentario");
  assertEquals(group?.total, 2);
  assertEquals(group?.items.length, 2);
  assertEquals(d.noLeidas, 3);
  await close();
});

Deno.test("modelo: lo caducado no se ve, no cuenta y se purga", async () => {
  const { router, notif, cerrar: close } = await mount();
  await notif.crearAviso({ iusuario: "ana", titulo: "Viejo", expiraEn: "2020-01-01T00:00:00.000Z" });
  await notif.crearAviso({ iusuario: "ana", titulo: "Nuevo" });
  const page = (await call(router, "GET", "notificaciones/avisos", { headers: like("ana") })).data as PageNotices;
  assertEquals(page.items.map((x) => x.titulo), ["Nuevo"], "lo caducado no sale");
  assertEquals(page.noLeidas, 1, "lo caducado no cuenta");
  const purge = (await call(router, "POST", "notificaciones/purgar", { headers: like("ana") })).data as { avisos: number };
  assertEquals(purge.avisos, 1);
  await close();
});
