/**
 * Reacciones (el plugin `com-reacciones`): el catálogo de tipos de la app, la reacción como conmutación, las varias
 * que admite la configuración, los conteos por tipo, los votantes paginados, el aviso hacia las notificaciones y la
 * migración de la tabla vieja (una reacción por persona).
 * Docs: ../../docs/050-Plugins/090-Calificaciones-y-reacciones.md
 */
import { assertEquals, assertRejects } from "@std/assert";
import { sql } from "kysely";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { crearReacciones } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/server.ts";
import type { EventoReaccion } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/schemas.ts";
import { call } from "@Jeff-Aporta/DER/tests/_util.ts";

const opts = { sanitizeOps: false, sanitizeResources: false };

/** El catálogo de una app: los tipos (código + emoji) y cuántas reacciones admite cada persona. */
const CATALOGO = {
  app1: {
    tipos: [
      { codigo: "like", emoji: "👍", nombre: "Me gusta", orden: 0 },
      { codigo: "celebrar", emoji: "🎉", nombre: "Celebrar", orden: 1 },
    ],
    maxPorUsuario: 2,
  },
};

Deno.test("reacciones: el catálogo de la app dice los tipos y cuántos admite cada persona", opts, async () => {
  const db = sqliteDatabase();
  const r = crearReacciones({ db, cfg: { catalogo: CATALOGO } });
  await r.seed?.();
  const cat = await r.catalogo("app1");
  assertEquals(cat.iapp, "app1");
  assertEquals(cat.maxPorUsuario, 2, "la app admite dos reacciones por persona");
  assertEquals(cat.tipos.map((t) => t.codigo), ["like", "celebrar"], "los tipos del catálogo, en su orden");
  assertEquals(cat.tipos[0]?.emoji, "👍", "el emoji sale del catálogo");
  assertEquals((await r.catalogo("otra")).tipos.length, 0, "una app sin catálogo no tiene tipos");
  assertEquals((await r.catalogo("otra")).maxPorUsuario, 1, "y admite una reacción (el defecto)");
  await db.destroy();
});

Deno.test("reacciones: conmutar (la misma la quita), cambiar y dejar varias según la configuración", opts, async () => {
  const db = sqliteDatabase();
  const r = crearReacciones({ db, cfg: { catalogo: CATALOGO } });
  await r.seed?.();
  const puesta = await r.reaccionar("ana", { tdespacio: "noticia", iref: "1", reaccion: "like" }, "app1");
  assertEquals(puesta.accion, "puesta");
  assertEquals(puesta.emoji, "👍", "el emoji sale del catálogo");
  assertEquals(puesta.mias, ["like"]);
  const conmutada = await r.reaccionar("ana", { tdespacio: "noticia", iref: "1", reaccion: "like" }, "app1");
  assertEquals(conmutada.accion, "retirada", "reaccionar lo mismo lo quita");
  assertEquals(conmutada.mias, []);
  await r.reaccionar("ana", { tdespacio: "noticia", iref: "1", reaccion: "like" }, "app1");
  await r.reaccionar("ana", { tdespacio: "noticia", iref: "1", reaccion: "celebrar" }, "app1");
  assertEquals((await r.resumen("noticia", ["1"], "ana"))["1"]?.mias, ["celebrar", "like"], "la app admite dos reacciones por persona");
  const cambiada = await r.cambiar("ana", { tdespacio: "noticia", iref: "1", reaccion: "celebrar" }, "app1");
  assertEquals(cambiada.accion, "cambiada");
  assertEquals(cambiada.mias, ["celebrar"], "cambiar deja exactamente la que se pide");
  assertEquals((await r.resumen("noticia", ["1"], "ana"))["1"]?.total, 1);
  await db.destroy();
});

Deno.test("reacciones: con una sola por persona, la segunda cambia la primera", opts, async () => {
  const db = sqliteDatabase();
  const r = crearReacciones({ db, cfg: {} });
  await r.seed?.();
  await r.reaccionar("ana", { tdespacio: "noticia", iref: "1", reaccion: "like" });
  const cambio = await r.reaccionar("ana", { tdespacio: "noticia", iref: "1", reaccion: "otro" });
  assertEquals(cambio.accion, "cambiada");
  assertEquals(cambio.anterior, "like");
  assertEquals((await r.resumen("noticia", ["1"], "ana"))["1"]?.total, 1, "no suma otra: la cambia");
  await db.destroy();
});

Deno.test("reacciones: un tipo fuera del catálogo se rechaza si la app no lo admite", opts, async () => {
  const db = sqliteDatabase();
  const r = crearReacciones({ db, cfg: { catalogo: CATALOGO, permitirCodigoLibre: false } });
  await r.seed?.();
  await assertRejects(() => r.reaccionar("ana", { tdespacio: "noticia", iref: "1", reaccion: "inventado" }, "app1"), "el catálogo manda");
  await r.reaccionar("ana", { tdespacio: "noticia", iref: "1", reaccion: "like" }, "app1");
  assertEquals((await r.resumen("noticia", ["1"], "ana"))["1"]?.total, 1);
  await db.destroy();
});

