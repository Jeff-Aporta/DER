/**
 * El CLIENTE del plugin MCP: las operaciones que hablan JSON-RPC con el servidor MCP (el apreton de manos, el catalogo
 * de herramientas, la llamada a una herramienta y la lectura de recursos).
 *
 * - Es `client-safe`: no alcanza nada del servidor (ni `02-controllers/server`, ni `00-common/crypto`), asi que el
 *   `index.ts` del plugin (que es una entrada de cliente) puede re-exportarlo.
 * - La peticion es JSON-RPC 2.0 (`jsonrpc`, `id`, `method`, `params`) y lleva la version del protocolo en la cabecera
 *   `mcp-protocol-version` y en `_meta`.
 * - Si el servidor responde con `error`, se lanza el `HttpError` con su mensaje (el cliente de DER lo relanza tal cual).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mcp.md
 */
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ClientPlugin } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { McpTool, McpRequest, McpResource, McpRespuesta, McpResult, McpServer } from "../schemas.ts";
import { MCP_ACCEPT, MCP_HEADER_METHOD, MCP_HEADER_NAME, MCP_HEADER_VERSION, MCP_KEY_ARGS, MCP_KEY_CFG_ROUTE, MCP_KEY_JSONRPC, MCP_KEY_META, MCP_KEY_NAME, MCP_METHODS, MCP_META_VERSION, MCP_NAME_SERVER, MCP_ROUTE, MCP_VERSION_JSONRPC, VERSION_MCP_CLIENT, MCP_VERSION_SERVER } from "../schemas.ts";

/** El contador de peticiones (el `id` del JSON-RPC). */
let counter = 0;

/** La ruta del endpoint MCP (la que pidio el consumidor o la de fabrica). */
function routeOf(cli: ClientPlugin): string { return String(cli.cfg?.[MCP_KEY_CFG_ROUTE] ?? MCP_ROUTE).replace(/^\/+/, ""); }

/** El cuerpo JSON-RPC de la peticion (con su `id`, su metodo y sus parametros). */
function bodyOf(method: string, params?: Record<string, unknown>): McpRequest {
  const id = ++counter;
  return {
    [MCP_KEY_JSONRPC]: MCP_VERSION_JSONRPC,
    id,
    method: method,
    params: { ...(params ?? {}), [MCP_KEY_META]: { [MCP_META_VERSION]: VERSION_MCP_CLIENT } },
  };
}

/** Las cabeceras de la peticion (la version, el metodo y, si la hay, el nombre de la herramienta). */
function cabecerasOf(method: string, params?: Record<string, unknown>): Record<string, string> {
  const headers: Record<string, string> = {
    accept: MCP_ACCEPT,
    [MCP_HEADER_VERSION]: VERSION_MCP_CLIENT,
    [MCP_HEADER_METHOD]: method,
  };
  const name = params?.[MCP_KEY_NAME];
  if (typeof name === "string") headers[MCP_HEADER_NAME] = name;
  return headers;
}

/**
 * Envia una peticion JSON-RPC al servidor MCP y devuelve su `result` (si hay error, lo lanza). Con `plugin`, habla con
 * `/mcp/<plugin>` (solo el catalogo de ese plugin).
 */
export async function mcpRequest(cli: ClientPlugin, method: string, params?: Record<string, unknown>, plugin?: string): Promise<unknown> {
  const base = routeOf(cli);
  const route = plugin ? `${base}/${plugin}` : base;
  const body = bodyOf(method, params);
  const headers = cabecerasOf(method, params);
  const res = await cli.request("POST", route, body, { headers });
  const data = (await res.json()) as McpRespuesta;
  if (data?.error) throw new HttpError(400, data.error.message);
  return data?.result;
}

/** `initialize`: lo que el servidor MCP dice de si mismo (version, capacidades y como usarlo). */
export async function initializeMcp(cli: ClientPlugin, plugin?: string): Promise<McpServer> {
  const r = await mcpRequest(cli, MCP_METHODS.initialize, {
    protocolVersion: VERSION_MCP_CLIENT,
    capabilities: {},
    clientInfo: { name: MCP_NAME_SERVER, version: MCP_VERSION_SERVER },
  }, plugin);
  return r as McpServer;
}
/** @deprecated Renombrado a `initializeMcp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const inicializarMcp = initializeMcp;


/** `tools/list`: las herramientas que publica el servidor (todas, o solo las de `plugin`). */
export async function toolsMcp(cli: ClientPlugin, plugin?: string): Promise<McpTool[]> {
  const r = await mcpRequest(cli, MCP_METHODS.toolsList, {}, plugin) as { tools?: McpTool[] };
  return r?.tools ?? [];
}
/** @deprecated Renombrado a `toolsMcp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const herramientasMcp = toolsMcp;


/** `tools/call`: llama una herramienta del servidor y devuelve su resultado. */
export async function callMcp(cli: ClientPlugin, name: string, args?: Record<string, unknown>, plugin?: string): Promise<McpResult> {
  const r = await mcpRequest(cli, MCP_METHODS.toolsCall, { [MCP_KEY_NAME]: name, [MCP_KEY_ARGS]: args ?? {} }, plugin);
  return r as McpResult;
}
/** @deprecated Renombrado a `callMcp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const llamarMcp = callMcp;


/** `resources/list`: los recursos que se pueden leer del servidor (todos, o solo los de `plugin`). */
export async function resourcesMcp(cli: ClientPlugin, plugin?: string): Promise<McpResource[]> {
  const r = await mcpRequest(cli, MCP_METHODS.resourcesList, {}, plugin) as { resources?: McpResource[] };
  return r?.resources ?? [];
}
/** @deprecated Renombrado a `resourcesMcp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const recursosMcp = resourcesMcp;


/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `mcpRequest` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const requestMcp = mcpRequest
/** @deprecated Renombrado a `requestMcp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const peticionMcp = requestMcp;
;
