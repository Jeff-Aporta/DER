/**
 * Plugin MCP (Model Context Protocol): el JSON TRANSVERSAL (lo que comparten el cliente y el servidor).
 *
 * - El endpoint se monta en la RAÍZ del origen (fuera del `basePath` del API): por defecto `POST /mcp`, y la ruta se
 *   personaliza con `cfg.ruta` (el servidor la aplica al arrancar).
 * - Del lado del servidor, este JSON solo declara la ruta: las HERRAMIENTAS se generan solas de las rutas que el
 *   API publica (el CRUD de cada entidad y sus procedimientos) y de las herramientas propias que declara el
 *   consumidor en su configuracion.
 * - Del lado del cliente, las acciones hablan JSON-RPC con el servidor MCP: listar herramientas, llamarlas, listar
 *   recursos e inicializar la sesion (la logica, en `cliente.ts`).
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
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { herramientasMcp, inicializarMcp, llamarMcp, peticionMcp, recursosMcp } from "./fns/cliente.ts";
import type { McpHerramienta, McpRecurso, McpResultado, McpServidor } from "./schemas.ts";
import { MCP_RUTA } from "./schemas.ts";

export * from "./schemas.ts";

/** JSON transversal del MCP: la ruta del endpoint en la raiz del origen y las operaciones del cliente. */
export const mcpPlugin: PluginDef = {
  name: "mcp",
  description: "Expone el API como servidor MCP (Model Context Protocol, JSON-RPC) en la raíz del origen: las herramientas se generan solas de las rutas del API y de las propias que declara el consumidor.",
  singular: "mcp",
  plural: "mcp",
  rootPaths: {
    mcp: {
      method: "POST",
      path: MCP_RUTA,
      description: "Endpoint JSON-RPC del servidor MCP: inicializar, listar y llamar herramientas, y listar recursos. Con `/mcp/<plugin>` limita el catálogo a un plugin.",
      security: "public",
      returns: "json",
      action: {
        /** Envia una peticion JSON-RPC al servidor MCP y devuelve su `result` (si hay error, lo lanza). Con `plugin`, habla con `/mcp/<plugin>` (solo el catalogo de ese plugin). */
        fn: async function peticion(this: ClientPlugin, metodo: string, params?: Record<string, unknown>, plugin?: string): Promise<unknown> {
          const r = await peticionMcp(this, metodo, params, plugin);
          return r;
        },
        nombre: "peticion",
      },
      variant: {
        /** `initialize`: lo que el servidor MCP dice de si mismo (version, capacidades y como usarlo). */
        async inicializar(this: ClientPlugin, plugin?: string): Promise<McpServidor> {
          const r = await inicializarMcp(this, plugin);
          return r;
        },
        /** `tools/list`: las herramientas que publica el servidor (todas, o solo las de `plugin`). */
        async herramientas(this: ClientPlugin, plugin?: string): Promise<McpHerramienta[]> {
          const r = await herramientasMcp(this, plugin);
          return r;
        },
        /** `tools/call`: llama una herramienta del servidor y devuelve su resultado. */
        async llamar(this: ClientPlugin, nombre: string, argumentos?: Record<string, unknown>, plugin?: string): Promise<McpResultado> {
          const r = await llamarMcp(this, nombre, argumentos, plugin);
          return r;
        },
        /** `resources/list`: los recursos que se pueden leer del servidor (todos, o solo los de `plugin`). */
        async recursos(this: ClientPlugin, plugin?: string): Promise<McpRecurso[]> {
          const r = await recursosMcp(this, plugin);
          return r;
        },
      },
    },
  },
};
