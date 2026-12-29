/**
 * Las ACCIONES del MCP: escribir devuelve una PROPUESTA y solo la aprobación de la persona toca la base.
 *
 * - Se comprueba contra la BASE (el controller lee la tabla), no contra lo que dice la respuesta.
 * - Aprobar vale una vez, caduca, vuelve a mirar el permiso y se niega si lo que iba a cambiar ya cambió.
 * - Una acción de escritura sin ficha no es una herramienta.
 */
import { assert, assertEquals } from "@std/assert";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { defineEntity, defineSchema } from "@Jeff-Aporta/DER/src/01-objects/index.ts";
import { autoincrement, listar, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { AuthDecision, SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import { mcpServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/index.ts";

const Mueble = defineEntity({
  schema: defineSchema({
    columns: {
      imueble: { type: "int", pk, autoincrement, listar },
      nombre: { type: "string", length: 100, nullable: false, unique: true, listar },
      precio: { type: "float", listar },
    },
  }),
  singular: "mueble",
  plural: "muebles",
  security: { protected: true, permissions: true },
});

/** Las fichas de la app de prueba (las que hacen publicables sus acciones de escritura). */
const FICHAS = {
  muebles_crear: { resumen: "Crear el mueble {nombre}" },
  muebles_editar: { resumen: "Cambiar el mueble {imueble}" },
  muebles_borrar: { resumen: "Borrar el mueble {imueble}", delicada: true },
};

/** Lo que contesta el servidor, leído por quien prueba. */
type Paso = { accion: string; resumen: string; antes: Record<string, unknown> | null; despues: Record<string, unknown> | null };
type Propuesta = { id: string; pasos: Paso[]; caduca: string; estado?: string };
type Cuerpo = Record<string, unknown> & { motivo?: string; estado?: string; pasos?: { estado: string; error?: string }[] };

/** Una app con muebles, dos personas y permisos que se pueden quitar en caliente. */
async function montar(cfg: Record<string, unknown> = {}) {
  const negadas = new Set<string>();
  registry.secure({
    extract: (req: Request): SessionInfo | null => {
      const token = /^Bearer (.+)$/.exec(req.headers.get("authorization") ?? "")?.[1];
      return token ? { id: token, claims: {} } : null;
    },
    protected: (info: SessionInfo | null): boolean => info !== null,
    permissions: (_i: SessionInfo | null, accion: string): AuthDecision => ({ allowed: !negadas.has(accion), reason: `Sin permiso: ${accion}` }),
  });
  const db = sqliteDatabase();
  const muebles = new ServerController(Mueble, { db });
  const mcp = createServer(mcpServer, { db, cfg: { fichas: FICHAS, claves: { "clave-bot": { nombre: "bot" } }, ...cfg } });
  const router = createRouter([muebles], { basePath: "/api", plugins: [mcp] });
  await router.seed();
  const pide = async (metodo: string, ruta: string, cuerpo?: unknown, quien = "ana", cabeceras: Record<string, string> = {}) => {
    const res = await router.fetch(new Request(`http://t/${ruta}`, { method: metodo, headers: { "content-type": "application/json", authorization: `Bearer ${quien}`, ...cabeceras }, ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }) }));
    return { status: res.status, data: await res.json() as Cuerpo };
  };
  const llama = async (name: string, args: unknown, quien = "ana", cabeceras: Record<string, string> = {}) => {
    const r = await pide("POST", "mcp", { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, quien, cabeceras);
    const cont = r.data as { result?: { structuredContent?: Propuesta; isError?: boolean; content: { text: string }[] }; error?: { message: string } };
    return { status: r.status, propuesta: cont.result?.structuredContent, error: cont.error?.message ?? (cont.result?.isError ? cont.result.content[0]?.text : undefined) };
  };
  const aprueba = (id: string, cuerpo: unknown = {}, quien = "ana", cabeceras: Record<string, string> = {}) => pide("POST", `mcp/propuestas/${id}/aprobar`, cuerpo, quien, cabeceras);
  const filas = async () => (await muebles.list()).map((m) => `${(m as unknown as { nombre: string }).nombre}`).sort();
  const siembra = async (nombre: string) => (await muebles.post({ nombre, precio: 1 } as never)) as unknown as { imueble: number };
  const cerrar = async () => { registry.secure(null); await db.destroy(); };
  return { router, mcp, muebles, negadas, pide, llama, aprueba, filas, siembra, cerrar };
}

/** Corre un caso con su app y la cierra siempre. */
function caso(nombre: string, fn: (app: Awaited<ReturnType<typeof montar>>) => Promise<void>, cfg?: Record<string, unknown>): void {
  Deno.test(`propuestas: ${nombre}`, async () => {
    const app = await montar(cfg);
    try {
      await fn(app);
    } finally {
      await app.cerrar();
    }
  });
}

caso("escribir no toca la base; aprobar crea el registro una sola vez", async ({ llama, aprueba, filas }) => {
  const r = await llama("muebles_crear", { nombre: "mesa", precio: 5 });
  assert(r.propuesta, r.error);
  assertEquals(await filas(), []);
  assertEquals(r.propuesta.pasos[0]?.resumen, "Crear el mueble mesa");
  assertEquals(r.propuesta.pasos[0]?.antes, null);
  assertEquals(r.propuesta.pasos[0]?.despues?.["nombre"], "mesa");
  const ok = await aprueba(r.propuesta.id);
  assertEquals([ok.status, ok.data.estado], [200, "hecha"]);
  assertEquals(await filas(), ["mesa"]);
  assertEquals((await aprueba(r.propuesta.id)).status, 409);
  assertEquals(await filas(), ["mesa"]);
});

caso("dos clics a la vez ejecutan una vez", async ({ llama, aprueba, filas }) => {
  const r = await llama("muebles_crear", { nombre: "mesa" });
  const id = r.propuesta?.id ?? "";
  const estados = (await Promise.all([aprueba(id), aprueba(id), aprueba(id)])).map((x) => x.status).sort();
  assertEquals(estados, [200, 409, 409]);
  assertEquals(await filas(), ["mesa"]);
});

caso("enseña el antes y el después, y no ejecuta si el dato ya cambió", async ({ llama, aprueba, siembra, filas, muebles }) => {
  const { imueble } = await siembra("silla");
  const r = await llama("muebles_editar", { imueble, nombre: "sillón" });
  assertEquals(r.propuesta?.pasos[0]?.antes?.["nombre"], "silla");
  assertEquals(r.propuesta?.pasos[0]?.despues?.["nombre"], "sillón");
  await muebles.put({ imueble, nombre: "banco" } as never);
  const no = await aprueba(r.propuesta?.id ?? "");
  assertEquals([no.status, no.data.motivo], [409, "cambio"]);
  assertEquals(await filas(), ["banco"]);
});

caso("el permiso se vuelve a mirar al aprobar", async ({ llama, aprueba, filas, negadas }) => {
  const r = await llama("muebles_crear", { nombre: "mesa" });
  negadas.add("POST:/mueble");
  assertEquals((await aprueba(r.propuesta?.id ?? "")).status, 403);
  assertEquals(await filas(), []);
  assertEquals((await llama("muebles_crear", { nombre: "otra" })).status, 403);
});

caso("lo delicado pide una segunda confirmación que dice el efecto", async ({ llama, aprueba, siembra, filas }) => {
  const { imueble } = await siembra("silla");
  const r = await llama("muebles_borrar", { imueble });
  const id = r.propuesta?.id ?? "";
  const pide = await aprueba(id);
  assertEquals([pide.status, pide.data.motivo], [409, "confirmar"]);
  assert(JSON.stringify(pide.data).includes(`Borrar el mueble ${imueble}`));
  assertEquals(await filas(), ["silla"]);
  assertEquals((await aprueba(id, { confirmar: true })).status, 200);
  assertEquals(await filas(), []);
});

caso("caduca", async ({ llama, aprueba, filas }) => {
  const r = await llama("muebles_crear", { nombre: "mesa" });
  await new Promise((ok) => setTimeout(ok, 30));
  const no = await aprueba(r.propuesta?.id ?? "");
  assertEquals([no.status, no.data.motivo], [409, "caducada"]);
  assertEquals(await filas(), []);
}, { propuestaMs: 5 });

caso("la propuesta es de quien la pidió, en la app donde la pidió", async ({ llama, aprueba, pide, filas }) => {
  const r = await llama("muebles_crear", { nombre: "mesa" });
  const id = r.propuesta?.id ?? "";
  assertEquals((await aprueba(id, {}, "beto")).status, 404);
  assertEquals((await pide("GET", `mcp/propuestas/${id}`, undefined, "beto")).status, 404);
  assertEquals((await aprueba(id, {}, "ana", { "x-app": "otra" })).status, 409);
  assertEquals(await filas(), []);
});

caso("descartada ya no se puede aprobar", async ({ llama, aprueba, pide, filas }) => {
  const r = await llama("muebles_crear", { nombre: "mesa" });
  const id = r.propuesta?.id ?? "";
  assertEquals((await pide("POST", `mcp/propuestas/${id}/descartar`, {})).data.estado, "descartada");
  assertEquals((await aprueba(id)).status, 409);
  assertEquals(await filas(), []);
});

caso("valida todos los pasos antes de proponer nada", async ({ llama }) => {
  const r = await llama("acciones_proponer", { pasos: [{ accion: "muebles_crear", datos: { nombre: "a" } }, { accion: "muebles_crear", datos: { precio: 3 } }] });
  assert(!r.propuesta);
  assert((r.error ?? "").includes("Paso 2"), r.error);
  const campo = await llama("muebles_crear", { nombre: "a", inventado: 1 });
  assert((campo.error ?? "").includes("inventado"), campo.error);
});

caso("varios pasos: si uno falla se para ahí y dice qué quedó hecho", async ({ llama, aprueba, siembra, filas }) => {
  await siembra("repetido");
  const datos = ["uno", "repetido", "tres"].map((nombre) => ({ accion: "muebles_crear", datos: { nombre } }));
  const r = await llama("acciones_proponer", { pasos: datos });
  const fin = await aprueba(r.propuesta?.id ?? "");
  assertEquals(fin.data.estado, "a_medias");
  assertEquals(fin.data.pasos?.map((p) => p.estado), ["hecho", "fallo", "sin_hacer"]);
  assertEquals(await filas(), ["repetido", "uno"]);
});

caso("una clave de máquina no propone ni aprueba", async ({ llama, aprueba, filas }) => {
  assertEquals((await llama("muebles_crear", { nombre: "mesa" }, "clave-bot")).status, 403);
  const r = await llama("muebles_crear", { nombre: "mesa" });
  assertEquals((await aprueba(r.propuesta?.id ?? "", {}, "clave-bot")).status, 404);
  assertEquals(await filas(), []);
});

caso("sin ficha no hay herramienta, y el catálogo lo dice", async ({ pide, llama, filas }) => {
  const lista = await pide("POST", "mcp", { jsonrpc: "2.0", id: 1, method: "tools/list" });
  const nombres = (lista.data as unknown as { result: { tools: { name: string }[] } }).result.tools.map((t) => t.name);
  assert(nombres.includes("muebles_crear") && !nombres.includes("muebles_borrar"), nombres.join(", "));
  assert(!nombres.some((n) => n.includes("aprobar")), "aprobar no es una herramienta del modelo");
  assertEquals((await llama("muebles_borrar", { imueble: 1 })).status, 404);
  const cat = await pide("GET", "mcp/catalogo");
  assert((cat.data["sinFicha"] as string[]).includes("muebles_borrar"));
  assertEquals(await filas(), []);
}, { fichas: { muebles_crear: FICHAS.muebles_crear } });
