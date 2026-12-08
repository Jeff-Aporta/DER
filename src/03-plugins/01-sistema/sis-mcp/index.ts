/**
 * Plugin MCP (Model Context Protocol): el JSON TRANSVERSAL (lo que comparten el cliente y el servidor).
 *
 * - El endpoint se monta en la RAÍZ del origen (fuera del `basePath` del API): por defecto `POST /mcp`, y la ruta se
 *   personaliza con `cfg.ruta` (el servidor la aplica al arrancar).
 * - Del lado del servidor, este JSON solo declara la ruta: las HERRAMIENTAS se generan solas de las rutas que el
 *   API publica (el CRUD de cada entidad y sus procedimientos) y de las herramientas propias que declara el
 *   consumidor en su configuracion.
 * - Del lado del cliente, las `ops` hablan JSON-RPC con el servidor MCP: listar herramientas, llamarlas, listar
 *   recursos e inicializar la sesion.
 *
 * ```ts
 * // servidor
 * const mcp = createServer(mcpServer, { db, cfg: { ruta: "/mcp", claves: { "clave-del-bot": { nombre: "bot", rol: "admin" } } } });
 * const router = createRouter(ctrls, { basePath: "/api", plugins: [auth, mcp] });
 *
 * // cliente (contra el ORIGEN, no contra el basePath del API)
 * const mcp = createClient(mcpPlugin, { baseUrl: "https://api.miapp.com", headers: auth.headers });
 * const lista = await mcp.herramientas();
 * const r = await mcp.llamar("productos_listar", {});
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mcp.md
 */
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { McpHerramienta, McpPeticion, McpRecurso, McpRespuesta, McpResultado, McpServidor } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/schemas.ts";
import { VERSION_MCP_CLIENTE } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/schemas.ts";

/** El contador de peticiones (el `id` del JSON-RPC). */
let contador = 0;

/** JSON transversal del MCP: la ruta del endpoint en la raiz del origen y las operaciones del cliente. */
export const mcpPlugin: PluginDef = {
  name: "mcp",
  singular: "mcp",
  plural: "mcp",
  mcp: { entidades: [], procedimientos: ["mcp", "mcpDePlugin", "catalogo", "oauth"] },
  rootPaths: {
    mcp: {
      method: "POST",
      path: "mcp",
      security: "public",
      returns: "json",
      ops: {
        /** Envia una peticion JSON-RPC al servidor MCP y devuelve su `result` (si hay error, lo lanza). Con `plugin`, habla con `/mcp/<plugin>` (solo el catalogo de ese plugin). */
        async peticion(this: ClientPlugin, metodo: string, params?: Record<string, unknown>, plugin?: string): Promise<unknown> {
          const base = String(this.cfg?.["ruta"] ?? "mcp").replace(/^\/+/, "");
          const ruta = plugin ? `${base}/${plugin}` : base;
          const id = ++contador;
          const cuerpo: McpPeticion = {
            jsonrpc: "2.0",
            id,
            method: metodo,
            params: { ...(params ?? {}), _meta: { "io.modelcontextprotocol/protocolVersion": VERSION_MCP_CLIENTE } },
          };
          const headers: Record<string, string> = {
            accept: "application/json, text/event-stream",
            "mcp-protocol-version": VERSION_MCP_CLIENTE,
            "mcp-method": metodo,
          };
          const nombre = params?.["name"];
          if (typeof nombre === "string") headers["mcp-name"] = nombre;
          const res = await this.request("POST", ruta, cuerpo, { headers });
          const datos = (await res.json()) as McpRespuesta;
          if (datos?.error) throw new HttpError(400, datos.error.message);
          return datos?.result;
        },
        /** `initialize`: lo que el servidor MCP dice de si mismo (version, capacidades y como usarlo). */
        async inicializar(this: ClientPlugin, plugin?: string): Promise<McpServidor> {
          return (await this["peticion"]("initialize", {
            protocolVersion: VERSION_MCP_CLIENTE,
            capabilities: {},
            clientInfo: { name: "der", version: "1.0.0" },
          }, plugin)) as McpServidor;
        },
        /** `tools/list`: las herramientas que publica el servidor (todas, o solo las de `plugin`). */
        async herramientas(this: ClientPlugin, plugin?: string): Promise<McpHerramienta[]> {
          const r = (await this["peticion"]("tools/list", {}, plugin)) as { tools?: McpHerramienta[] };
          return r?.tools ?? [];
        },
        /** `tools/call`: llama una herramienta del servidor y devuelve su resultado. */
        async llamar(this: ClientPlugin, nombre: string, argumentos?: Record<string, unknown>, plugin?: string): Promise<McpResultado> {
          return (await this["peticion"]("tools/call", { name: nombre, arguments: argumentos ?? {} }, plugin)) as McpResultado;
        },
        /** `resources/list`: los recursos que se pueden leer del servidor (todos, o solo los de `plugin`). */
        async recursos(this: ClientPlugin, plugin?: string): Promise<McpRecurso[]> {
          const r = (await this["peticion"]("resources/list", {}, plugin)) as { resources?: McpRecurso[] };
          return r?.resources ?? [];
        },
      },
    },
  },
};
