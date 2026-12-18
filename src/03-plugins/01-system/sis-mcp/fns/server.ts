/**
 * El PUENTE con el server del plugin MCP: la configuracion efectiva, las versiones del protocolo, la respuesta
 * JSON-RPC, los metadatos del recurso protegido OAuth, la atencion de un POST MCP y el arranque (la ruta que pidio el
 * consumidor y el registro de los plugins que publican MCP).
 *
 * - `server.ts` queda como CABLEADO: sus handlers delegan aqui.
 * - El arranque personaliza la ruta del endpoint (`cfg.ruta`): las rutas de raiz que cuelgan de `mcp/` se mueven con
 *   ella y los metadatos OAuth se publican tambien en el camino personalizado.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mcp.md
 */
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { dispatch, esPublic } from "./execution.ts";
import { catalogMcp, esFailureMcp, failureMcp, originAllowed, mcpRegistry, errorResponse, okResponse, validaName, validateRequest } from "./protocol.ts";
import { sessionOf } from "./session.ts";
import type { McpConfig, McpRequest, McpRespuesta } from "../schemas.ts";
import { MCP_HEADER_AUTHENTICATION, MCP_HEADER_CONTENT, MCP_HEADER_ORIGIN, MCP_HEADER_WWW, MCP_KEY_CFG_ROUTE, CODE_AUTHOR, CODE_INTERNO, MCP_MIME_JSON, MCP_PREFIX_ROUTE, MCP_ROUTE, MCP_ROUTE_OAUTH, VERSIONS_MCP } from "../schemas.ts";

/** La configuracion efectiva del plugin (la del consumidor, ya validada con Zod). */
export function configOf(p: ServerPlugin): McpConfig { return (p.cfg ?? {}) as McpConfig; }
/** @deprecated Renombrado a `configOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const configDe = configOf;


/** Las versiones del protocolo que acepta el servidor (las del consumidor, o las de fabrica). */
function versionsOf(cfg: McpConfig): string[] { return cfg.versiones?.length ? cfg.versiones : [...VERSIONS_MCP]; }

/** La respuesta JSON-RPC (con su codigo HTTP y sus cabeceras). */
function jsonRpc(body: McpRespuesta, status = 200, cabeceras?: Record<string, string>): Response {
  const headers = new Headers({ [MCP_HEADER_CONTENT]: MCP_MIME_JSON });
  for (const [name, value] of Object.entries(cabeceras ?? {})) headers.set(name, value);
  return new Response(JSON.stringify(body), { status, headers });
}

/** Los metadatos del recurso protegido OAuth (RFC 9728). */
export function oauthMetadata(plugin: ServerPlugin): Response | Record<string, unknown> {
  const cfg = configOf(plugin);
  if (!cfg.oauth) return new Response("No hay servidor de autorizacion declarado", { status: 404 });
  const resources = cfg.oauth.recursos?.length ? cfg.oauth.recursos : ["/"];
  return {
    resource: resources[0],
    authorization_servers: [cfg.oauth.servidor],
    ...(cfg.oauth.scopes ? { scopes_supported: cfg.oauth.scopes } : {}),
    bearer_methods_supported: ["header"],
  };
}

/** Atiende un POST MCP (el agregado `POST /mcp` o el de un plugin `POST /mcp/{plugin}`): una peticion JSON-RPC, una respuesta. */
export async function attend(plugin: ServerPlugin, input: ExtraRouteInput, ctx: ServerCtx, onlyPlugin: string | null): Promise<Response> {
  const cfg = configOf(plugin);
  const req = input.request;
  const body = input.body;
  const id = (body as McpRequest | undefined)?.id ?? null;
  try {
    if (!originAllowed(req.headers.get(MCP_HEADER_ORIGIN), cfg)) {
      throw failureMcp(403, CODE_AUTHOR, "Origen no permitido.");
    }
    const request = validateRequest(req, body, versionsOf(cfg));
    validaName(req, request);
    const session: SessionInfo | null = await sessionOf(req, ctx, cfg);
    if (!session && cfg.requiereSesion !== false && !esPublic(request.method)) {
      throw failureMcp(401, CODE_AUTHOR, "El endpoint MCP exige una sesion valida (Authorization: Bearer).");
    }
    const esNotificacion = request.id === undefined || request.id === null;
    const result = await dispatch(plugin, request, ctx, session, cfg, onlyPlugin, versionsOf(cfg));
    if (esNotificacion) return new Response(null, { status: 202 });
    return jsonRpc(okResponse(request.id ?? null, result));
  } catch (err) {
    if (esFailureMcp(err)) {
      const cabeceras = err.status === 401 ? { [MCP_HEADER_WWW]: MCP_HEADER_AUTHENTICATION } : undefined;
      return jsonRpc(errorResponse(id, err.codigo, err.mensaje, err.datos), err.status, cabeceras);
    }
    if (err instanceof HttpError) {
      return jsonRpc(errorResponse(id, CODE_AUTHOR, err.message), err.status, { [MCP_HEADER_WWW]: MCP_HEADER_AUTHENTICATION });
    }
    return jsonRpc(errorResponse(id, CODE_INTERNO, "Error interno"), 500);
  }
}
/** @deprecated Renombrado a `attend` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const atender = attend;


/** El catalogo del servidor (`GET /mcp/catalogo`): el modo, los plugins registrados y cada herramienta con su seguridad. */
export async function catalogHandler(plugin: ServerPlugin, input: ExtraRouteInput, ctx: ServerCtx): Promise<Response> {
  const cfg = configOf(plugin);
  const router = plugin.router;
  if (!router) return Response.json({ error: "El plugin MCP no esta montado en un router." }, { status: 500 });
  const session = await sessionOf(input.request, ctx, cfg);
  if (!session && cfg.requiereSesion !== false) {
    return Response.json({ error: "El catálogo MCP exige una sesión válida." }, { status: 401, headers: { [MCP_HEADER_WWW]: MCP_HEADER_AUTHENTICATION } });
  }
  return Response.json(catalogMcp(router, cfg, plugin.services ?? {}));
}
/** @deprecated Renombrado a `catalogHandler` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const catalogoHandler = catalogHandler;


/** Al montar el plugin: valida el registro de los plugins que publican MCP (`cfg.plugins`). */
export function mountRecord(plugin: ServerPlugin): void {
  const router = plugin.router;
  if (router) mcpRegistry(router, configOf(plugin));
}
/** @deprecated Renombrado a `mountRecord` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const montaRegistro = mountRecord;


/** Al arrancar: aplica la ruta que pidio el consumidor y publica los metadatos OAuth con ese camino. */
export function applyRoute(plugin: ServerPlugin): void {
  const cfg = configOf(plugin);
  const route = String(cfg[MCP_KEY_CFG_ROUTE] ?? MCP_ROUTE).replace(/^\/+/, "");
  for (const r of plugin.rootRoutes) {
    if (r.path === MCP_ROUTE) r.path = route;
    else if (r.path.startsWith(MCP_PREFIX_ROUTE)) r.path = `${route}/${r.path.slice(MCP_PREFIX_ROUTE.length)}`;
  }
  plugin.rootRoutes.push({
    method: "GET",
    path: `${MCP_ROUTE_OAUTH}/${route}`,
    prefix: "none",
    security: "public",
    handler(this: ServerPlugin): Response | Record<string, unknown> { return oauthMetadata(this); },
  });
}
/** @deprecated Renombrado a `applyRoute` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const aplicaRuta = applyRoute;


/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `oauthMetadata` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const metadatosOauth = oauthMetadata;
