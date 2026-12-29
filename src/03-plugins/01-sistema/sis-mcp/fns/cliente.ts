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
import type { McpAprobacion, McpHerramienta, McpPeticion, McpPropuesta, McpRecurso, McpRespuesta, McpResultado, McpServidor } from "../schemas.ts";
import { MCP_ACEPTE, MCP_CABECERA_METODO, MCP_CABECERA_NOMBRE, MCP_CABECERA_VERSION, MCP_CLAVE_ARGUMENTOS, MCP_CLAVE_CFG_RUTA, MCP_CLAVE_JSONRPC, MCP_CLAVE_META, MCP_CLAVE_NOMBRE, MCP_METODOS, MCP_META_VERSION, MCP_NOMBRE_SERVIDOR, MCP_RUTA, MCP_VERSION_JSONRPC, VERSION_MCP_CLIENTE, MCP_VERSION_SERVIDOR } from "../schemas.ts";

/** El contador de peticiones (el `id` del JSON-RPC). */
let contador = 0;

/** La ruta del endpoint MCP (la que pidio el consumidor o la de fabrica). */
function rutaDe(cli: ClientPlugin): string { return String(cli.cfg?.[MCP_CLAVE_CFG_RUTA] ?? MCP_RUTA).replace(/^\/+/, ""); }

/** El cuerpo JSON-RPC de la peticion (con su `id`, su metodo y sus parametros). */
function cuerpoDe(metodo: string, params?: Record<string, unknown>): McpPeticion {
  const id = ++contador;
  return {
    [MCP_CLAVE_JSONRPC]: MCP_VERSION_JSONRPC,
    id,
    method: metodo,
    params: { ...(params ?? {}), [MCP_CLAVE_META]: { [MCP_META_VERSION]: VERSION_MCP_CLIENTE } },
  };
}

/** Las cabeceras de la peticion (la version, el metodo y, si la hay, el nombre de la herramienta). */
function cabecerasDe(metodo: string, params?: Record<string, unknown>): Record<string, string> {
  const headers: Record<string, string> = {
    accept: MCP_ACEPTE,
    [MCP_CABECERA_VERSION]: VERSION_MCP_CLIENTE,
    [MCP_CABECERA_METODO]: metodo,
  };
  const nombre = params?.[MCP_CLAVE_NOMBRE];
  if (typeof nombre === "string") headers[MCP_CABECERA_NOMBRE] = nombre;
  return headers;
}

/**
 * Envia una peticion JSON-RPC al servidor MCP y devuelve su `result` (si hay error, lo lanza). Con `plugin`, habla con
 * `/mcp/<plugin>` (solo el catalogo de ese plugin).
 */
export async function peticionMcp(cli: ClientPlugin, metodo: string, params?: Record<string, unknown>, plugin?: string): Promise<unknown> {
  const base = rutaDe(cli);
  const ruta = plugin ? `${base}/${plugin}` : base;
  const cuerpo = cuerpoDe(metodo, params);
  const headers = cabecerasDe(metodo, params);
  const res = await cli.request("POST", ruta, cuerpo, { headers });
  const datos = (await res.json()) as McpRespuesta;
  if (datos?.error) throw new HttpError(400, datos.error.message);
  return datos?.result;
}

/** `initialize`: lo que el servidor MCP dice de si mismo (version, capacidades y como usarlo). */
export async function inicializarMcp(cli: ClientPlugin, plugin?: string): Promise<McpServidor> {
  const r = await peticionMcp(cli, MCP_METODOS.initialize, {
    protocolVersion: VERSION_MCP_CLIENTE,
    capabilities: {},
    clientInfo: { name: MCP_NOMBRE_SERVIDOR, version: MCP_VERSION_SERVIDOR },
  }, plugin);
  return r as McpServidor;
}

/** `tools/list`: las herramientas que publica el servidor (todas, o solo las de `plugin`). */
export async function herramientasMcp(cli: ClientPlugin, plugin?: string): Promise<McpHerramienta[]> {
  const r = await peticionMcp(cli, MCP_METODOS.toolsList, {}, plugin) as { tools?: McpHerramienta[] };
  return r?.tools ?? [];
}

/** `tools/call`: llama una herramienta del servidor y devuelve su resultado. */
export async function llamarMcp(cli: ClientPlugin, nombre: string, argumentos?: Record<string, unknown>, plugin?: string): Promise<McpResultado> {
  const r = await peticionMcp(cli, MCP_METODOS.toolsCall, { [MCP_CLAVE_NOMBRE]: nombre, [MCP_CLAVE_ARGUMENTOS]: argumentos ?? {} }, plugin);
  return r as McpResultado;
}

/** `resources/list`: los recursos que se pueden leer del servidor (todos, o solo los de `plugin`). */
export async function recursosMcp(cli: ClientPlugin, plugin?: string): Promise<McpRecurso[]> {
  const r = await peticionMcp(cli, MCP_METODOS.resourcesList, {}, plugin) as { resources?: McpRecurso[] };
  return r?.resources ?? [];
}

/** `GET {mcp}/propuestas/{id}`: la propuesta, con su estado. */
export async function propuestaMcp(cli: ClientPlugin, id: string): Promise<McpPropuesta> {
  const res = await cli.request("GET", `${rutaDe(cli)}/propuestas/${encodeURIComponent(id)}`);
  return await res.json() as McpPropuesta;
}

/** `POST {mcp}/propuestas/{id}/aprobar`: ejecuta la propuesta; `confirmar` hace falta si algún paso es delicado. */
export async function aprobarMcp(cli: ClientPlugin, id: string, confirmar?: boolean): Promise<McpAprobacion> {
  const res = await cli.request("POST", `${rutaDe(cli)}/propuestas/${encodeURIComponent(id)}/aprobar`, confirmar ? { confirmar } : {});
  return await res.json() as McpAprobacion;
}

/** `POST {mcp}/propuestas/{id}/descartar`: la propuesta deja de valer. */
export async function descartarMcp(cli: ClientPlugin, id: string): Promise<McpAprobacion> {
  const res = await cli.request("POST", `${rutaDe(cli)}/propuestas/${encodeURIComponent(id)}/descartar`, {});
  return await res.json() as McpAprobacion;
}
