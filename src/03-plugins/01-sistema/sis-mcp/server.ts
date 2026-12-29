/**
 * Plugin MCP (server): el endpoint JSON-RPC que publica las rutas del API como HERRAMIENTAS de un modelo.
 *
 * - El endpoint vive en la RAÍZ del origen (`POST /mcp` por defecto; `cfg.ruta` lo personaliza). Es una RUTA DE RAÍZ:
 *   no cuelga del `basePath` del API, asi que el cliente MCP apunta al origen, no a `/api`.
 * - El CATALOGO se genera solo de lo que el servidor publica: el CRUD de cada entidad expuesta, sus procedimientos y
 *   los de los plugins. Cada herramienta lleva la MISMA seguridad que su ruta REST (misma sesion, mismos permisos).
 * - La AUTENTICACION es la de DER: la sesion del registro (Bearer) y las claves de maquina (`cfg.claves`). El
 *   endpoint publica tambien los metadatos del recurso protegido OAuth (RFC 9728) para los clientes que hacen el
 *   baile de autorizacion.
 * - El transporte es el de MCP 2026-07-28: sin estado, cada POST es una peticion y su respuesta.
 * - Aqui solo hay CABLEADO: la logica vive en `fns/` (el puente con el server, en `fns/servidor.ts`).
 *
 * ```ts
 * const mcp = createServer(mcpServer, { db, cfg: { ruta: "/mcp", claves: { "clave-del-bot": { nombre: "bot", rol: "admin" } } } });
 * const router = createRouter(ctrls, { basePath: "/api", plugins: [auth, mcp] });
 * await router.seed();
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mcp.md
 */
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { mcpPlugin } from "./client.ts";
import { aplicaRuta, atender, catalogoHandler, configDe, metadatosOauth, montaRegistro } from "./fns/servidor.ts";
import { aprobar, descartar, verPropuesta } from "./fns/propuestas.ts";
import { MCP_MCP, MCP_PARAMETRO_PLUGIN, MCP_RUTA_CATALOGO, MCP_RUTA, MCP_RUTA_PLUGIN, MCP_RUTA_OAUTH, ZMcpConfig } from "./schemas.ts";

export * from "./client.ts";

/** El plugin MCP del servidor: el endpoint JSON-RPC y los metadatos OAuth. */
export const mcpServer: ServerPluginDef = Obj.insert(mcpPlugin, {
  mcp: MCP_MCP,
  cfg: ZMcpConfig,
  rootPaths: {
    mcp: {
      method: "POST",
      path: MCP_RUTA,
      security: "public",
      returns: "json",
      /** `POST /mcp`: una peticion JSON-RPC, una respuesta JSON-RPC (el catálogo agregado). */
      handler(this: ServerPlugin, input: ExtraRouteInput, ctx: ServerCtx): Promise<Response> {
        return atender(this, input, ctx, null);
      },
    },
    mcpDePlugin: {
      method: "POST",
      path: MCP_RUTA_PLUGIN,
      description: "Endpoint JSON-RPC del MCP de un solo plugin registrado: expone únicamente las herramientas y recursos de ese plugin.",
      security: "public",
      returns: "json",
      /** `POST /mcp/{plugin}`: el MCP de un solo plugin registrado (sólo sus herramientas). */
      handler(this: ServerPlugin, input: ExtraRouteInput, ctx: ServerCtx): Promise<Response> {
        return atender(this, input, ctx, input.params[MCP_PARAMETRO_PLUGIN] ?? "");
      },
    },
    verPropuesta: {
      /** `GET /mcp/propuestas/{id}`: la propuesta de la persona. */
      handler(this: ServerPlugin, input: ExtraRouteInput, ctx: ServerCtx): Promise<Response> {
        return verPropuesta(this, input, ctx);
      },
    },
    aprobarPropuesta: {
      /** `POST /mcp/propuestas/{id}/aprobar`: la persona aprueba y se ejecuta (nunca es una herramienta del modelo). */
      handler(this: ServerPlugin, input: ExtraRouteInput, ctx: ServerCtx): Promise<Response> {
        return aprobar(this, configDe(this), input, ctx);
      },
    },
    descartarPropuesta: {
      /** `POST /mcp/propuestas/{id}/descartar`: deja de valer. */
      handler(this: ServerPlugin, input: ExtraRouteInput, ctx: ServerCtx): Promise<Response> {
        return descartar(this, input, ctx);
      },
    },
    catalogo: {
      method: "GET",
      path: MCP_RUTA_CATALOGO,
      description: "Devuelve el modo del MCP, los plugins registrados y cada herramienta con su seguridad. Exige sesión salvo que `requiereSesion` sea false.",
      security: "public",
      returns: "json",
      /** `GET /mcp/catalogo`: el modo, los plugins registrados y cada herramienta con su seguridad (exige sesión salvo `requiereSesion: false`). */
      handler(this: ServerPlugin, input: ExtraRouteInput, ctx: ServerCtx): Promise<Response> {
        return catalogoHandler(this, input, ctx);
      },
    },
    oauth: {
      method: "GET",
      path: MCP_RUTA_OAUTH,
      description: "Metadatos del recurso protegido OAuth (RFC 9728): indica dónde está el servidor de autorización. Responde 404 si no se declaró uno.",
      security: "public",
      /** Los metadatos del recurso protegido OAuth (RFC 9728): donde esta el servidor de autorizacion. */
      handler(this: ServerPlugin): Response | Record<string, unknown> { return metadatosOauth(this); },
    },
  },
  /** Ya montado el router: valida el registro (`cfg.plugins`); un plugin pedido con `true` sin MCP declarado detiene el arranque. */
  mounted(this: ServerPlugin) { montaRegistro(this); },
  /** Al arrancar: aplica la ruta que pidio el consumidor y publica los metadatos OAuth con ese camino. */
  setup(this: ServerPlugin) { aplicaRuta(this); },
}) as ServerPluginDef;
