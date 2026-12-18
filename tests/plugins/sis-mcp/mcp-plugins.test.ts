/**
 * MCP por plugin: cada plugin declara en su `mcp.ts` lo que publica y sis-mcp actúa de registro (`cfg.plugins`).
 *
 * - `POST /mcp` agrega los plugins registrados; `POST /mcp/{plugin}` sirve sólo uno; `GET /mcp/catalogo` lista todo.
 * - Inferencias: lo omitido en el `mcp.ts` = todo lo del plugin. La seguridad de cada herramienta es la de su ruta.
 * - Un plugin pedido con `true` sin MCP (ni en su `PluginDef` ni en su `ServerPluginDef`) detiene el arranque (`createRouter` lanza).
 * - Guardián: el MCP de DER sólo nombra entidades y procedimientos que su plugin tiene.
 */
import { assert, assertEquals, assertThrows } from "@std/assert";
import { administrable, autoincrement, exposed, list, pk } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { McpPluginDef, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import type { ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { mcpServer } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-mcp/index.ts";
import type { McpCatalog } from "@Jeff-Aporta/DER/src/03-plugins/01-system/sis-mcp/index.ts";

/** Un plugin de prueba con una entidad, dos procedimientos y (si se pide) su `mcp.ts`. */
function pluginPrueba(name: string, mcp?: McpPluginDef): ServerPluginDef {
  return {
    name: name,
    entities: {
      notas: {
        name: `${name}.nota`,
        singular: `${name}_nota`,
        plural: `${name}_notas`,
        security: false,
        exposed,
        administrable,
        schema: { columns: { id: { type: "int", pk, autoincrement, listar: list }, texto: { type: "string", length: 80, listar: list } } },
      },
    },
    irregularPaths: {
      resumen: { method: "GET", path: `${name}/resumen`, handler: () => ({ ok: true }) },
      admin: { method: "POST", path: `${name}/admin`, security: { action: `${name}.administrar` }, handler: () => ({ ok: true }) },
    },
    ...(mcp ? { mcp } : {}),
  };
}

/** Monta los plugins y sis-mcp con su cfg (sin sesión exigida: se prueba el catálogo, no la autenticación). */
async function mount(defs: ServerPluginDef[], cfg: Record<string, unknown>) {
  registry.secure(null);
  const db = sqliteDatabase();
  const plugins = defs.map((d) => createServer(d, { db }));
  const mcp = createServer(mcpServer, { db, cfg: { requiereSesion: false, ...cfg } });
  const router = createRouter([], { basePath: "/api", plugins: [...plugins, mcp] });
  await router.seed();
  const close = async () => {
    registry.secure(null);
    await db.destroy();
  };
  return { router, cerrar: close };
}

/** Los nombres de las herramientas que lista un endpoint MCP. */
async function tools(router: { fetch(req: Request): Promise<Response> }, route = "mcp"): Promise<string[]> {
  const res = await router.fetch(new Request(`http://t/${route}`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  }));
  const body: { result?: { tools: { name: string }[] } } = await res.json();
  return (body.result?.tools ?? []).map((t) => t.name).sort();
}

Deno.test("mcp por plugin: por defecto se registran TODOS los plugins que declaran MCP", async () => {
  const a = pluginPrueba("mpa", { acciones: ["listar"], procedimientos: ["resumen"] });
  const b = pluginPrueba("mpb", {});
  const c = pluginPrueba("mpc");
  const { router, cerrar: close } = await mount([a, b, c], {});
  try {
    const todas = await tools(router);
    assert(todas.includes("mpa_notas_listar") && todas.includes("mpa_notas_consultar"), todas.join(","));
    assert(!todas.includes("mpa_notas_crear"), "acciones filtra el CRUD");
    assert(todas.includes("mpa_resumen") && !todas.includes("mpa_admin"), "procedimientos filtra");
    assert(todas.includes("mpb_notas_crear") && todas.includes("mpb_admin"), "MCP vacío = todo lo del plugin");
    assert(!todas.some((n) => n.startsWith("mpc_")), "un plugin sin MCP no se registra (y no es un error)");
    const onlyB = await tools(router, "mcp/mpb");
    assert(onlyB.length > 0 && onlyB.every((n) => n.startsWith("mpb_")), onlyB.join(","));
    const cat = await router.fetch(new Request("http://t/mcp/catalogo"));
    const catalog: McpCatalog = await cat.json();
    assertEquals(catalog.modo, "plugins");
    assertEquals(catalog.plugins, ["mpa", "mpb", "mcp"], "el propio plugin MCP tambien publica (su catalogo)");
    const admin = catalog.herramientas.find((h) => h.nombre === "mpb_admin");
    assertEquals(admin?.accion, "mpb.administrar", "la seguridad es la de su ruta");
    assertEquals(admin?.pidePermisos, true);
  } finally {
    await close();
  }
});

Deno.test("mcp por plugin: el consumidor apaga uno con false y personaliza otro", async () => {
  const a = pluginPrueba("mpa", { acciones: ["listar"] });
  const b = pluginPrueba("mpb", {});
  const { router, cerrar: close } = await mount([a, b], { plugins: { mpb: false, mpa: { acciones: ["ver"] } } });
  try {
    const todas = await tools(router);
    assert(todas.includes("mpa_notas_ver") && !todas.includes("mpa_notas_listar"), "la definacion del consumidor manda");
    assert(!todas.some((n) => n.startsWith("mpb_")), "false apaga el plugin");
    const cat: McpCatalog = await (await router.fetch(new Request("http://t/mcp/catalogo"))).json();
    assertEquals(cat.plugins, ["mpa", "mcp"]);
  } finally {
    await close();
  }
});

Deno.test("mcp por plugin: herramientas propias con handler heredan la seguridad de su ruta o de su action; cfg.extra", async () => {
  const def = pluginPrueba("mpd", {
    entidades: [],
    procedimientos: [],
    herramientas: [
      { nombre: "eco", ruta: "admin", handler: (args) => args },
      { nombre: "ver", action: "mpd.ver", soloLectura: true, handler: () => "visto" },
      { nombre: "libre", handler: () => 1 },
    ],
  });
  const { router, cerrar: close } = await mount([def], { plugins: { mpd: true }, extra: [{ nombre: "hora", action: "sistema.hora", handler: () => "ya" }] });
  try {
    const cat: McpCatalog = await (await router.fetch(new Request("http://t/mcp/catalogo"))).json();
    const por = new Map(cat.herramientas.map((h) => [h.nombre, h]));
    assertEquals(por.get("mpd_eco")?.accion, "mpd.administrar");
    assertEquals(por.get("mpd_ver")?.accion, "mpd.ver");
    assertEquals(por.get("mpd_libre")?.requiereSesion, true, "sin ruta ni action: sesión, nunca pública");
    assertEquals(por.get("mpd_libre")?.pidePermisos, false);
    assertEquals(por.get("hora")?.plugin, null);
    assertEquals(por.get("hora")?.accion, "sistema.hora");
  } finally {
    await close();
  }
});

Deno.test("mcp por plugin: pedir con true un plugin sin MCP (o no montado) detiene el arranque", () => {
  registry.secure(null);
  const db = sqliteDatabase();
  const without = createServer(pluginPrueba("mpe"), { db });
  const mcp = createServer(mcpServer, { db, cfg: { plugins: { mpe: true } } });
  assertThrows(() => createRouter([], { plugins: [without, mcp] }), Error, "no declara MCP");
  const mcp2 = createServer(mcpServer, { db, cfg: { plugins: { fantasma: true } } });
  assertThrows(() => createRouter([], { plugins: [mcp2] }), Error, "no está montado");
  registry.secure(null);
});

Deno.test("mcp por plugin: apagar con false un plugin que no declara MCP no es un error", async () => {
  const { router, cerrar: close } = await mount([pluginPrueba("mpf")], { plugins: { mpf: false } });
  try {
    const cat: McpCatalog = await (await router.fetch(new Request("http://t/mcp/catalogo"))).json();
    assertEquals(cat.plugins, ["mcp"], "el plugin MCP sigue registrado; el otro, apagado");
    assert(!cat.herramientas.some((h) => h.nombre.startsWith("mpf_")), "el plugin apagado no publica herramientas");
  } finally {
    await close();
  }
});

/** Los plugins de DER con MCP (su JSON transversal y su def MCP). */
const CON_MCP: [string, string][] = [
  ["01-system/sis-apps", "appsPlugin"],
  ["01-system/sis-mcp", "mcpPlugin"],
  ["01-system/sis-views", "vistasPlugin"],
  ["01-system/sis-voice", "vozPlugin"],
  ["02-identity/id-identity", "identity"],
  ["02-identity/id-permissions", "permisosPlugin"],
  ["02-identity/id-roles", "rolesPlugin"],
  ["05-operations-and-payments/pag-payments", "pagosPlugin"],
  ["05-operations-and-payments/ops-tks", "tksPlugin"],
  ["01-system/sis-errors", "erroresPlugin"],
  ["05-operations-and-payments/ops-penalizaciones", "penalizacionesPlugin"],
  ["03-communication/com-messages", "mensajesPlugin"],
  ["03-communication/com-reactions", "reaccionesPlugin"],
  ["03-communication/com-ratings", "calificacionesPlugin"],
  ["03-communication/com-notifications", "notificacionesPlugin"],
  ["03-communication/com-attention", "atencionPlugin"],
  ["04-data/dat-rag", "ragPlugin"],
  ["04-data/dat-files", "archivosPlugin"],
];

/** Los `rootPaths` que declara el `server.ts` del plugin (las rutas de raíz, donde vive el MCP). */
function rootPathsOfServer(ofServer: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const value of Object.values(ofServer)) {
    if (!value || typeof value !== "object") continue;
    const root = value as { rootPaths?: unknown };
    if (!root.rootPaths || typeof root.rootPaths !== "object") continue;
    for (const [name, route] of Object.entries(root.rootPaths as Record<string, unknown>)) out[name] = route;
  }
  return out;
}

