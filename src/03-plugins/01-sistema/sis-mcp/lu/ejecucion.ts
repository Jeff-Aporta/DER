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
import { herramientaRegistrar } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/lu/entidades.ts";
import { catalogoHerramientas, catalogoPrompts, catalogoRecursos, esFalloMcp, exigePermiso, falloMcp, recursosDePlugins, servidorMcp, textoResultado } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/lu/protocolo.ts";
import type { McpConfig, McpCtx, McpHerramientaInterna, McpPeticion } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/schemas.ts";
import { CODIGO_INTERNO, CODIGO_METODO, CODIGO_PARAMS, CODIGO_RECURSO } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/schemas.ts";

/** El texto del resultado de una herramienta (si el handler devolvio una Response, su cuerpo). */
async function textoDe(valor: unknown): Promise<string> {
  if (valor instanceof Response) return await valor.text();
  return textoResultado(valor);
}

/** El catalogo del endpoint: el del servidor, mas la herramienta de registro (solo en `/mcp`, no por plugin). */
function catalogoDe(plugin: ServerPlugin, cfg: McpConfig, soloPlugin: string | null): McpHerramientaInterna[] {
  const router = plugin.router;
  if (!router) throw falloMcp(500, CODIGO_INTERNO, "El plugin MCP no esta montado en un router.");
  const catalogo = catalogoHerramientas(router, cfg, plugin.services ?? {}, soloPlugin);
  if (soloPlugin === null && cfg.registro !== false) catalogo.push(herramientaRegistrar(plugin));
  return catalogo;
}

/** Llama a la herramienta que pidio el modelo (con la sesion del request). */
async function llamaHerramienta(plugin: ServerPlugin, peticion: McpPeticion, ctx: ServerCtx, sesion: SessionInfo | null, cfg: McpConfig, soloPlugin: string | null): Promise<unknown> {
  const params = (peticion.params ?? {}) as Record<string, unknown>;
  const nombre = String(params["name"] ?? "");
  if (!nombre) throw falloMcp(400, CODIGO_PARAMS, "Falta el nombre de la herramienta.");
  const argumentos = (params["arguments"] ?? {}) as Record<string, unknown>;
  const catalogo = catalogoDe(plugin, cfg, soloPlugin);
  const herramienta = catalogo.find((h) => h.herramienta.name === nombre);
  if (!herramienta) throw falloMcp(404, CODIGO_PARAMS, `Herramienta desconocida: ${nombre}`);
  await exigePermiso(herramienta, sesion);
  try {
    const valor = await herramienta.ejecutar(argumentos, ctx as McpCtx);
    return { resultType: "complete", content: [{ type: "text", text: await textoDe(valor) }] };
  } catch (err) {
    if (esFalloMcp(err)) throw err;
    const mensaje = err instanceof Error ? err.message : String(err);
    return { resultType: "complete", content: [{ type: "text", text: mensaje }], isError: true };
  }
}

