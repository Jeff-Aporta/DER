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
import { despacha, esPublico } from "./execution.ts";
import { catalogoMcp, esFalloMcp, falloMcp, origenPermitido, mcpRegistry, errorResponse, okResponse, validaNombre, validateRequest } from "./protocol.ts";
import { sessionOf } from "./session.ts";
import type { McpConfig, McpRequest, McpRespuesta } from "../schemas.ts";
import { MCP_CABECERA_AUTENTICACION, MCP_CABECERA_CONTENIDO, MCP_CABECERA_ORIGEN, MCP_CABECERA_WWW, MCP_CLAVE_CFG_RUTA, CODIGO_AUTOR, CODIGO_INTERNO, MCP_MIME_JSON, MCP_PREFIJO_RUTA, MCP_RUTA, MCP_RUTA_OAUTH, VERSIONES_MCP } from "../schemas.ts";

/** La configuracion efectiva del plugin (la del consumidor, ya validada con Zod). */
export function configDe(p: ServerPlugin): McpConfig { return (p.cfg ?? {}) as McpConfig; }

/** Las versiones del protocolo que acepta el servidor (las del consumidor, o las de fabrica). */
function versionesDe(cfg: McpConfig): string[] { return cfg.versiones?.length ? cfg.versiones : [...VERSIONES_MCP]; }

/** La respuesta JSON-RPC (con su codigo HTTP y sus cabeceras). */
function jsonRpc(cuerpo: McpRespuesta, status = 200, cabeceras?: Record<string, string>): Response {
  const headers = new Headers({ [MCP_CABECERA_CONTENIDO]: MCP_MIME_JSON });
  for (const [nombre, valor] of Object.entries(cabeceras ?? {})) headers.set(nombre, valor);
  return new Response(JSON.stringify(cuerpo), { status, headers });
}

/** Los metadatos del recurso protegido OAuth (RFC 9728). */
export function oauthMetadata(plugin: ServerPlugin): Response | Record<string, unknown> {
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

/** Atiende un POST MCP (el agregado `POST /mcp` o el de un plugin `POST /mcp/{plugin}`): una peticion JSON-RPC, una respuesta. */
export async function atender(plugin: ServerPlugin, input: ExtraRouteInput, ctx: ServerCtx, soloPlugin: string | null): Promise<Response> {
  const cfg = configDe(plugin);
  const req = input.request;
  const cuerpo = input.body;
  const id = (cuerpo as McpRequest | undefined)?.id ?? null;
  try {
    if (!origenPermitido(req.headers.get(MCP_CABECERA_ORIGEN), cfg)) {
      throw falloMcp(403, CODIGO_AUTOR, "Origen no permitido.");
    }
    const peticion = validateRequest(req, cuerpo, versionesDe(cfg));
    validaNombre(req, peticion);
    const sesion: SessionInfo | null = await sessionOf(req, ctx, cfg);
    if (!sesion && cfg.requiereSesion !== false && !esPublico(peticion.method)) {
      throw falloMcp(401, CODIGO_AUTOR, "El endpoint MCP exige una sesion valida (Authorization: Bearer).");
    }
    const esNotificacion = peticion.id === undefined || peticion.id === null;
    const resultado = await despacha(plugin, peticion, ctx, sesion, cfg, soloPlugin, versionesDe(cfg));
    if (esNotificacion) return new Response(null, { status: 202 });
    return jsonRpc(okResponse(peticion.id ?? null, resultado));
  } catch (err) {
    if (esFalloMcp(err)) {
      const cabeceras = err.status === 401 ? { [MCP_CABECERA_WWW]: MCP_CABECERA_AUTENTICACION } : undefined;
      return jsonRpc(errorResponse(id, err.codigo, err.mensaje, err.datos), err.status, cabeceras);
    }
    if (err instanceof HttpError) {
      return jsonRpc(errorResponse(id, CODIGO_AUTOR, err.message), err.status, { [MCP_CABECERA_WWW]: MCP_CABECERA_AUTENTICACION });
    }
    return jsonRpc(errorResponse(id, CODIGO_INTERNO, "Error interno"), 500);
  }
}

/** El catalogo del servidor (`GET /mcp/catalogo`): el modo, los plugins registrados y cada herramienta con su seguridad. */
export async function catalogoHandler(plugin: ServerPlugin, input: ExtraRouteInput, ctx: ServerCtx): Promise<Response> {
  const cfg = configDe(plugin);
  const router = plugin.router;
  if (!router) return Response.json({ error: "El plugin MCP no esta montado en un router." }, { status: 500 });
  const sesion = await sessionOf(input.request, ctx, cfg);
  if (!sesion && cfg.requiereSesion !== false) {
    return Response.json({ error: "El catálogo MCP exige una sesión válida." }, { status: 401, headers: { [MCP_CABECERA_WWW]: MCP_CABECERA_AUTENTICACION } });
  }
  return Response.json(catalogoMcp(router, cfg, plugin.services ?? {}));
}

/** Al montar el plugin: valida el registro de los plugins que publican MCP (`cfg.plugins`). */
export function montaRegistro(plugin: ServerPlugin): void {
  const router = plugin.router;
  if (router) mcpRegistry(router, configDe(plugin));
}

/** Al arrancar: aplica la ruta que pidio el consumidor y publica los metadatos OAuth con ese camino. */
export function aplicaRuta(plugin: ServerPlugin): void {
  const cfg = configDe(plugin);
  const ruta = String(cfg[MCP_CLAVE_CFG_RUTA] ?? MCP_RUTA).replace(/^\/+/, "");
  for (const r of plugin.rootRoutes) {
    if (r.path === MCP_RUTA) r.path = ruta;
    else if (r.path.startsWith(MCP_PREFIJO_RUTA)) r.path = `${ruta}/${r.path.slice(MCP_PREFIJO_RUTA.length)}`;
  }
  plugin.rootRoutes.push({
    method: "GET",
    path: `${MCP_RUTA_OAUTH}/${ruta}`,
    prefix: "none",
    security: "public",
    handler(this: ServerPlugin): Response | Record<string, unknown> { return oauthMetadata(this); },
  });
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `oauthMetadata` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const metadatosOauth = oauthMetadata;