Deno.test("reacciones: los conteos por tipo y los votantes paginados (no son anónimos)", opts, async () => {
  const db = sqliteDatabase();
  const r = crearReacciones({ db, cfg: { catalogo: CATALOGO } });
  await r.seed?.();
  await r.reaccionar("ana", { tdespacio: "noticia", iref: "1", reaccion: "like" }, "app1");
  await r.reaccionar("beto", { tdespacio: "noticia", iref: "1", reaccion: "like" }, "app1");
  await r.reaccionar("caro", { tdespacio: "noticia", iref: "1", reaccion: "celebrar" }, "app1");
  await r.reaccionar("ana", { tdespacio: "noticia", iref: "2", reaccion: "like" }, "app1");
  const res = await r.resumen("noticia", ["1", "2", "3"], "ana");
  assertEquals(res["1"], { total: 3, porTipo: { like: 2, celebrar: 1 }, mias: ["like"] }, "los conteos por tipo y las de la sesión");
  assertEquals(res["2"]?.total, 1);
  assertEquals(res["3"], { total: 0, porTipo: {}, mias: [] }, "las que no tienen reacciones también vienen");
  const v = await r.votantes("noticia", "1", { pageSize: 2 });
  assertEquals(v.total, 3);
  assertEquals(v.filas.length, 2, "paginado");
  assertEquals((await r.votantes("noticia", "1", { reaccion: "like" })).filas.map((f) => f.iusuario), ["ana", "beto"], "filtrar por tipo");
  await db.destroy();
});

Deno.test("reacciones: la reacción avisa hacia las notificaciones (services.alReaccionar)", opts, async () => {
  const db = sqliteDatabase();
  const eventos: EventoReaccion[] = [];
  const r = crearReacciones({ db, cfg: { catalogo: CATALOGO }, services: { alReaccionar: (e: EventoReaccion) => { eventos.push(e); } } });
  await r.seed?.();
  await r.reaccionar("ana", { tdespacio: "noticia", iref: "1", reaccion: "like" }, "app1");
  assertEquals(eventos.length, 1, "la reacción avisa");
  assertEquals(eventos[0]?.tipo, "puesta");
  assertEquals(eventos[0]?.reaccion, "like");
  assertEquals(eventos[0]?.emoji, "👍");
  assertEquals(eventos[0]?.iref, "1");
  assertEquals(eventos[0]?.iapp, "app1");
  await r.reaccionar("ana", { tdespacio: "noticia", iref: "1", reaccion: "like" }, "app1");
  assertEquals(eventos[1]?.tipo, "retirada", "también avisa la retirada");
  await db.destroy();
});

Deno.test("reacciones: la tabla vieja (una reacción por persona) se migra y conserva las filas", opts, async () => {
  const db = sqliteDatabase();
  await sql`create table com_reacciones (tdespacio text not null, iref text not null, iusuario text not null, reaccion text not null, primary key (tdespacio, iref, iusuario))`.execute(db.kysely);
  await sql`insert into com_reacciones (tdespacio, iref, iusuario, reaccion) values ('noticia', '1', 'ana', 'like')`.execute(db.kysely);
  const r = crearReacciones({ db, cfg: { maxPorUsuario: 2 } });
  await r.seed?.();
  assertEquals((await r.resumen("noticia", ["1"], "ana"))["1"], { total: 1, porTipo: { like: 1 }, mias: ["like"] }, "la fila vieja sigue ahí");
  await r.reaccionar("ana", { tdespacio: "noticia", iref: "1", reaccion: "celebrar" });
  assertEquals((await r.resumen("noticia", ["1"], "ana"))["1"]?.total, 2, "y ahora la persona puede dejar varias");
  await db.destroy();
});

Deno.test("reacciones: por HTTP, la reacción es de la sesión y el catálogo sale de la app", opts, async () => {
  registry.secure(null);
  const db = sqliteDatabase();
  const r = crearReacciones({ db, cfg: { catalogo: CATALOGO } });
  const router = createRouter([], { basePath: "/api", plugins: [r] });
  registry.secure({ extract: (req: Request) => {
    const usuario = req.headers.get("x-usuario");
    return usuario ? { id: usuario, claims: {} } : null;
  } });
  await router.seed();
  const post = await call(router, "POST", "reacciones/reaccionar", {
    body: { tdespacio: "noticia", iref: "1", reaccion: "like" },
    headers: { "x-usuario": "ana", "x-app": "app1" },
  });
  assertEquals(post.status, 200, JSON.stringify(post.data));
  assertEquals((post.data as { accion: string }).accion, "puesta");
  const resumen = await call(router, "GET", "reacciones/resumen?tdespacio=noticia&irefs=1", { headers: { "x-usuario": "ana" } });
  assertEquals((resumen.data as Record<string, { mias: string[] }>)["1"]?.mias, ["like"], "la reacción es de la sesión");
  const catalogo = await call(router, "GET", "reacciones/catalogo?iapp=app1", { headers: { "x-usuario": "ana" } });
  assertEquals((catalogo.data as { tipos: { codigo: string }[] }).tipos.map((t) => t.codigo), ["like", "celebrar"]);
  registry.secure(null);
  await db.destroy();
});
