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
import { mcpServer } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-mcp/index.ts";

/** API de prueba: el plugin MCP con su sesión y, si se dice, sin el permiso del registro. */
async function mount(withoutPermission?: string) {
  const session: SessionInfo = { id: "u1", claims: {} };
  registry.secure({
    extract: () => session,
    ...(withoutPermission
      ? {
        permissions: (_info: SessionInfo | null, action: string, _entity: string | null, _ctx: PermissionContext): AuthDecision => ({ allowed: action !== withoutPermission, reason: `Sin permiso: ${action}` }),
      }
      : {}),
  });
  const db = sqliteDatabase();
  const mcp = createServer(mcpServer, { db, cfg: {} });
  const router = createRouter([], { basePath: "/api", plugins: [mcp] });
  await router.seed();
  const close = async () => {
    registry.secure(null);
    await db.destroy();
  };
  return { db, router, cerrar: close };
}

/** Una peticion JSON-RPC a `/mcp` (la RAIZ del origen, fuera del basePath). */
async function rpc(router: { fetch(req: Request): Promise<Response> }, method: string, params?: Record<string, unknown>) {
  const body = { jsonrpc: "2.0", id: 1, method: method, ...(params ? { params } : {}) };
  const res = await router.fetch(new Request("http://t/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify(body),
  }));
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : undefined };
}

/** Los nombres de las herramientas de un `tools/list`. */
function names(r: { data?: { result?: { tools?: { name: string }[] } } }): string[] {
  return (r.data?.result?.tools ?? []).map((t) => t.name);
}

/** El texto del resultado de un `tools/call`. */
function textOf(r: { data?: { result?: { content?: { text: string }[] } } }): string {
  return r.data?.result?.content?.[0]?.text ?? "";
}

Deno.test("mcp: entidades_registrar crea la entidad, su tabla y sus rutas (y el catalogo la publica)", async () => {
  const { router, cerrar: close } = await mount();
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
  assert(textOf(r).includes("mcpnuevas"), "devuelve la entidad registrada");
  const list = await router.fetch(new Request("http://t/api/mcpnuevas"));
  assertEquals(list.status, 200);
  const catalog = names(await rpc(router, "tools/list"));
  assert(catalog.includes("mcpnuevas_listar"), "el catalogo MCP ya la publica");
  const repetida = await rpc(router, "tools/call", {
    name: "entidades_registrar",
    arguments: { entidades: [{ singular: "mcpnueva", plural: "mcpnuevas", columnas: { imcpnueva: { type: "int", pk: true } } }] },
  });
  assertEquals(repetida.status, 409);
  assert((repetida.data?.error?.message ?? "").includes("Ya existe"), "no deja registrar dos veces el mismo plural");
  await close();
});

Deno.test("mcp: entidades_registrar exige el permiso propio MCP:/entidades", async () => {
  const { router, cerrar: close } = await mount("MCP:/entidades");
  const r = await rpc(router, "tools/call", {
    name: "entidades_registrar",
    arguments: { entidades: [{ singular: "mcpotra", plural: "mcpotras", columnas: { imcpotra: { type: "int", pk: true, autoincrement: true } } }] },
  });
  assertEquals(r.status, 403);
  await close();
});
