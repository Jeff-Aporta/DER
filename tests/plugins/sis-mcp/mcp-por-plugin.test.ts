/**
 * El MCP de CADA plugin de DER, probado: `tools/list` lo lista y una llamada lo ejecuta.
 *
 * - Se montan TODOS los plugins de DER (con su configuracion minima), el plugin de identidad (para tener sesion) y
 *   el plugin MCP; se pide `tools/list` y se llama a una herramienta de cada plugin: el MCP responde (no es un error
 *   de autorizacion ni de protocolo).
 * - La sesion es la del admin que siembra el plugin de identidad (el mismo camino que un bot con credencial).
 */
import { assert, assertEquals } from "@std/assert";
import { createRouter, createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/index.ts";
import { sqliteDatabase } from "@Jeff-Aporta/DER/src/02-controllers/server/sqlite.ts";
import { identityServer } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-identity/index.ts";
import { accionesSinFicha, catalogoHerramientas, mcpServer } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/index.ts";
import type { ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";

/** Un plugin de DER: su carpeta, el export de su `server.ts`, su configuracion minima y la herramienta que se llama. */
type Caso = { dir: string; export: string; cfg?: Record<string, unknown>; herramienta: string; args?: Record<string, unknown>; montar?: boolean; cabeceras?: Record<string, string> };

const CASOS: Caso[] = [
  { dir: "01-sistema/sis-apps", export: "appsServer", herramienta: "apps_listarApps" },
  { dir: "01-sistema/sis-disparadores", export: "disparadoresServer", herramienta: "disparadores_estadoDisparadores" },
  { dir: "01-sistema/sis-errores", export: "erroresServer", cfg: { secret: "secreto-de-prueba" }, herramienta: "errores_listar" },
  { dir: "01-sistema/sis-historial", export: "historialServer", herramienta: "historial_historial" },
  { dir: "01-sistema/sis-vistas", export: "vistasServer", herramienta: "vistas_vista", args: { nombre: "panel" } },
  { dir: "01-sistema/sis-voz", export: "vozServer", cfg: { porDefecto: { motor: "prueba", voz: "suave" } }, herramienta: "voz_config", args: { iapp: "prueba" } },
  { dir: "02-identidad/id-identity", export: "identityServer", herramienta: "usuarios_listar", montar: false },
  { dir: "02-identidad/id-permisos", export: "permisosServer", cfg: { roles: [{ clave: "admin", nombre: "Administrador", descripcion: "Rol de prueba", etiqueta: "admin", nivel: 100, permisos: "*" }], admins: ["admin"], rolAdmin: "admin" }, herramienta: "permisos_mios" },
  { dir: "02-identidad/id-roles", export: "rolesServer", herramienta: "roles_mios" },
  { dir: "03-comunicacion/com-atencion", export: "atencionServer", herramienta: "atencion_capacidades" },
  { dir: "03-comunicacion/com-calificaciones", export: "calificacionesServer", herramienta: "calificaciones_listar" },
  { dir: "03-comunicacion/com-mensajes", export: "mensajesServer", herramienta: "mensajes_listar" },
  { dir: "03-comunicacion/com-notificaciones", export: "notificacionesServer", herramienta: "notificaciones_avisos" },
  { dir: "03-comunicacion/com-reacciones", export: "reaccionesServer", herramienta: "reacciones_listar" },
  { dir: "04-datos/dat-archivos", export: "archivosServer", cfg: { secret: "secreto-de-prueba" }, herramienta: "archivos_s_listar" },
  { dir: "04-datos/dat-cdn", export: "cdnServer", herramienta: "cdn_archivo", args: { prefijo: "docs", ruta: "a.txt" } },
  { dir: "04-datos/dat-cuturl", export: "cuturlServer", herramienta: "cuturl_listar" },
  { dir: "04-datos/dat-embeddings", export: "embeddingsServer", cfg: { modelos: { bge: { id: "prueba", dims: 8, proveedor: "prueba" } } }, herramienta: "embeddings_reglas" },
  { dir: "04-datos/dat-rag", export: "ragServer", herramienta: "rag_listar" },
  { dir: "05-operacion-y-pagos/ops-penalizaciones", export: "penalizacionesServer", herramienta: "penalizaciones_listar" },
  { dir: "05-operacion-y-pagos/ops-tks", export: "tksServer", herramienta: "tks_s_listar" },
  { dir: "05-operacion-y-pagos/pag-pagos", export: "pagosServer", herramienta: "pagos_listarPagos", cabeceras: { "x-app": "prueba" } },
];

/** El secreto del admin de la prueba (el identity exige 32 caracteres). */
const SECRETO = "secreto-de-prueba-de-32-caracteres-minimo";
/** El admin que siembra el plugin de identidad (para tener sesion en las llamadas). */
const ADMIN = { usuario: "admin", password: "admin12345" };

/** La respuesta JSON-RPC del servidor MCP. */
type Respuesta = { result?: { tools?: { name: string }[]; content?: { type: string; text: string }[]; isError?: boolean }; error?: { message: string } };

/** Una peticion JSON-RPC al endpoint MCP (con el token de la sesion). */
async function jsonRpc(router: { fetch(req: Request): Promise<Response> }, metodo: string, params?: Record<string, unknown>, token = "", cabeceras: Record<string, string> = {}): Promise<Respuesta> {
  const res = await router.fetch(new Request("http://t/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...cabeceras },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: metodo, ...(params ? { params } : {}) }),
  }));
  return await res.json() as Respuesta;
}

/** El token del admin (la sesion con la que se llaman las herramientas protegidas). */
async function tokenDe(router: { fetch(req: Request): Promise<Response> }): Promise<string> {
  const res = await router.fetch(new Request("http://t/api/usuarios/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(ADMIN),
  }));
  assertEquals(res.status, 200, "el admin de la prueba no puede iniciar sesion");
  const cuerpo = await res.json() as { token: string };
  return cuerpo.token;
}