/** Lee un recurso (los del API: `der://<entidad>`; los de la app: los que declara en `cfg.recursos`). */
async function leeRecurso(plugin: ServerPlugin, peticion: McpPeticion, ctx: ServerCtx, cfg: McpConfig): Promise<unknown> {
  const router = plugin.router;
  if (!router) throw falloMcp(500, CODIGO_INTERNO, "El plugin MCP no esta montado en un router.");
  const params = (peticion.params ?? {}) as Record<string, unknown>;
  const uri = String(params["uri"] ?? "");
  if (!uri) throw falloMcp(400, CODIGO_PARAMS, "Falta la URI del recurso.");
  const dePlugin = recursosDePlugins(router, cfg).find((r) => r.recurso.uri === uri);
  if (dePlugin) {
    const contenido = await dePlugin.recurso.leer(ctx);
    return { resultType: "complete", contents: [{ uri, mimeType: dePlugin.recurso.mimeType ?? "application/json", text: await textoDe(contenido) }] };
  }
  const propia = (cfg.recursos ?? []).find((r) => r.uri === uri);
  if (propia) {
    const mapa = (plugin.services?.["mcp.recursos"] ?? {}) as Record<string, (ctx: McpCtx) => Promise<unknown>>;
    const fn = mapa[uri];
    if (!fn) throw falloMcp(404, CODIGO_RECURSO, `El recurso «${uri}» no tiene implementacion.`);
    const contenido = await fn(ctx as McpCtx);
    return { resultType: "complete", contents: [{ uri, mimeType: propia.mimeType ?? "application/json", text: await textoDe(contenido) }] };
  }
  const catalogo = catalogoRecursos(router, cfg);
  const base = catalogo.find((r) => r.uri === uri) ?? catalogo.find((r) => uri.startsWith(`${r.uri}/`));
  if (!base) throw falloMcp(404, CODIGO_RECURSO, `Recurso desconocido: ${uri}`);
  const plural = base.uri.replace(/^der:\/\//, "");
  const resto = uri.slice(base.uri.length).replace(/^\//, "");
  const ctrl = router.controllers.find((c) => c.entity.pluralPath.join("/") === plural);
  if (!ctrl) throw falloMcp(404, CODIGO_RECURSO, `Recurso desconocido: ${uri}`);
  if (!resto) {
    const filas = await ctrl.list(ctx as never);
    return { resultType: "complete", contents: [{ uri, mimeType: "application/json", text: await textoDe(filas) }] };
  }
  const fila = await ctrl.get(ctrl.entity.pojoFromPks(resto.split("/")) as never, ctx as never);
  return { resultType: "complete", contents: [{ uri, mimeType: "application/json", text: await textoDe(fila) }] };
}

/** El prompt pedido (los que declara la app en `cfg.prompts`, con sus argumentos ya puestos). */
function tomaPrompt(cfg: McpConfig, peticion: McpPeticion): unknown {
  const params = (peticion.params ?? {}) as Record<string, unknown>;
  const nombre = String(params["name"] ?? "");
  const propio = (cfg.prompts ?? []).find((p) => p.nombre === nombre);
  if (!propio) throw falloMcp(404, CODIGO_PARAMS, `Prompt desconocido: ${nombre}`);
  const argumentos = (params["arguments"] ?? {}) as Record<string, unknown>;
  const texto = propio.texto.replace(/\{\{(\w+)\}\}/g, (_m, clave: string) => String(argumentos[clave] ?? ""));
  return {
    resultType: "complete",
    ...(propio.descripcion ? { description: propio.descripcion } : {}),
    messages: [{ role: "user", content: { type: "text", text: texto } }],
  };
}

/** Los metodos que NO exigen sesion: el apretón de manos (el cliente negocia antes de tener credencial). */
export function esPublico(metodo: string): boolean {
  return metodo === "initialize" || metodo === "server/discover" || metodo === "ping" || metodo === "notifications/initialized";
}

/** Despacha el metodo MCP (la tabla de metodos del protocolo). */
export async function despacha(plugin: ServerPlugin, peticion: McpPeticion, ctx: ServerCtx, sesion: SessionInfo | null, cfg: McpConfig, soloPlugin: string | null, versiones: string[]): Promise<unknown> {
  const router = plugin.router;
  if (peticion.method === "initialize") return servidorMcp(cfg, versiones);
  if (peticion.method === "server/discover") {
    const srv = servidorMcp(cfg, versiones);
    return {
      resultType: "complete",
      supportedVersions: versiones,
      capabilities: srv.capabilities,
      _meta: { "io.modelcontextprotocol/serverInfo": srv.serverInfo },
      ...(srv.instructions ? { instructions: srv.instructions } : {}),
      ttlMs: 3600000,
      cacheScope: "public",
    };
  }
  if (peticion.method === "ping") return {};
  if (peticion.method === "notifications/initialized") return undefined;
  if (peticion.method === "tools/list") {
    if (!router) throw falloMcp(500, CODIGO_INTERNO, "El plugin MCP no esta montado en un router.");
    const catalogo = catalogoDe(plugin, cfg, soloPlugin);
    return { resultType: "complete", tools: catalogo.map((h) => h.herramienta), ttlMs: 300000, cacheScope: "private" };
  }
  if (peticion.method === "tools/call") return await llamaHerramienta(plugin, peticion, ctx, sesion, cfg, soloPlugin);
  if (peticion.method === "resources/list") {
    if (!router) throw falloMcp(500, CODIGO_INTERNO, "El plugin MCP no esta montado en un router.");
    return { resultType: "complete", resources: catalogoRecursos(router, cfg), ttlMs: 600000, cacheScope: "private" };
  }
  if (peticion.method === "resources/read") return await leeRecurso(plugin, peticion, ctx, cfg);
  if (peticion.method === "prompts/list") return { resultType: "complete", prompts: catalogoPrompts(cfg), ttlMs: 600000, cacheScope: "public" };
  if (peticion.method === "prompts/get") return tomaPrompt(cfg, peticion);
  throw falloMcp(404, CODIGO_METODO, `Metodo MCP desconocido: ${peticion.method}`);
}
