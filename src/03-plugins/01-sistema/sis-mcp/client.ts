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
import { listar, nonNullable, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import { BASE_OCULTA } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { aprobarMcp, descartarMcp, propuestaMcp, herramientasMcp, inicializarMcp, llamarMcp, peticionMcp, recursosMcp } from "./fns/cliente.ts";
import type { McpAprobacion, McpHerramienta, McpPropuesta, McpRecurso, McpResultado, McpServidor } from "./schemas.ts";
import { MCP_RUTA, MCP_RUTA_PROPUESTAS } from "./schemas.ts";

export * from "./schemas.ts";

/** JSON transversal del MCP: la ruta del endpoint en la raiz del origen y las operaciones del cliente. */
export const mcpPlugin: PluginDef = {
  name: "mcp",
  description: "Expone el API como servidor MCP (Model Context Protocol, JSON-RPC) en la raíz del origen: las herramientas se generan solas de las rutas del API y de las propias que declara el consumidor.",
  singular: "mcp",
  plural: "mcp",
  groups: { propuestas: { name: "Propuestas", description: "Lo que el modelo propone hacer y la persona aprueba o descarta." } },
  entities: {
    propuestas: {
      name: "McpPropuesta",
      singular: "mcppropuesta",
      plural: "mcppropuestas",
      table: "sis_mcp_propuestas",
      description: "Un cambio propuesto por el modelo: sus pasos, de quién es, hasta cuándo vale y cómo acabó.",
      groups: ["propuestas"],
      ...BASE_OCULTA,
      schema: {
        description: "Tabla de propuestas: una fila por propuesta, con sus pasos y el resultado de aprobarla.",
        columns: {
          ipropuesta: { type: "uuid", pk, listar, description: "Id de la propuesta." },
          iusuario: { type: "string", length: 120, nonNullable, listar, description: "Persona que la pidió: solo ella la ve y la aprueba." },
          alcance: { type: "string", length: 200, nonNullable, description: "App y empresa donde se pidió; desde otra no se puede aprobar." },
          pasos: { type: "json", nonNullable, description: "Los pasos en orden: acción, datos, resumen, antes y después." },
          huella: { type: "string", length: 64, nonNullable, description: "Huella de cómo estaban los registros al proponer; si cambia, la propuesta ya no vale." },
          estado: { type: "string", length: 20, nonNullable, listar, description: "Estado: `pendiente`, `ejecutando`, `hecha`, `a_medias`, `fallida`, `descartada` o `caducada`." },
          caduca: { type: "datetime", nonNullable, listar, description: "Hasta cuándo se puede aprobar." },
          fhcre: { type: "datetime", nonNullable, listar, description: "Cuándo se propuso." },
          fhresuelta: { type: "datetime", description: "Cuándo cambió de estado por última vez." },
          resultado: { type: "json", description: "Cómo acabó cada paso al ejecutarse." },
        },
      },
    },
  },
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
    verPropuesta: {
      method: "GET",
      path: `${MCP_RUTA_PROPUESTAS}/{id}`,
      description: "Devuelve una propuesta de la persona de la sesión: sus pasos, el antes y el después, y su estado.",
      security: { protected: true },
      returns: "json",
      action: {
        /** `GET mcp/propuestas/{id}`: la propuesta, con su estado. */
        fn: async function propuesta(this: ClientPlugin, id: string): Promise<McpPropuesta> {
          const r = await propuestaMcp(this, id);
          return r;
        },
        nombre: "propuesta",
      },
    },
    aprobarPropuesta: {
      method: "POST",
      path: `${MCP_RUTA_PROPUESTAS}/{id}/aprobar`,
      description: "Ejecuta la propuesta con los permisos de quien aprueba, una sola vez. Contesta 409 si caducó, si el dato ya cambió o si falta confirmar algo delicado (`confirmar: true`).",
      security: { protected: true },
      returns: "json",
      action: {
        /** `POST mcp/propuestas/{id}/aprobar`: ejecuta la propuesta (con `confirmar` si es delicada). */
        fn: async function aprobar(this: ClientPlugin, id: string, confirmar?: boolean): Promise<McpAprobacion> {
          const r = await aprobarMcp(this, id, confirmar);
          return r;
        },
        nombre: "aprobar",
      },
    },
    descartarPropuesta: {
      method: "POST",
      path: `${MCP_RUTA_PROPUESTAS}/{id}/descartar`,
      description: "Descarta la propuesta sin ejecutar nada; ya no se podrá aprobar.",
      security: { protected: true },
      returns: "json",
      action: {
        /** `POST mcp/propuestas/{id}/descartar`: deja de valer. */
        fn: async function descartar(this: ClientPlugin, id: string): Promise<McpAprobacion> {
          const r = await descartarMcp(this, id);
          return r;
        },
        nombre: "descartar",
      },
    },
  },
};
