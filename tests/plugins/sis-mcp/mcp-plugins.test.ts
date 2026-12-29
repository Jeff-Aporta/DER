/**
 * MCP por plugin: cada plugin declara en su `mcp.ts` lo que publica y sis-mcp actúa de registro (`cfg.plugins`).
 *
 * - `POST /mcp` agrega los plugins registrados; `POST /mcp/{plugin}` sirve sólo uno; `GET /mcp/catalogo` lista todo.
 * - Inferencias: lo omitido en el `mcp.ts` = todo lo del plugin. La seguridad de cada herramienta es la de su ruta.
 * - Un plugin pedido con `true` sin MCP (ni en su `PluginDef` ni en su `ServerPluginDef`) detiene el arranque (`createRouter` lanza).
 * - Guardián: el MCP de DER sólo nombra entidades y procedimientos que su plugin tiene.
 */
import { assert, assertEquals, assertThrows } from "@std/assert";
import { administrable, autoincrement, exposed, listar, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { McpPluginDef, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import type { ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { mcpServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/index.ts";
import type { McpCatalogo } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/index.ts";

/** Un plugin de prueba con una entidad, dos procedimientos y (si se pide) su `mcp.ts`. */
function pluginPrueba(nombre: string, mcp?: McpPluginDef): ServerPluginDef {
  return {
    name: nombre,
    entities: {
      notas: {
        name: `${nombre}.nota`,
        singular: `${nombre}_nota`,
        plural: `${nombre}_notas`,
        security: false,
        exposed,
        administrable,
        schema: { columns: { id: { type: "int", pk, autoincrement, listar }, texto: { type: "string", length: 80, listar } } },
      },
    },
    irregularPaths: {
      resumen: { method: "GET", path: `${nombre}/resumen`, handler: () => ({ ok: true }) },
      admin: { method: "POST", path: `${nombre}/admin`, security: { action: `${nombre}.administrar` }, handler: () => ({ ok: true }) },
    },
    ...(mcp ? { mcp } : {}),
  };
}

/** Monta los plugins y sis-mcp con su cfg (sin sesión exigida: se prueba el catálogo, no la autenticación). */
async function montar(defs: ServerPluginDef[], cfg: Record<string, unknown>) {
  registry.secure(null);
  const db = sqliteDatabase();
  const plugins = defs.map((d) => createServer(d, { db }));
  const mcp = createServer(mcpServer, { db, cfg: { requiereSesion: false, ...cfg } });
  const router = createRouter([], { basePath: "/api", plugins: [...plugins, mcp] });
  await router.seed();
  const cerrar = async () => {
    registry.secure(null);
    await db.destroy();
  };
  return { router, cerrar };
}

/** Los nombres de las herramientas que lista un endpoint MCP. */
async function herramientas(router: { fetch(req: Request): Promise<Response> }, ruta = "mcp"): Promise<string[]> {
  const res = await router.fetch(new Request(`http://t/${ruta}`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  }));
  const cuerpo: { result?: { tools: { name: string }[] } } = await res.json();
  return (cuerpo.result?.tools ?? []).map((t) => t.name).sort();
}

Deno.test("mcp por plugin: por defecto se registran TODOS los plugins que declaran MCP", async () => {
  const a = pluginPrueba("mpa", { acciones: ["listar"], procedimientos: ["resumen"] });
  const b = pluginPrueba("mpb", { fichas: { mpb_notas_crear: { resumen: "Crear la nota {texto}" }, admin: { resumen: "Administrar" } } });
  const c = pluginPrueba("mpc");
  const { router, cerrar } = await montar([a, b, c], {});
  try {
    const todas = await herramientas(router);
    assert(todas.includes("mpa_notas_listar") && todas.includes("mpa_notas_consultar"), todas.join(","));
    assert(!todas.includes("mpa_notas_crear"), "acciones filtra el CRUD");
    assert(todas.includes("mpa_resumen") && !todas.includes("mpa_admin"), "procedimientos filtra");
    assert(todas.includes("mpb_notas_crear") && todas.includes("mpb_admin"), "sin filtros = todo lo del plugin que tiene ficha");
    assert(!todas.includes("mpb_notas_borrar"), "una escritura sin ficha no se publica");
    assert(!todas.some((n) => n.startsWith("mpc_")), "un plugin sin MCP no se registra (y no es un error)");
    const soloB = await herramientas(router, "mcp/mpb");
    assert(soloB.length > 0 && soloB.every((n) => n.startsWith("mpb_")), soloB.join(","));
    const cat = await router.fetch(new Request("http://t/mcp/catalogo"));
    const catalogo: McpCatalogo = await cat.json();
    assertEquals(catalogo.modo, "plugins");
    assertEquals(catalogo.plugins, ["mpa", "mpb", "mcp"], "el propio plugin MCP tambien publica (su catalogo)");
    const admin = catalogo.herramientas.find((h) => h.nombre === "mpb_admin");
    assertEquals(admin?.accion, "mpb.administrar", "la seguridad es la de su ruta");
    assertEquals(admin?.pidePermisos, true);
  } finally {
    await cerrar();
  }
});

Deno.test("mcp por plugin: el consumidor apaga uno con false y personaliza otro", async () => {
  const a = pluginPrueba("mpa", { acciones: ["listar"] });
  const b = pluginPrueba("mpb", {});
  const { router, cerrar } = await montar([a, b], { plugins: { mpb: false, mpa: { acciones: ["ver"] } } });
  try {
    const todas = await herramientas(router);
    assert(todas.includes("mpa_notas_ver") && !todas.includes("mpa_notas_listar"), "la definacion del consumidor manda");
    assert(!todas.some((n) => n.startsWith("mpb_")), "false apaga el plugin");
    const cat: McpCatalogo = await (await router.fetch(new Request("http://t/mcp/catalogo"))).json();
    assertEquals(cat.plugins, ["mpa", "mcp"]);
  } finally {
    await cerrar();
  }
});

Deno.test("mcp por plugin: herramientas propias con handler heredan la seguridad de su ruta o de su action; cfg.extra", async () => {
  const def = pluginPrueba("mpd", {
    entidades: [],
    procedimientos: [],
    herramientas: [
      { nombre: "eco", ruta: "admin", soloLectura: true, handler: (args) => args },
      { nombre: "ver", action: "mpd.ver", soloLectura: true, handler: () => "visto" },
      { nombre: "libre", soloLectura: true, handler: () => 1 },
    ],
  });
  const { router, cerrar } = await montar([def], { plugins: { mpd: true }, extra: [{ nombre: "hora", action: "sistema.hora", soloLectura: true, handler: () => "ya" }] });
  try {
    const cat: McpCatalogo = await (await router.fetch(new Request("http://t/mcp/catalogo"))).json();
    const por = new Map(cat.herramientas.map((h) => [h.nombre, h]));
    assertEquals(por.get("mpd_eco")?.accion, "mpd.administrar");
    assertEquals(por.get("mpd_ver")?.accion, "mpd.ver");
    assertEquals(por.get("mpd_libre")?.requiereSesion, true, "sin ruta ni action: sesión, nunca pública");
    assertEquals(por.get("mpd_libre")?.pidePermisos, false);
    assertEquals(por.get("hora")?.plugin, null);
    assertEquals(por.get("hora")?.accion, "sistema.hora");
  } finally {
    await cerrar();
  }
});

Deno.test("mcp por plugin: pedir con true un plugin sin MCP (o no montado) detiene el arranque", () => {
  registry.secure(null);
  const db = sqliteDatabase();
  const sin = createServer(pluginPrueba("mpe"), { db });
  const mcp = createServer(mcpServer, { db, cfg: { plugins: { mpe: true } } });
  assertThrows(() => createRouter([], { plugins: [sin, mcp] }), Error, "no declara MCP");
  const mcp2 = createServer(mcpServer, { db, cfg: { plugins: { fantasma: true } } });
  assertThrows(() => createRouter([], { plugins: [mcp2] }), Error, "no está montado");
  registry.secure(null);
});

Deno.test("mcp por plugin: apagar con false un plugin que no declara MCP no es un error", async () => {
  const { router, cerrar } = await montar([pluginPrueba("mpf")], { plugins: { mpf: false } });
  try {
    const cat: McpCatalogo = await (await router.fetch(new Request("http://t/mcp/catalogo"))).json();
    assertEquals(cat.plugins, ["mcp"], "el plugin MCP sigue registrado; el otro, apagado");
    assert(!cat.herramientas.some((h) => h.nombre.startsWith("mpf_")), "el plugin apagado no publica herramientas");
  } finally {
    await cerrar();
  }
});

/** Los plugins de DER con MCP (su JSON transversal y su def MCP). */
const CON_MCP: [string, string][] = [
  ["01-sistema/sis-apps", "appsPlugin"],
  ["01-sistema/sis-mcp", "mcpPlugin"],
  ["01-sistema/sis-vistas", "vistasPlugin"],
  ["01-sistema/sis-voz", "vozPlugin"],
  ["02-identidad/id-identity", "identity"],
  ["02-identidad/id-permisos", "permisosPlugin"],
  ["02-identidad/id-roles", "rolesPlugin"],
  ["05-operacion-y-pagos/pag-pagos", "pagosPlugin"],
  ["05-operacion-y-pagos/ops-tks", "tksPlugin"],
  ["01-sistema/sis-errores", "erroresPlugin"],
  ["05-operacion-y-pagos/ops-penalizaciones", "penalizacionesPlugin"],
  ["03-comunicacion/com-mensajes", "mensajesPlugin"],
  ["03-comunicacion/com-reacciones", "reaccionesPlugin"],
  ["03-comunicacion/com-calificaciones", "calificacionesPlugin"],
  ["03-comunicacion/com-notificaciones", "notificacionesPlugin"],
  ["03-comunicacion/com-atencion", "atencionPlugin"],
  ["04-datos/dat-rag", "ragPlugin"],
  ["04-datos/dat-plugins", "pluginsPlugin"],
  ["04-datos/dat-archivos", "archivosPlugin"],
];

/** Los `rootPaths` que declara el `server.ts` del plugin (las rutas de raíz, donde vive el MCP). */
function rootPathsDelServer(delServer: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const valor of Object.values(delServer)) {
    if (!valor || typeof valor !== "object") continue;
    const raiz = valor as { rootPaths?: unknown };
    if (!raiz.rootPaths || typeof raiz.rootPaths !== "object") continue;
    for (const [nombre, ruta] of Object.entries(raiz.rootPaths as Record<string, unknown>)) out[nombre] = ruta;
  }
  return out;
}

/** El `McpPluginDef` de un plugin: lo declara su `PluginDef` (el `index.ts`), su `schemas.ts` o su `ServerPluginDef` (el `server.ts`). */
async function mcpDe(base: string, plugin: unknown): Promise<McpPluginDef | undefined> {
  const def = plugin as PluginDef;
  if (def.mcp) return def.mcp;
  const mod: Record<string, unknown> = await import(`${base}/schemas.ts`);
  const mcp = mod["mcp"] as McpPluginDef | undefined;
  if (mcp) return mcp;
  const servidor: Record<string, unknown> = await import(`${base}/server.ts`);
  for (const valor of Object.values(servidor)) {
    if (!valor || typeof valor !== "object") continue;
    const del = (valor as { mcp?: McpPluginDef }).mcp;
    if (del) return del;
  }
  return undefined;
}

Deno.test("guardián: el MCP de DER sólo nombra entidades y procedimientos que su plugin tiene", async () => {
  const malos: string[] = [];
  for (const [dir, exportado] of CON_MCP) {
    const base = `@Jeff-Aporta/DER/src/03-plugins/${dir}`;
    const indice: Record<string, unknown> = await import(`${base}/index.ts`);
    const plugin = indice[exportado];
    if (!plugin || typeof plugin !== "object") {
      malos.push(`${dir}: no exporta ${exportado}`);
      continue;
    }
    const def: PluginDef = { name: "x", ...plugin };
    const mcp = await mcpDe(base, plugin);
    if (!mcp) {
      malos.push(`${dir}: no declara MCP`);
      continue;
    }
    const entidades = Object.keys(def.entities ?? {});
    const delServer: Record<string, unknown> = await import(`${base}/server.ts`);
    const rootPaths = Object.keys({
      ...(def.rootPaths ?? {}),
      ...rootPathsDelServer(delServer),
    });
    const procs = [
      ...Object.keys(def.irregularPaths ?? {}),
      ...rootPaths,
      ...Object.values(def.entities ?? {}).flatMap((e) => Object.keys(e.paths ?? {})),
    ];
    for (const e of mcp.entidades === true ? [] : mcp.entidades ?? []) if (!entidades.includes(e)) malos.push(`${dir}: entidad ${e}`);
    for (const p of mcp.procedimientos === true ? [] : mcp.procedimientos ?? []) if (!procs.includes(p)) malos.push(`${dir}: procedimiento ${p}`);
  }
  assertEquals(malos, []);
});
