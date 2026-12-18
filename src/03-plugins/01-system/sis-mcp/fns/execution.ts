/**
 * La EJECUCION de una peticion MCP: que herramienta se pide, que recurso se lee, que prompt se toma y que metodo
 * JSON-RPC se despacha (la tabla de metodos del protocolo).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mcp.md
 */
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { toolRegister } from "./entities.ts";
import { catalogTools, catalogPrompts, catalogResources, esFailureMcp, requiresPermission, failureMcp, resourcesOfPlugins, mcpProtocolServer, textResult } from "./protocol.ts";
import type { McpConfig, McpCtx, McpToolInterna, McpRequest } from "../schemas.ts";
import { MCP_ALCANCE, MCP_KEY_ARGS, MCP_KEY_META, MCP_KEY_NAME, MCP_KEY_URI, CODE_INTERNO, CODE_METHOD, CODE_PARAMS, CODE_RESOURCE, MCP_METHODS, MCP_METHODS_PUBLIC, MCP_META_SERVER, MCP_MIME_JSON, MCP_PREFIX_URI, MCP_ROLE_MESSAGE, MCP_SERVICE_RESOURCES, MCP_TIPO_RESULT, MCP_TIPO_TEXT, MCP_TTL_DISCOVERY, MCP_TTL_TOOLS, MCP_TTL_LISTS } from "../schemas.ts";

/** El texto del resultado de una herramienta (si el handler devolvio una Response, su cuerpo). */
async function textOf(value: unknown): Promise<string> {
  if (value instanceof Response) return await value.text();
  return textResult(value);
}

/** El catalogo del endpoint: el del servidor, mas la herramienta de registro (solo en `/mcp`, no por plugin). */
function catalogOf(plugin: ServerPlugin, cfg: McpConfig, onlyPlugin: string | null): McpToolInterna[] {
  const router = plugin.router;
  if (!router) throw failureMcp(500, CODE_INTERNO, "El plugin MCP no esta montado en un router.");
  const catalog = catalogTools(router, cfg, plugin.services ?? {}, onlyPlugin);
  if (onlyPlugin === null && cfg.registro !== false) catalog.push(toolRegister(plugin));
  return catalog;
}

/** Llama a la herramienta que pidio el modelo (con la sesion del request). */
async function llamaTool(plugin: ServerPlugin, request: McpRequest, ctx: ServerCtx, session: SessionInfo | null, cfg: McpConfig, onlyPlugin: string | null): Promise<unknown> {
  const params = (request.params ?? {}) as Record<string, unknown>;
  const name = String(params[MCP_KEY_NAME] ?? "");
  if (!name) throw failureMcp(400, CODE_PARAMS, "Falta el nombre de la herramienta.");
  const args = (params[MCP_KEY_ARGS] ?? {}) as Record<string, unknown>;
  const catalog = catalogOf(plugin, cfg, onlyPlugin);
  const tool = catalog.find((h) => h.herramienta.name === name);
  if (!tool) throw failureMcp(404, CODE_PARAMS, `Herramienta desconocida: ${name}`);
  await requiresPermission(tool, session);
  try {
    const value = await tool.ejecutar(args, ctx as McpCtx);
    return { resultType: MCP_TIPO_RESULT, content: [{ type: MCP_TIPO_TEXT, text: await textOf(value) }] };
  } catch (err) {
    if (esFailureMcp(err)) throw err;
    const message = err instanceof Error ? err.message : String(err);
    return { resultType: MCP_TIPO_RESULT, content: [{ type: MCP_TIPO_TEXT, text: message }], isError: true };
  }
}

