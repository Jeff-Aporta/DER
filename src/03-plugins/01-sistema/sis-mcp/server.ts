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
import { HttpError, Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { mcpPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/index.ts";
import { catalogoMcp, despacha, esFalloMcp, esPublico, falloMcp, origenPermitido, registroMcp, respuestaError, respuestaOk, sesionDe, validaNombre, validaPeticion } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/lu/index.ts";
import type { McpConfig, McpPeticion, McpRespuesta } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/schemas.ts";
import { CODIGO_AUTOR, CODIGO_INTERNO, VERSIONES_MCP, ZMcpConfig, MCP_MCP } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/index.ts";

/** La configuracion efectiva del plugin (la del consumidor, ya validada con Zod). */
function configDe(p: ServerPlugin): McpConfig {
  return (p.cfg ?? {}) as McpConfig;
}

/** Las versiones del protocolo que acepta el servidor (las del consumidor, o las de fabrica). */
function versionesDe(cfg: McpConfig): string[] {
  return cfg.versiones?.length ? cfg.versiones : [...VERSIONES_MCP];
}

/** La respuesta JSON-RPC (con su codigo HTTP y sus cabeceras). */
function jsonRpc(cuerpo: McpRespuesta, status = 200, cabeceras?: Record<string, string>): Response {
  const headers = new Headers({ "content-type": "application/json" });
  for (const [nombre, valor] of Object.entries(cabeceras ?? {})) headers.set(nombre, valor);
  return new Response(JSON.stringify(cuerpo), { status, headers });
}

/** Los metadatos del recurso protegido OAuth (RFC 9728). */
function metadatosOauth(plugin: ServerPlugin): Response | Record<string, unknown> {
  const cfg = configDe(plugin);
  if (!cfg.oauth) return new Response("No hay servidor de autorizacion declarado", { status: 404 });
  const recursos = cfg.oauth.recursos?.length ? cfg.oauth.recursos : ["/"];
  return {
    resource: recursos[0],
    authorization_servers: [cfg.oauth.servidor],
    ...(cfg.oauth.scopes ? { scopes_supported: cfg.oauth.scopes } : {}),
    bearer_methods_supported: ["header"],
  };
}

/** Atiende un POST MCP (el agregado `POST /mcp` o el de un plugin `POST /mcp/{plugin}`): una petición JSON-RPC, una respuesta. */
async function atender(plugin: ServerPlugin, input: ExtraRouteInput, ctx: ServerCtx, soloPlugin: string | null): Promise<Response> {
  const cfg = configDe(plugin);
  const req = input.request;
  const cuerpo = input.body;
  const id = (cuerpo as McpPeticion | undefined)?.id ?? null;
  try {
    if (!origenPermitido(req.headers.get("origin"), cfg)) {
      throw falloMcp(403, CODIGO_AUTOR, "Origen no permitido.");
    }
    const peticion = validaPeticion(req, cuerpo, versionesDe(cfg));
    validaNombre(req, peticion);
    const sesion: SessionInfo | null = await sesionDe(req, ctx, cfg);
    if (!sesion && cfg.requiereSesion !== false && !esPublico(peticion.method)) {
      throw falloMcp(401, CODIGO_AUTOR, "El endpoint MCP exige una sesion valida (Authorization: Bearer).");
    }
    const esNotificacion = peticion.id === undefined || peticion.id === null;
    const resultado = await despacha(plugin, peticion, ctx, sesion, cfg, soloPlugin, versionesDe(cfg));
    if (esNotificacion) return new Response(null, { status: 202 });
    return jsonRpc(respuestaOk(peticion.id ?? null, resultado));
  } catch (err) {
    if (esFalloMcp(err)) {
      const cabeceras = err.status === 401 ? { "www-authenticate": 'Bearer realm="mcp"' } : undefined;
      return jsonRpc(respuestaError(id, err.codigo, err.mensaje, err.datos), err.status, cabeceras);
    }
    if (err instanceof HttpError) {
      return jsonRpc(respuestaError(id, CODIGO_AUTOR, err.message), err.status, { "www-authenticate": 'Bearer realm="mcp"' });
    }
    return jsonRpc(respuestaError(id, CODIGO_INTERNO, "Error interno"), 500);
  }
}

/** El plugin MCP del servidor: el endpoint JSON-RPC y los metadatos OAuth. */
export const mcpServer: ServerPluginDef = Obj.insert(mcpPlugin, {
  mcp: MCP_MCP,
  cfg: ZMcpConfig,
  rootPaths: {
    mcp: {
      method: "POST",
      path: "mcp",
      security: "public",
      returns: "json",
      /** `POST /mcp`: una peticion JSON-RPC, una respuesta JSON-RPC (el catálogo agregado). */
      handler(this: ServerPlugin, input: ExtraRouteInput, ctx: ServerCtx): Promise<Response> {
        return atender(this, input, ctx, null);
      },
    },
    mcpDePlugin: {
      method: "POST",
      path: "mcp/{plugin}",
      security: "public",
      returns: "json",
      /** `POST /mcp/{plugin}`: el MCP de un solo plugin registrado (sólo sus herramientas). */
      handler(this: ServerPlugin, input: ExtraRouteInput, ctx: ServerCtx): Promise<Response> {
        return atender(this, input, ctx, input.params["plugin"] ?? "");
      },
    },
    catalogo: {
      method: "GET",
      path: "mcp/catalogo",
      security: "public",
      returns: "json",
      /** `GET /mcp/catalogo`: el modo, los plugins registrados y cada herramienta con su seguridad (exige sesión salvo `requiereSesion: false`). */
      async handler(this: ServerPlugin, input: ExtraRouteInput, ctx: ServerCtx): Promise<Response> {
        const cfg = configDe(this);
        const router = this.router;
        if (!router) return Response.json({ error: "El plugin MCP no esta montado en un router." }, { status: 500 });
        const sesion = await sesionDe(input.request, ctx, cfg);
        if (!sesion && cfg.requiereSesion !== false) {
          return Response.json({ error: "El catálogo MCP exige una sesión válida." }, { status: 401, headers: { "www-authenticate": 'Bearer realm="mcp"' } });
        }
        return Response.json(catalogoMcp(router, cfg, this.services ?? {}));
      },
    },
    oauth: {
      method: "GET",
      path: ".well-known/oauth-protected-resource",
      security: "public",
      /** Los metadatos del recurso protegido OAuth (RFC 9728): donde esta el servidor de autorizacion. */
      handler(this: ServerPlugin): Response | Record<string, unknown> {
        return metadatosOauth(this);
      },
    },
  },
  /** Ya montado el router: valida el registro (`cfg.plugins`); un plugin pedido con `true` sin `mcp.ts` detiene el arranque. */
  mounted(this: ServerPlugin) {
    const router = this.router;
    if (router) registroMcp(router, configDe(this));
  },
  /** Al arrancar: aplica la ruta que pidio el consumidor y publica los metadatos OAuth con ese camino. */
  setup(this: ServerPlugin) {
    const cfg = configDe(this);
    const ruta = String(cfg.ruta ?? "mcp").replace(/^\/+/, "");
    for (const r of this.rootRoutes) {
      if (r.path === "mcp") r.path = ruta;
      else if (r.path.startsWith("mcp/")) r.path = `${ruta}/${r.path.slice(4)}`;
    }
    this.rootRoutes.push({
      method: "GET",
      path: `.well-known/oauth-protected-resource/${ruta}`,
      prefix: "none",
      security: "public",
      handler(this: ServerPlugin): Response | Record<string, unknown> {
        return metadatosOauth(this);
      },
    });
  },
}) as ServerPluginDef;
