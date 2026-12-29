/**
 * El registro de entidades desde el MCP: `entidades_registrar` define entidades nuevas en caliente (JSON →
 * `defineEntity` + `ServerController` + tabla), el router reconstruye su tabla de rutas y la entidad sale por REST y
 * por MCP. Exige el permiso propio `MCP:/entidades`.
 */
import { assert, assertEquals } from "@std/assert";
import type { AuthDecision, PermissionContext, SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { mcpServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/index.ts";

/** API de prueba: el plugin MCP con su sesión y, si se dice, sin el permiso del registro. */
async function montar(sinPermiso?: string) {
  const sesion: SessionInfo = { id: "u1", claims: {} };
  registry.secure({
    extract: () => sesion,
    ...(sinPermiso
      ? {
        permissions: (_info: SessionInfo | null, action: string, _entity: string | null, _ctx: PermissionContext): AuthDecision => ({ allowed: action !== sinPermiso, reason: `Sin permiso: ${action}` }),
      }
      : {}),
  });
  const db = sqliteDatabase();
  const mcp = createServer(mcpServer, { db, cfg: {} });
  const router = createRouter([], { basePath: "/api", plugins: [mcp] });
  await router.seed();
  const cerrar = async () => {
    registry.secure(null);
    await db.destroy();
  };
  return { db, router, cerrar };
}

/** Una peticion JSON-RPC a `/mcp` (la RAIZ del origen, fuera del basePath). */
async function rpc(router: { fetch(req: Request): Promise<Response> }, metodo: string, params?: Record<string, unknown>) {
  const cuerpo = { jsonrpc: "2.0", id: 1, method: metodo, ...(params ? { params } : {}) };
  const res = await router.fetch(new Request("http://t/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify(cuerpo),
  }));
  const texto = await res.text();
  return { status: res.status, data: texto ? JSON.parse(texto) : undefined };
}

/** Los nombres de las herramientas de un `tools/list`. */
function nombres(r: { data?: { result?: { tools?: { name: string }[] } } }): string[] {
  return (r.data?.result?.tools ?? []).map((t) => t.name);
}

/** Aprueba (y confirma) la propuesta que devolvio un `tools/call`. */
async function aprueba(router: { fetch(req: Request): Promise<Response> }, r: { data?: { result?: { structuredContent?: { id: string } } } }) {
  const id = r.data?.result?.structuredContent?.id ?? "";
  const res = await router.fetch(new Request(`http://t/mcp/propuestas/${id}/aprobar`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirmar: true }) }));
  return { status: res.status, data: await res.json() as { estado: string; pasos?: { error?: string }[] } };
}

/** El texto del resultado de un `tools/call`. */
function textoDe(r: { data?: { result?: { content?: { text: string }[] } } }): string {
  return r.data?.result?.content?.[0]?.text ?? "";
}

Deno.test("mcp: entidades_registrar crea la entidad, su tabla y sus rutas (y el catalogo la publica)", async () => {
  const { router, cerrar } = await montar();
  const r = await rpc(router, "tools/call", {
    name: "entidades_registrar",
    arguments: {
      entidades: [{
        singular: "mcpnueva",
        plural: "mcpnuevas",
        columnas: {
          imcpnueva: { type: "int", pk: true, autoincrement: true, listar: true },
          titulo: { type: "string", length: 80, nullable: false, listar: true },
        },
      }],
    },
  });
  assertEquals(r.status, 200);
  assert(textoDe(r).includes("mcpnuevas"), "devuelve la entidad registrada");
  const sinAprobar = await router.fetch(new Request("http://t/api/mcpnuevas"));
  assertEquals(sinAprobar.status, 404, "sin aprobar no hay rutas");
  assertEquals((await aprueba(router, r)).data.estado, "hecha");
  const lista = await router.fetch(new Request("http://t/api/mcpnuevas"));
  assertEquals(lista.status, 200);
  const catalogo = nombres(await rpc(router, "tools/list"));
  assert(catalogo.includes("mcpnuevas_listar"), "el catalogo MCP ya la publica");
  const repetida = await rpc(router, "tools/call", {
    name: "entidades_registrar",
    arguments: { entidades: [{ singular: "mcpnueva", plural: "mcpnuevas", columnas: { imcpnueva: { type: "int", pk: true } } }] },
  });
  const fallida = await aprueba(router, repetida);
  assertEquals(fallida.data.estado, "fallida");
  assert((fallida.data.pasos?.[0]?.error ?? "").includes("Ya existe"), "no deja registrar dos veces el mismo plural");
  await cerrar();
});

Deno.test("mcp: entidades_registrar exige el permiso propio MCP:/entidades", async () => {
  const { router, cerrar } = await montar("MCP:/entidades");
  const r = await rpc(router, "tools/call", {
    name: "entidades_registrar",
    arguments: { entidades: [{ singular: "mcpotra", plural: "mcpotras", columnas: { imcpotra: { type: "int", pk: true, autoincrement: true } } }] },
  });
  assertEquals(r.status, 403);
  await cerrar();
});