/** Lee un recurso (los del API: `der://<entidad>`; los de la app: los que declara en `cfg.recursos`). */
async function leeResource(plugin: ServerPlugin, request: McpRequest, ctx: ServerCtx, cfg: McpConfig): Promise<unknown> {
  const router = plugin.router;
  if (!router) throw failureMcp(500, CODE_INTERNO, "El plugin MCP no esta montado en un router.");
  const params = (request.params ?? {}) as Record<string, unknown>;
  const uri = String(params[MCP_KEY_URI] ?? "");
  if (!uri) throw failureMcp(400, CODE_PARAMS, "Falta la URI del recurso.");
  const ofPlugin = resourcesOfPlugins(router, cfg).find((r) => r.recurso.uri === uri);
  if (ofPlugin) {
    const contenido = await ofPlugin.recurso.leer(ctx);
    return { resultType: MCP_TIPO_RESULT, contents: [{ uri, mimeType: ofPlugin.recurso.mimeType ?? MCP_MIME_JSON, text: await textOf(contenido) }] };
  }
  const own = (cfg.recursos ?? []).find((r) => r.uri === uri);
  if (own) {
    const map = (plugin.services?.[MCP_SERVICE_RESOURCES] ?? {}) as Record<string, (ctx: McpCtx) => Promise<unknown>>;
    const fn = map[uri];
    if (!fn) throw failureMcp(404, CODE_RESOURCE, `El recurso «${uri}» no tiene implementacion.`);
    const contenido = await fn(ctx as McpCtx);
    return { resultType: MCP_TIPO_RESULT, contents: [{ uri, mimeType: own.mimeType ?? MCP_MIME_JSON, text: await textOf(contenido) }] };
  }
  const catalog = catalogResources(router, cfg);
  const base = catalog.find((r) => r.uri === uri) ?? catalog.find((r) => uri.startsWith(`${r.uri}/`));
  if (!base) throw failureMcp(404, CODE_RESOURCE, `Recurso desconocido: ${uri}`);
  const plural = base.uri.startsWith(MCP_PREFIX_URI) ? base.uri.slice(MCP_PREFIX_URI.length) : base.uri;
  const rest = uri.slice(base.uri.length).replace(/^\//, "");
  const ctrl = router.controllers.find((c) => c.entity.pluralPath.join("/") === plural);
  if (!ctrl) throw failureMcp(404, CODE_RESOURCE, `Recurso desconocido: ${uri}`);
  if (!rest) {
    const rows = await ctrl.list(ctx as never);
    return { resultType: MCP_TIPO_RESULT, contents: [{ uri, mimeType: MCP_MIME_JSON, text: await textOf(rows) }] };
  }
  const row = await ctrl.get(ctrl.entity.pojoFromPks(rest.split("/")) as never, ctx as never);
  return { resultType: MCP_TIPO_RESULT, contents: [{ uri, mimeType: MCP_MIME_JSON, text: await textOf(row) }] };
}

/** El prompt pedido (los que declara la app en `cfg.prompts`, con sus argumentos ya puestos). */
function tomaPrompt(cfg: McpConfig, request: McpRequest): unknown {
  const params = (request.params ?? {}) as Record<string, unknown>;
  const name = String(params[MCP_KEY_NAME] ?? "");
  const own = (cfg.prompts ?? []).find((p) => p.nombre === name);
  if (!own) throw failureMcp(404, CODE_PARAMS, `Prompt desconocido: ${name}`);
  const args = (params[MCP_KEY_ARGS] ?? {}) as Record<string, unknown>;
  const text = own.texto.replace(/\{\{(\w+)\}\}/g, (_m, key: string) => String(args[key] ?? ""));
  return {
    resultType: MCP_TIPO_RESULT,
    ...(own.descripcion ? { description: own.descripcion } : {}),
    messages: [{ role: MCP_ROLE_MESSAGE.user, content: { type: MCP_TIPO_TEXT, text: text } }],
  };
}

/** Los metodos que NO exigen sesion: el apretón de manos (el cliente negocia antes de tener credencial). */
export function esPublic(method: string): boolean { return MCP_METHODS_PUBLIC.includes(method); }
/** @deprecated Renombrado a `esPublic` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const esPublico = esPublic;


/** Despacha el metodo MCP (la tabla de metodos del protocolo). */
export async function dispatch(plugin: ServerPlugin, request: McpRequest, ctx: ServerCtx, session: SessionInfo | null, cfg: McpConfig, onlyPlugin: string | null, versions: string[]): Promise<unknown> {
  const router = plugin.router;
  if (request.method === MCP_METHODS.initialize) return mcpProtocolServer(cfg, versions);
  if (request.method === MCP_METHODS.discover) {
    const srv = mcpProtocolServer(cfg, versions);
    return {
      resultType: MCP_TIPO_RESULT,
      supportedVersions: versions,
      capabilities: srv.capabilities,
      [MCP_KEY_META]: { [MCP_META_SERVER]: srv.serverInfo },
      ...(srv.instructions ? { instructions: srv.instructions } : {}),
      ttlMs: MCP_TTL_DISCOVERY,
      cacheScope: MCP_ALCANCE.publico,
    };
  }
  if (request.method === MCP_METHODS.ping) return {};
  if (request.method === MCP_METHODS.initialized) return undefined;
  if (request.method === MCP_METHODS.toolsList) {
    if (!router) throw failureMcp(500, CODE_INTERNO, "El plugin MCP no esta montado en un router.");
    const catalog = catalogOf(plugin, cfg, onlyPlugin);
    return { resultType: MCP_TIPO_RESULT, tools: catalog.map((h) => h.herramienta), ttlMs: MCP_TTL_TOOLS, cacheScope: MCP_ALCANCE.privado };
  }
  if (request.method === MCP_METHODS.toolsCall) return await llamaTool(plugin, request, ctx, session, cfg, onlyPlugin);
  if (request.method === "resources/list") {
    if (!router) throw failureMcp(500, CODE_INTERNO, "El plugin MCP no esta montado en un router.");
    return { resultType: MCP_TIPO_RESULT, resources: catalogResources(router, cfg), ttlMs: MCP_TTL_LISTS, cacheScope: MCP_ALCANCE.privado };
  }
  if (request.method === MCP_METHODS.resourcesRead) return await leeResource(plugin, request, ctx, cfg);
  if (request.method === MCP_METHODS.promptsList) return { resultType: MCP_TIPO_RESULT, prompts: catalogPrompts(cfg), ttlMs: MCP_TTL_LISTS, cacheScope: MCP_ALCANCE.publico };
  if (request.method === MCP_METHODS.promptsGet) return tomaPrompt(cfg, request);
  throw failureMcp(404, CODE_METHOD, `Metodo MCP desconocido: ${request.method}`);
}
/** @deprecated Renombrado a `dispatch` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const despacha = dispatch;

