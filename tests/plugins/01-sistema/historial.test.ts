/**
 * El plugin de historial (`sis-historial`): quién hizo cada cosa, desde dónde y qué cambió.
 *
 * - Los datos de la persona se copian al guardar: cambiarle el nombre no cambia su historial.
 * - Una contraseña o una llave no aparece en ninguna columna, tampoco anidada ni dentro de un texto JSON.
 * - La lectura va por páginas, filtra por persona, empresa y fecha, y nunca sale del alcance de quien pregunta.
 */
import { assert, assertEquals, assertRejects } from "@std/assert";
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { contextoDesdePeticion, createRouter, createServer, denegarTodo, permitirTodo } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import type { ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { cambioDe, historialServer, seCalla } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-historial/index.ts";
import type { AccionHistorial, FilaHistorial, PaginaHistorial } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-historial/index.ts";

/** Sesión por cabecera `x-usuario`. */
const sesion = { sesion: (r: Request): SessionInfo | null => {
  const id = r.headers.get("x-usuario");
  return id ? { id } : null;
} };
const ANA = { id: "u1", nombre: "Ana Ruiz", apodo: "ana" };
const EDITAR: AccionHistorial = { accion: "usuarios.editar", actor: ANA, app: "crm", empresa: "gloria", entidad: "usuarios", entidadId: "7", antes: { nombre: "Beto", edad: 3 }, despues: { nombre: "Beto R", edad: 3 } };

/** Un API con el historial montado; `extra` son otros plugins. */
async function monta(opts: { cfg?: Record<string, unknown>; services?: Record<string, unknown>; permisos?: "todo" | "nada"; extra?: ServerPluginDef[] } = {}) {
  registry.secure(null);
  const db = sqliteDatabase();
  const historial = createServer(historialServer, { db, cfg: opts.cfg ?? {}, services: opts.services ?? {} });
  const otros = (opts.extra ?? []).map((d) => createServer(d, { db }));
  const router = createRouter([], { basePath: "/api", plugins: [...otros, historial], capacidades: { sesion, permisos: opts.permisos === "nada" ? denegarTodo() : permitirTodo(), contexto: contextoDesdePeticion({ app: { query: "ctxapp" }, empresa: { cabecera: "x-empresa" } }) } });
  await router.seed();
  const pide = async (query = "", cabeceras: Record<string, string> = { "x-usuario": "jefe" }): Promise<{ status: number; data: PaginaHistorial }> => {
    const res = await router.fetch(new Request(`http://t/api/historial${query}`, { headers: cabeceras }));
    return { status: res.status, data: await res.json() };
  };
  const registrar = (a: AccionHistorial, ctx?: unknown): Promise<string> => historial["registrar"](a, ctx);
  const cerrar = async (): Promise<void> => {
    registry.secure(null);
    await db.destroy();
  };
  return { db, router, pide, registrar, cerrar };
}

/** La única fila de una página. */
function unica(p: PaginaHistorial): FilaHistorial {
  assertEquals(p.filas.length, 1);
  return p.filas[0]!;
}

Deno.test("historial: guarda quién, dónde y solo lo que cambió", async () => {
  const t = await monta();
  try {
    await t.registrar(EDITAR);
    const f = unica((await t.pide()).data);
    assertEquals(f.actor, { id: "u1", nombre: "Ana Ruiz", apodo: "ana", telefono: null });
    assertEquals([f.accion, f.app, f.empresa, f.entidad, f.entidadId], ["usuarios.editar", "crm", "gloria", "usuarios", "7"]);
    assertEquals([f.antes, f.despues], [{ nombre: "Beto" }, { nombre: "Beto R" }]);
    assert(Math.abs(Date.now() - Date.parse(f.fecha)) < 60_000);
  } finally {
    await t.cerrar();
  }
});

Deno.test("historial: cambiar el nombre de alguien no cambia lo que ya hizo", async () => {
  const t = await monta();
  try {
    await t.registrar(EDITAR);
    await t.registrar({ ...EDITAR, accion: "usuarios.ver", actor: { ...ANA, nombre: "Ana Gómez" } });
    assertEquals(unica((await t.pide("?accion=usuarios.editar")).data).actor?.nombre, "Ana Ruiz");
    assertEquals((await t.pide("?persona=u1")).data.filas.length, 2);
  } finally {
    await t.cerrar();
  }
});

Deno.test("historial: un secreto no queda en ninguna columna, ni anidado, ni en camelCase, ni en un texto JSON", async () => {
  const t = await monta({ cfg: { nunca: ["nota_interna"], nuncaPorEntidad: { usuarios: ["nit"] } } });
  const S = "valor-que-no-debe-verse";
  try {
    await t.registrar({ ...EDITAR, antes: { password: `${S}1`, nit: S }, despues: { password: `${S}2`, accessToken: S, appSecret: S, metaAPIKey: S, notaInterna: S, meta: { lista: [{ token: S, ok: 1 }] }, jdata: JSON.stringify({ clave: S, color: "rojo" }) }, detalle: { cookie: S, motivo: "alta" } });
    const crudo = JSON.stringify(await t.db.kysely.selectFrom("sis_historial").selectAll().execute());
    assert(!crudo.includes(S), crudo);
    const f = unica((await t.pide()).data);
    assertEquals(f.despues, { meta: { lista: [{ ok: 1 }] }, jdata: { color: "rojo" } });
    assertEquals(f.detalle, { motivo: "alta" });
    for (const campo of ["password", "accessToken", "appSecret", "metaAPIKey", "notaInterna", "meta.lista.token", "jdata.clave", "nit"]) assert(f.omitidos.includes(campo), `se anota que se tocó ${campo}`);
  } finally {
    await t.cerrar();
  }
});

Deno.test("historial: un campo vetado en una entidad se guarda en las demás", () => {
  assertEquals([seCalla("nit", new Set(["nit"])), seCalla("nit", new Set())], [true, false]);
  assertEquals(cambioDe(null, { a: 1 }, new Set()), { antes: null, despues: { a: 1 }, omitidos: [] });
  assertEquals(cambioDe({ a: 1 }, null, new Set()), { antes: { a: 1 }, despues: null, omitidos: [] });
});

Deno.test("historial: páginas sin repetir ni saltar, aunque entren acciones nuevas a mitad", async () => {
  const t = await monta();
  try {
    for (let i = 0; i < 5; i++) await t.registrar({ ...EDITAR, entidadId: String(i) });
    const vistas: string[] = [];
    let p = (await t.pide("?limite=2")).data;
    vistas.push(...p.filas.map((f) => f.id));
    await t.registrar({ ...EDITAR, entidadId: "nueva" });
    while (p.siguiente) {
      p = (await t.pide(`?limite=2&cursor=${encodeURIComponent(p.siguiente)}`)).data;
      vistas.push(...p.filas.map((f) => f.id));
    }
    assertEquals([vistas.length, new Set(vistas).size], [5, 5]);
    assertEquals((await t.pide("?limite=999")).status, 400);
  } finally {
    await t.cerrar();
  }
});

Deno.test("historial: filtra por persona, empresa y fecha", async () => {
  const t = await monta();
  try {
    await t.registrar(EDITAR);
    await t.registrar({ ...EDITAR, actor: { id: "u2" }, empresa: "hotel" });
    assertEquals(unica((await t.pide("?persona=u2")).data).empresa, "hotel");
    assertEquals(unica((await t.pide("?empresa=gloria")).data).actor?.id, "u1");
    const manana = new Date(Date.now() + 86_400_000).toISOString();
    assertEquals((await t.pide(`?desde=${manana}`)).data.filas.length, 0);
    assertEquals((await t.pide(`?hasta=${manana}`)).data.filas.length, 2);
    assertEquals((await t.pide("?desde=ayer")).status, 400);
    assertEquals((await t.pide("?otro=1")).status, 400);
  } finally {
    await t.cerrar();
  }
});

Deno.test("historial: nadie ve fuera de su alcance, aunque lo pida", async () => {
  const t = await monta({ services: { alcance: (s: SessionInfo) => ({ empresas: s.id === "jefe" ? null : s.id === "nadie" ? [] : ["hotel"] }) } });
  try {
    await t.registrar(EDITAR);
    await t.registrar({ ...EDITAR, empresa: "hotel" });
    await t.registrar({ ...EDITAR, empresa: null });
    assertEquals((await t.pide()).data.filas.length, 3);
    assertEquals(unica((await t.pide("", { "x-usuario": "eva" })).data).empresa, "hotel");
    assertEquals((await t.pide("?empresa=gloria", { "x-usuario": "eva" })).data.filas.length, 0);
    assertEquals((await t.pide("", { "x-usuario": "eva", "x-empresa": "gloria" })).data.filas.length, 0);
    assertEquals((await t.pide("", { "x-usuario": "nadie" })).data.filas.length, 0);
    assertEquals(unica((await t.pide("", { "x-usuario": "jefe", "x-empresa": "gloria" })).data).empresa, "gloria");
    assertEquals((await t.pide("?ctxapp=otra")).status, 400);
  } finally {
    await t.cerrar();
  }
});

Deno.test("historial: sin sesión o sin permiso no se lee, y no hay ruta para escribir ni borrar", async () => {
  const t = await monta({ permisos: "nada" });
  try {
    assertEquals((await t.pide("", {})).status, 401);
    assertEquals((await t.pide()).status, 403);
    for (const method of ["POST", "PUT", "DELETE"]) {
      const res = await t.router.fetch(new Request("http://t/api/historial", { method, headers: { "x-usuario": "jefe" }, body: "{}" }));
      await res.body?.cancel();
      assert(res.status === 404 || res.status === 405, `${method} → ${res.status}`);
    }
  } finally {
    await t.cerrar();
  }
});

Deno.test("historial: si la escritura se deshace, su historial también", async () => {
  const t = await monta();
  try {
    await assertRejects(() => t.db.transaction(async (tx) => {
      await t.registrar(EDITAR, tx);
      throw new Error("se deshace");
    }), Error, "se deshace");
    assertEquals((await t.pide()).data.filas.length, 0);
  } finally {
    await t.cerrar();
  }
});

Deno.test("historial: toma de la petición la IP y la empresa, y una acción sin actor es automática", async () => {
  const t = await monta({ services: { ipDe: () => "10.0.0.9" } });
  try {
    await t.registrar({ accion: "limpieza", actor: null }, { request: new Request("http://t/"), state: { ambito: { app: "crm", empresa: "hotel" } } });
    const f = unica((await t.pide()).data);
    assertEquals([f.actor, f.ip, f.app, f.empresa], [null, "10.0.0.9", "crm", "hotel"]);
    await assertRejects(() => t.registrar({ accion: "", actor: null }));
  } finally {
    await t.cerrar();
  }
});

Deno.test("historial: ofrece la capacidad auditoria a los demás plugins", async () => {
  const usa: ServerPluginDef = { name: "usa", usa: ["auditoria"] };
  const t = await monta({ extra: [usa] });
  try {
    const auditoria = t.router.capacidad("auditoria");
    assert(auditoria, "hay proveedor");
    await auditoria.registrar({ accion: "plugins.cargar", actor: "u9", detalle: { version: 2, token: "x" } });
    const f = unica((await t.pide()).data);
    assertEquals([f.accion, f.actor?.id, f.detalle], ["plugins.cargar", "u9", { version: 2 }]);
  } finally {
    await t.cerrar();
  }
});