/** El `McpPluginDef` de un plugin: lo declara su `PluginDef` (el `index.ts`), su `schemas.ts` o su `ServerPluginDef` (el `server.ts`). */
async function mcpOf(base: string, plugin: unknown): Promise<McpPluginDef | undefined> {
  const def = plugin as PluginDef;
  if (def.mcp) return def.mcp;
  const mod: Record<string, unknown> = await import(`${base}/schemas.ts`);
  const mcp = mod["mcp"] as McpPluginDef | undefined;
  if (mcp) return mcp;
  const server: Record<string, unknown> = await import(`${base}/server.ts`);
  for (const value of Object.values(server)) {
    if (!value || typeof value !== "object") continue;
    const of = (value as { mcp?: McpPluginDef }).mcp;
    if (of) return of;
  }
  return undefined;
}

Deno.test("guardián: el MCP de DER sólo nombra entidades y procedimientos que su plugin tiene", async () => {
  const malos: string[] = [];
  for (const [dir, exportado] of CON_MCP) {
    const base = `@Jeff-Aporta/DER/src/03-plugins/${dir}`;
    const index: Record<string, unknown> = await import(`${base}/index.ts`);
    const plugin = index[exportado];
    if (!plugin || typeof plugin !== "object") {
      malos.push(`${dir}: no exporta ${exportado}`);
      continue;
    }
    const def: PluginDef = { name: "x", ...plugin };
    const mcp = await mcpOf(base, plugin);
    if (!mcp) {
      malos.push(`${dir}: no declara MCP`);
      continue;
    }
    const entities = Object.keys(def.entities ?? {});
    const ofServer: Record<string, unknown> = await import(`${base}/server.ts`);
    const rootPaths = Object.keys({
      ...(def.rootPaths ?? {}),
      ...rootPathsOfServer(ofServer),
    });
    const procs = [
      ...Object.keys(def.irregularPaths ?? {}),
      ...rootPaths,
      ...Object.values(def.entities ?? {}).flatMap((e) => Object.keys(e.paths ?? {})),
    ];
    for (const e of mcp.entidades === true ? [] : mcp.entidades ?? []) if (!entities.includes(e)) malos.push(`${dir}: entidad ${e}`);
    for (const p of mcp.procedimientos === true ? [] : mcp.procedimientos ?? []) if (!procs.includes(p)) malos.push(`${dir}: procedimiento ${p}`);
  }
  assertEquals(malos, []);
});
