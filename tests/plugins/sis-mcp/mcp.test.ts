/**
 * El plugin MCP (Model Context Protocol): el endpoint JSON-RPC que publica las rutas de un API como herramientas
 * de un modelo.
 *
 * - El CATALOGO se genera solo de lo que el API publica (el CRUD de cada entidad y sus procedimientos): cada
 *   herramienta lleva la MISMA seguridad que su ruta REST.
 * - El TRANSPORTE es el de MCP 2026-07-28: POST /mcp en la RAIZ del origen (fuera del basePath del API), una
 *   peticion JSON-RPC por POST, sin estado.
 * - La AUTENTICACION es la de DER: la sesion del registro (Bearer) y las claves de maquina (cfg.claves); el
 *   endpoint publica los metadatos OAuth (RFC 9728) para los clientes que hacen el baile de autorizacion.
 */
import { assert, assertEquals } from "@std/assert";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { defineEntity, defineSchema } from "@Jeff-Aporta/DER/src/01-objects/index.ts";
import { autoincrement, list, pk } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { ExtraRoute } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { Router } from "@Jeff-Aporta/DER/src/02-controllers/server/router.ts";
import { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import { mcpServer } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-mcp/index.ts";
import { VERSION_MCP } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-mcp/index.ts";

/** La entidad de prueba (productos): la que el MCP publica como herramientas. */
const Producto = defineEntity({
  schema: defineSchema({
    columns: {
      iproducto: { type: "int", pk, autoincrement, listar: list },
      nombre: { type: "string", length: 100, nullable: false, listar: list },
      precio: { type: "float", listar: list },
    },
  }),
  singular: "producto",
  plural: "productos",
});

/** API de prueba: una entidad y el plugin MCP montado en la raiz del origen. */
async function mountMcp(cfg: Record<string, unknown> = {}, extra: { services?: Record<string, unknown>; raiz?: ExtraRoute<Router>[] } = {}) {
  registry.secure(null);
  const db = sqliteDatabase();
  const products = new ServerController(Producto, { db });
  const mcp = createServer(mcpServer, { db, cfg: { ...cfg }, ...(extra.services ? { services: extra.services } : {}) });
  const router = createRouter([products], { basePath: "/api", plugins: [mcp], ...(extra.raiz ? { raiz: extra.raiz } : {}) });
  await router.seed();
  const close = async () => {
    registry.secure(null);
    await db.destroy();
  };
  return { db, router, mcp, productos: products, cerrar: close };
}

/** Una peticion JSON-RPC al endpoint MCP (la RAIZ: sin el basePath del API). */
async function rpc(router: { fetch(req: Request): Promise<Response> }, method: string, params?: Record<string, unknown>, headers: Record<string, string> = {}, base = "http://t/") {
  const body = { jsonrpc: "2.0", id: 1, method, ...(params ? { params } : {}) };
  const res = await router.fetch(new Request(base + "mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
    body: JSON.stringify(body),
  }));
  const text = await res.text();
  return { status: res.status, headers: res.headers, data: text ? JSON.parse(text) : undefined };
}
Deno.test("mcp: el endpoint vive en la RAIZ del origen (fuera del basePath del API)", async () => {
  const { router, cerrar: close } = await mountMcp();
  try {
    const res = await router.fetch(new Request("http://t/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }) }));
    assertEquals(res.status, 200);
    const body = await res.json() as { result: { protocolVersion: string; serverInfo: { name: string } } };
    assertEquals(body.result.protocolVersion, VERSION_MCP);
    assertEquals(body.result.serverInfo.name, "der");
    const api = await router.fetch(new Request("http://t/api/productos"));
    assertEquals(api.status, 200);
  } finally {
    await close();
  }
});

Deno.test("mcp: la ruta se personaliza con cfg.ruta (y por defecto es /mcp)", async () => {
  const { router, cerrar: close } = await mountMcp({ ruta: "/agente/mcp" });
  try {
    const res = await router.fetch(new Request("http://t/agente/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }) }));
    assertEquals(res.status, 200);
    const porDefault = await router.fetch(new Request("http://t/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }) }));
    assertEquals(porDefault.status, 404);
  } finally {
    await close();
  }
});

Deno.test("mcp: las herramientas se generan solas de las rutas que publica el API", async () => {
  const { router, cerrar: close } = await mountMcp({ requiereSesion: false });
  try {
    const r = await rpc(router, "tools/list");
    assertEquals(r.status, 200);
    const tools = (r.data as { result: { tools: { name: string; inputSchema: { properties?: Record<string, unknown> } }[] } }).result.tools;
    const names = tools.map((t) => t.name);
    assert(names.includes("productos_listar"), "esperaba productos_listar en " + names.join(", "));
    assert(names.includes("productos_ver"), "esperaba productos_ver en " + names.join(", "));
    assert(names.includes("productos_crear"), "esperaba productos_crear en " + names.join(", "));
    const see = tools.find((t) => t.name === "productos_ver");
    assertEquals(see?.inputSchema.properties?.["iproducto"] !== undefined, true);
  } finally {
    await close();
  }
});

Deno.test("mcp: tools/call ejecuta la herramienta (crear y listar)", async () => {
  const { router, cerrar: close } = await mountMcp({ requiereSesion: false });
  try {
    const creado = await rpc(router, "tools/call", { name: "productos_crear", arguments: { nombre: "tecla", precio: 120 } });
    assertEquals(creado.status, 200);
    const result = (creado.data as { result: { content: { text: string }[]; isError?: boolean } }).result;
    assertEquals(result.isError ?? false, false);
    assert(result.content[0]?.text.includes("tecla"), result.content[0]?.text);
    const listing = await rpc(router, "tools/call", { name: "productos_listar", arguments: {} });
    const text = (listing.data as { result: { content: { text: string }[] } }).result.content[0]?.text ?? "";
    assert(text.includes("tecla"), text);
  } finally {
    await close();
  }
});

Deno.test("mcp: una herramienta que no existe es un error JSON-RPC (no un 500)", async () => {
  const { router, cerrar: close } = await mountMcp({ requiereSesion: false });
  try {
    const r = await rpc(router, "tools/call", { name: "no_existe", arguments: {} });
    assertEquals(r.status, 404);
    assertEquals((r.data as { error: { code: number } }).error.code, -32602);
  } finally {
    await close();
  }
});

Deno.test("mcp: el metodo desconocido es un error JSON-RPC con su codigo", async () => {
  const { router, cerrar: close } = await mountMcp({ requiereSesion: false });
  try {
    const r = await rpc(router, "inventado");
    assertEquals(r.status, 404);
    assertEquals((r.data as { error: { code: number } }).error.code, -32601);
  } finally {
    await close();
  }
});Deno.test("mcp: la peticion que no es JSON-RPC se rechaza con 400", async () => {
  const { router, cerrar: close } = await mountMcp();
  try {
    const res = await router.fetch(new Request("http://t/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ hola: "mundo" }) }));
    assertEquals(res.status, 400);
    const body = await res.json() as { error: { code: number } };
    assertEquals(body.error.code, -32600);
  } finally {
    await close();
  }
});

Deno.test("mcp: la version de protocolo que no se soporta se rechaza con 400", async () => {
  const { router, cerrar: close } = await mountMcp();
  try {
    const r = await rpc(router, "ping", {}, { "mcp-protocol-version": "1999-01-01" });
    assertEquals(r.status, 400);
    assertEquals((r.data as { error: { code: number } }).error.code, -32600);
  } finally {
    await close();
  }
});

Deno.test("mcp: sin sesion, el endpoint exige autenticacion (401 con WWW-Authenticate)", async () => {
  const { router, cerrar: close } = await mountMcp();
  try {
    const r = await rpc(router, "tools/list");
    assertEquals(r.status, 401);
    assertEquals(r.headers.get("www-authenticate"), 'Bearer realm="mcp"');
  } finally {
    await close();
  }
});

Deno.test("mcp: una clave de maquina (cfg.claves) abre el endpoint sin sesion de usuario", async () => {
  const { router, cerrar: close } = await mountMcp({ claves: { "clave-del-bot": { nombre: "bot", rol: "admin" } } });
  try {
    const r = await rpc(router, "tools/list", {}, { authorization: "Bearer clave-del-bot" });
    assertEquals(r.status, 200);
    const tools = (r.data as { result: { tools: { name: string }[] } }).result.tools;
    assert(tools.length > 0);
  } finally {
    await close();
  }
});

Deno.test("mcp: una clave que no existe no abre el endpoint", async () => {
  const { router, cerrar: close } = await mountMcp({ claves: { "clave-del-bot": { nombre: "bot" } } });
  try {
    const r = await rpc(router, "tools/list", {}, { authorization: "Bearer otra-clave" });
    assertEquals(r.status, 401);
  } finally {
    await close();
  }
});

Deno.test("mcp: los metadatos OAuth del recurso protegido se publican (RFC 9728)", async () => {
  const { router, cerrar: close } = await mountMcp({ oauth: { servidor: "https://auth.miapp.com", recursos: ["/mcp"], scopes: ["mcp:read"] } });
  try {
    const res = await router.fetch(new Request("http://t/.well-known/oauth-protected-resource/mcp"));
    assertEquals(res.status, 200);
    const meta = await res.json() as { authorization_servers: string[]; scopes_supported?: string[] };
    assertEquals(meta.authorization_servers[0], "https://auth.miapp.com");
    assertEquals(meta.scopes_supported, ["mcp:read"]);
  } finally {
    await close();
  }
});

Deno.test("mcp: los recursos y los prompts del servidor se listan", async () => {
  const { router, cerrar: close } = await mountMcp({ requiereSesion: false, prompts: [{ nombre: "resumen", descripcion: "Resume", texto: "Resume {{que}}" }] });
  try {
    const r = await rpc(router, "resources/list");
    assertEquals(r.status, 200);
    const resources = (r.data as { result: { resources: { uri: string }[] } }).result.resources;
    assert(resources.some((x) => x.uri === "der://productos"), JSON.stringify(resources));
    const p = await rpc(router, "prompts/list");
    const prompts = (p.data as { result: { prompts: { name: string }[] } }).result.prompts;
    assertEquals(prompts[0]?.name, "resumen");
    const g = await rpc(router, "prompts/get", { name: "resumen", arguments: { que: "las ventas" } });
    const messages = (g.data as { result: { messages: { content: { text: string } }[] } }).result.messages;
    assert(messages[0]?.content.text.includes("las ventas"), JSON.stringify(messages));
  } finally {
    await close();
  }
});

Deno.test("mcp: el cliente del plugin habla JSON-RPC contra el endpoint", async () => {
  const { router, cerrar: close } = await mountMcp({ requiereSesion: false });
  try {
    const { createClient } = await import("@Jeff-Aporta/DER/src/02-controllers/client/plugin.ts");
    const { mcpPlugin } = await import("@Jeff-Aporta/DER/src/03-plugins/01-system/sis-mcp/index.ts");
    const fetchMcp = async (url: URL | RequestInfo, init?: RequestInit): Promise<Response> => {
      const headers = new Headers(init?.headers);
      const body = init?.body ? JSON.parse(String(init.body)) as { method: string; params?: Record<string, unknown> } : null;
      if (body) {
        headers.set("mcp-method", body.method);
        const name = body.params?.["name"];
        if (typeof name === "string") headers.set("mcp-name", name);
      }
      return await router.fetch(new Request(url instanceof Request ? url : new URL(String(url)), { ...init, headers }));
    };
    const mcp = createClient(mcpPlugin, { baseUrl: "http://t", fetch: fetchMcp });
    const tools = await mcp["herramientas"]();
    assert(tools.some((h: { name: string }) => h.name === "productos_listar"), JSON.stringify(tools.map((h: { name: string }) => h.name)));
    const creado = await mcp["llamar"]("productos_crear", { nombre: "desde el cliente" });
    assert(creado.content[0]?.text.includes("desde el cliente"), JSON.stringify(creado));
    const server = await mcp["inicializar"]();
    assertEquals(server.protocolVersion, VERSION_MCP);
  } finally {
    await close();
  }
});


Deno.test("mcp: resources/read lee un recurso propio de la app (cfg.recursos + services[\"mcp.recursos\"])", async () => {
  const resources = { "app://version": () => Promise.resolve({ version: "1.2.3" }) };
  const { router, cerrar: close } = await mountMcp(
    { requiereSesion: false, recursos: [{ uri: "app://version", nombre: "version", descripcion: "La version" }] },
    { services: { "mcp.recursos": resources } },
  );
  try {
    const lista = await rpc(router, "resources/list");
    const uris = (lista.data as { result: { resources: { uri: string }[] } }).result.resources.map((r) => r.uri);
    assert(uris.includes("app://version"), uris.join(", "));
    const r = await rpc(router, "resources/read", { uri: "app://version" });
    assertEquals(r.status, 200);
    const content = (r.data as { result: { contents: { text: string }[] } }).result.contents[0];
    assert(content?.text.includes("1.2.3"), JSON.stringify(content));
    const withoutCode = await mountMcp({ requiereSesion: false, recursos: [{ uri: "app://x", nombre: "x" }] });
    try {
      const f = await rpc(withoutCode.router, "resources/read", { uri: "app://x" });
      assertEquals(f.status, 404);
    } finally {
      await withoutCode.cerrar();
    }
  } finally {
    await close();
  }
});

Deno.test("mcp: las herramientas propias de la app (cfg.herramientas + services[\"mcp.herramientas\"]) se listan y se llaman", async () => {
  const tools = { calcular_iva: (args: Record<string, unknown>) => Promise.resolve({ iva: Number(args["monto"]) * 0.19 }) };
  const { router, cerrar: close } = await mountMcp(
    {
      requiereSesion: false,
      herramientas: [
        { nombre: "calcular_iva", descripcion: "IVA", entrada: { type: "object", properties: { monto: { type: "number" } }, required: ["monto"] } },
        { nombre: "sin_codigo" },
      ],
    },
    { services: { "mcp.herramientas": tools } },
  );
  try {
    const lista = await rpc(router, "tools/list");
    const names = (lista.data as { result: { tools: { name: string }[] } }).result.tools.map((t) => t.name);
    assert(names.includes("calcular_iva") && names.includes("sin_codigo"), names.join(", "));
    const r = await rpc(router, "tools/call", { name: "calcular_iva", arguments: { monto: 100 } });
    assertEquals(r.status, 200);
    const text = (r.data as { result: { content: { text: string }[] } }).result.content[0]?.text ?? "";
    assert(text.includes("19"), text);
    const f = await rpc(router, "tools/call", { name: "sin_codigo", arguments: {} });
    const res = (f.data as { result?: { isError?: boolean }; error?: unknown });
    assert(res.result?.isError === true || res.error !== undefined, JSON.stringify(f.data));
  } finally {
    await close();
  }
});

Deno.test("mcp: cfg.origenes rechaza con 403 un Origin no permitido y deja pasar el permitido", async () => {
  const { router, cerrar: close } = await mountMcp({ requiereSesion: false, origenes: ["https://app.miapp.com"] });
  try {
    const malo = await rpc(router, "ping", {}, { origin: "https://evil.example" });
    assertEquals(malo.status, 403);
    const bueno = await rpc(router, "ping", {}, { origin: "https://app.miapp.com" });
    assertEquals(bueno.status, 200);
    const withoutOrigin = await rpc(router, "ping");
    assertEquals(withoutOrigin.status, 200);
  } finally {
    await close();
  }
});

Deno.test("mcp: cfg.versiones con una lista propia (acepta solo esas y las anuncia)", async () => {
  const { router, cerrar: close } = await mountMcp({ requiereSesion: false, versiones: ["2025-11-25"] });
  try {
    const nueva = await rpc(router, "ping", {}, { "mcp-protocol-version": VERSION_MCP });
    assertEquals(nueva.status, 400);
    const own = await rpc(router, "ping", {}, { "mcp-protocol-version": "2025-11-25" });
    assertEquals(own.status, 200);
    const init = await rpc(router, "initialize");
    assertEquals((init.data as { result: { protocolVersion: string } }).result.protocolVersion, "2025-11-25");
  } finally {
    await close();
  }
});

Deno.test("mcp: Mcp-Name que no coincide con el cuerpo es HeaderMismatch (400)", async () => {
  const { router, cerrar: close } = await mountMcp({ requiereSesion: false });
  try {
    const r = await rpc(router, "tools/call", { name: "productos_listar", arguments: {} }, { "mcp-method": "tools/call", "mcp-name": "productos_borrar" });
    assertEquals(r.status, 400);
    assertEquals((r.data as { error: { data?: { reason?: string } } }).error.data?.reason, "HeaderMismatch");
    const m = await rpc(router, "tools/list", {}, { "mcp-method": "tools/call" });
    assertEquals(m.status, 400);
  } finally {
    await close();
  }
});

Deno.test("mcp: RouterOptions.raiz monta una ruta de raiz del consumidor (fuera del basePath) y el API tiene prioridad", async () => {
  const root: ExtraRoute<Router>[] = [
    { method: "GET", path: "salud", security: "public", handler: () => ({ ok: true }) },
    { method: "GET", path: "productos", security: "public", handler: () => ({ raiz: true }) },
  ];
  const { router, cerrar: close } = await mountMcp({ requiereSesion: false }, { raiz: root });
  try {
    const salud = await router.fetch(new Request("http://t/salud"));
    assertEquals([salud.status, await salud.json()], [200, { ok: true }]);
    const dentro = await router.fetch(new Request("http://t/api/salud"));
    assertEquals(dentro.status, 404);
    // `/productos` en la raiz existe; `/api/productos` sigue siendo el del API
    const api = await router.fetch(new Request("http://t/api/productos"));
    assertEquals(api.status, 200);
    assert(Array.isArray(await api.json()));
    const enRoot = await router.fetch(new Request("http://t/productos"));
    assertEquals(await enRoot.json(), { raiz: true });
  } finally {
    await close();
  }
});

Deno.test("mcp: tools/list, resources/list y prompts/list exigen sesion o clave de maquina (solo el apreton de manos es publico)", async () => {
  const { router, cerrar: close } = await mountMcp({ claves: { "k": { nombre: "bot" } } });
  try {
    for (const m of ["tools/list", "resources/list", "prompts/list", "tools/call", "resources/read"]) {
      assertEquals((await rpc(router, m, {})).status, 401, m);
    }
    for (const m of ["initialize", "server/discover", "ping"]) {
      assertEquals((await rpc(router, m)).status, 200, m);
    }
    assertEquals((await rpc(router, "tools/list", {}, { authorization: "Bearer k" })).status, 200);
  } finally {
    await close();
  }
});