Deno.test("mcp por plugin: cada plugin lista sus herramientas y ejecuta una", async () => {
  const db = sqliteDatabase();
  try {
    const plugins = [];
    for (const caso of CASOS) {
      if (caso.montar === false) continue;
      const mod = await import(`@Jeff-Aporta/DER/src/03-plugins/${caso.dir}/server.ts`) as Record<string, unknown>;
      const def = mod[caso.export] as never;
      assert(def, `${caso.dir}: no exporta ${caso.export}`);
      plugins.push(createServer(def, { db, cfg: caso.cfg ?? {} }));
    }
    const auth = createServer(identityServer, { db, cfg: { secret: SECRETO, admin: ADMIN } });
    const mcp = createServer(mcpServer, { db, cfg: { requiereSesion: false } });
    const router = createRouter([], { basePath: "/api", plugins: [auth, ...plugins, mcp] });
    await router.seed();
    const token = await tokenDe(router);

    const listado = await jsonRpc(router, "tools/list", undefined, token);
    const herramientas = listado.result?.tools ?? [];
    assert(herramientas.length > 0, `no lista herramientas: ${JSON.stringify(listado).slice(0, 300)}`);

    for (const caso of CASOS) {
      assert(
        herramientas.some((h) => h.name === caso.herramienta),
        `${caso.dir}: no lista «${caso.herramienta}»`,
      );
      const llamada = await jsonRpc(router, "tools/call", { name: caso.herramienta, arguments: caso.args ?? {} }, token, caso.cabeceras ?? {});
      assert(!llamada.error, `${caso.dir}: la llamada fallo: ${llamada.error?.message ?? ""}`);
      const contenido = llamada.result?.content ?? [];
      assert(contenido.length > 0, `${caso.dir}: la llamada no devolvio contenido`);
      assertEquals(llamada.result?.isError ?? false, false, `${caso.dir}: la llamada dio error: ${contenido[0]?.text ?? ""}`);
    }
  } finally {
    await db.destroy();
  }
});

/** Los `server.ts` de todos los plugins del repo (salen de la carpeta: uno nuevo entra solo). */
async function pluginsConMcp(): Promise<{ dir: string; def: ServerPluginDef }[]> {
  const raiz = new URL("../../../src/03-plugins/", import.meta.url);
  const out: { dir: string; def: ServerPluginDef }[] = [];
  for (const grupo of Deno.readDirSync(raiz)) {
    if (!grupo.isDirectory) continue;
    for (const p of Deno.readDirSync(new URL(`${grupo.name}/`, raiz))) {
      const dir = `${grupo.name}/${p.name}`;
      if (!p.isDirectory || p.name === "sis-mcp") continue;
      const mod = await import(`@Jeff-Aporta/DER/src/03-plugins/${dir}/server.ts`) as Record<string, unknown>;
      const def = Object.entries(mod).find(([k, v]) => k.endsWith("Server") && typeof v === "object" && v !== null && "name" in v)?.[1] as ServerPluginDef | undefined;
      if (def?.mcp) out.push({ dir, def });
    }
  }
  return out;
}

Deno.test("mcp por plugin: toda acción de escritura tiene su ficha o el motivo de no tenerla", async () => {
  const db = sqliteDatabase();
  const fallos: string[] = [];
  try {
    const todos = await pluginsConMcp();
    assert(todos.length >= CASOS.length - 1, `solo se hallaron ${todos.length} plugins`);
    for (const { dir, def } of todos) {
      const caso = CASOS.find((c) => c.dir === dir);
      const cfg = def.name === identityServer.name ? { secret: SECRETO, admin: ADMIN } : caso?.cfg ?? {};
      const router = createRouter([], { basePath: "/api", plugins: [createServer(def, { db, cfg }), createServer(mcpServer, { db, cfg: { requiereSesion: false } })] });
      fallos.push(...accionesSinFicha(router, {}, {}).map((n) => `${dir}: «${n}» no tiene ficha`));
      const usadas = new Set<string>();
      for (const h of catalogoHerramientas(router, {}, {}, def.name)) {
        const { name, title = "", inputSchema } = h.herramienta;
        for (const clave of [name, title]) if (def.mcp?.fichas?.[clave]) usadas.add(clave);
        const campos = Object.keys(inputSchema.properties ?? {});
        for (const [, campo = ""] of (h.ficha?.resumen ?? "").matchAll(/\{(\w+)\}/g)) if (!campos.includes(campo)) fallos.push(`${dir}: el resumen de «${name}» cita {${campo}}, que no está en su entrada`);
        if (h.ficha?.objetivo && !router.routes.some((r) => r.method === "GET" && r.path === h.objetivo)) fallos.push(`${dir}: el objetivo de «${name}» (${h.objetivo}) no es una ruta GET`);
      }
      fallos.push(...Object.keys(def.mcp?.fichas ?? {}).filter((k) => !usadas.has(k)).map((k) => `${dir}: la ficha «${k}» no es de ninguna acción`));
    }
  } finally {
    await db.destroy();
  }
  assertEquals(fallos, []);
});
