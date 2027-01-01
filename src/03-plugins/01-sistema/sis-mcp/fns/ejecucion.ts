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
import { herramientaRegistrar } from "./entidades.ts";
import { proponer } from "./propuestas.ts";
import { catalogoHerramientas, catalogoPrompts, catalogoRecursos, esFalloMcp, esLectura, exigePermiso, falloMcp, recursosDePlugins, servidorMcp, textoResultado } from "./protocolo.ts";
import type { McpConfig, McpCtx, McpHerramientaInterna, McpPasoPedido, McpPeticion, McpPropuesta, McpResultado, McpHerramienta, McpEsquema } from "../schemas.ts";
import { MCP_ALCANCE, MCP_CLAVE_ARGUMENTOS, MCP_CLAVE_META, MCP_CLAVE_NOMBRE, MCP_CLAVE_URI, MCP_HERRAMIENTA_PROPONER, ZMcpProponer, CODIGO_INTERNO, CODIGO_METODO, CODIGO_PARAMS, CODIGO_RECURSO, MCP_METODOS, MCP_METODOS_PUBLICOS, MCP_META_SERVIDOR, MCP_MIME_JSON, MCP_PREFIJO_URI, MCP_ROL_MENSAJE, MCP_SERVICIO_RECURSOS, MCP_TIPO_RESULTADO, MCP_TIPO_TEXTO, MCP_TTL_DESCUBRIMIENTO, MCP_TTL_HERRAMIENTAS, MCP_TTL_LISTAS } from "../schemas.ts";
import { z } from "zod";

/** El texto del resultado de una herramienta (si el handler devolvio una Response, su cuerpo). */
async function textoDe(valor: unknown): Promise<string> {
  if (valor instanceof Response) return await valor.text();
  return textoResultado(valor);
}

/** El catalogo del endpoint: el del servidor, mas la herramienta de registro (solo en `/mcp`, no por plugin). */
export function catalogoDe(plugin: ServerPlugin, cfg: McpConfig, soloPlugin: string | null): McpHerramientaInterna[] {
  const router = plugin.router;
  if (!router) throw falloMcp(500, CODIGO_INTERNO, "El plugin MCP no esta montado en un router.");
  const catalogo = catalogoHerramientas(router, cfg, plugin.services ?? {}, soloPlugin);
  if (soloPlugin === null && cfg.registro !== false) catalogo.push(herramientaRegistrar(plugin));
  return catalogo;
}

/** La herramienta que propone varios pasos juntos: solo en `/mcp` (no por plugin) y nunca dentro de otra propuesta. */
function herramientaProponer(): McpHerramienta {
  return {
    name: MCP_HERRAMIENTA_PROPONER,
    title: "proponer varios pasos",
    description: "Propone varias acciones en orden, en una sola propuesta. No ejecuta nada: la persona la aprueba.",
    inputSchema: z.toJSONSchema(ZMcpProponer, { unrepresentable: "any" }) as McpEsquema,
    annotations: { title: "proponer varios pasos", readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  };
}

/** El resultado de una herramienta que escribe: la propuesta, en texto y en datos. */
function resultadoPropuesta(propuesta: McpPropuesta): McpResultado {
  return { resultType: MCP_TIPO_RESULTADO, content: [{ type: MCP_TIPO_TEXTO, text: textoResultado(propuesta) }], structuredContent: propuesta };
}

/** Llama a la herramienta que pidio el modelo (con la sesion del request). */
async function llamaHerramienta(plugin: ServerPlugin, peticion: McpPeticion, ctx: ServerCtx, sesion: SessionInfo | null, cfg: McpConfig, soloPlugin: string | null): Promise<unknown> {
  const params = (peticion.params ?? {}) as Record<string, unknown>;
  const nombre = String(params[MCP_CLAVE_NOMBRE] ?? "");
  if (!nombre) throw falloMcp(400, CODIGO_PARAMS, "Falta el nombre de la herramienta.");
  const argumentos = (params[MCP_CLAVE_ARGUMENTOS] ?? {}) as Record<string, unknown>;
  const request = ctx.request as Request;
  if (nombre === MCP_HERRAMIENTA_PROPONER && soloPlugin === null) return resultadoPropuesta(await proponer(plugin, request, sesion, cfg, argumentos["pasos"] as McpPasoPedido[]));
  const catalogo = catalogoDe(plugin, cfg, soloPlugin);
  const herramienta = catalogo.find((h) => h.herramienta.name === nombre);
  if (!herramienta) throw falloMcp(404, CODIGO_PARAMS, `Herramienta desconocida: ${nombre}`);
  if (!esLectura(herramienta)) return resultadoPropuesta(await proponer(plugin, request, sesion, cfg, [{ accion: nombre, datos: argumentos }], soloPlugin));
  await exigePermiso(herramienta, sesion);
  try {
    const valor = await herramienta.ejecutar(argumentos, ctx as McpCtx);
    return { resultType: MCP_TIPO_RESULTADO, content: [{ type: MCP_TIPO_TEXTO, text: await textoDe(valor) }] };
  } catch (err) {
    if (esFalloMcp(err)) throw err;
    const mensaje = err instanceof Error ? err.message : String(err);
    return { resultType: MCP_TIPO_RESULTADO, content: [{ type: MCP_TIPO_TEXTO, text: mensaje }], isError: true };
  }
}

/** Lee un recurso (los del API: `der://<entidad>`; los de la app: los que declara en `cfg.recursos`). */
async function leeRecurso(plugin: ServerPlugin, peticion: McpPeticion, ctx: ServerCtx, cfg: McpConfig): Promise<unknown> {
  const router = plugin.router;
  if (!router) throw falloMcp(500, CODIGO_INTERNO, "El plugin MCP no esta montado en un router.");
  const params = (peticion.params ?? {}) as Record<string, unknown>;
  const uri = String(params[MCP_CLAVE_URI] ?? "");
  if (!uri) throw falloMcp(400, CODIGO_PARAMS, "Falta la URI del recurso.");
  const dePlugin = recursosDePlugins(router, cfg).find((r) => r.recurso.uri === uri);
  if (dePlugin) {
    const contenido = await dePlugin.recurso.leer(ctx);
    return { resultType: MCP_TIPO_RESULTADO, contents: [{ uri, mimeType: dePlugin.recurso.mimeType ?? MCP_MIME_JSON, text: await textoDe(contenido) }] };
  }
  const propia = (cfg.recursos ?? []).find((r) => r.uri === uri);
  if (propia) {
    const mapa = (plugin.services?.[MCP_SERVICIO_RECURSOS] ?? {}) as Record<string, (ctx: McpCtx) => Promise<unknown>>;
    const fn = mapa[uri];
    if (!fn) throw falloMcp(404, CODIGO_RECURSO, `El recurso «${uri}» no tiene implementacion.`);
    const contenido = await fn(ctx as McpCtx);
    return { resultType: MCP_TIPO_RESULTADO, contents: [{ uri, mimeType: propia.mimeType ?? MCP_MIME_JSON, text: await textoDe(contenido) }] };
  }
  const catalogo = catalogoRecursos(router, cfg);
  const base = catalogo.find((r) => r.uri === uri) ?? catalogo.find((r) => uri.startsWith(`${r.uri}/`));
  if (!base) throw falloMcp(404, CODIGO_RECURSO, `Recurso desconocido: ${uri}`);
  const plural = base.uri.startsWith(MCP_PREFIJO_URI) ? base.uri.slice(MCP_PREFIJO_URI.length) : base.uri;
  const resto = uri.slice(base.uri.length).replace(/^\//, "");
  const ctrl = router.controllers.find((c) => c.entity.pluralPath.join("/") === plural);
  if (!ctrl) throw falloMcp(404, CODIGO_RECURSO, `Recurso desconocido: ${uri}`);
  if (!resto) {
    const filas = await ctrl.list(ctx as never);
    return { resultType: MCP_TIPO_RESULTADO, contents: [{ uri, mimeType: MCP_MIME_JSON, text: await textoDe(filas) }] };
  }
  const fila = await ctrl.get(ctrl.entity.pojoFromPks(resto.split("/")) as never, ctx as never);
  return { resultType: MCP_TIPO_RESULTADO, contents: [{ uri, mimeType: MCP_MIME_JSON, text: await textoDe(fila) }] };
}

/** El prompt pedido (los que declara la app en `cfg.prompts`, con sus argumentos ya puestos). */
function tomaPrompt(cfg: McpConfig, peticion: McpPeticion): unknown {
  const params = (peticion.params ?? {}) as Record<string, unknown>;
  const nombre = String(params[MCP_CLAVE_NOMBRE] ?? "");
  const propio = (cfg.prompts ?? []).find((p) => p.nombre === nombre);
  if (!propio) throw falloMcp(404, CODIGO_PARAMS, `Prompt desconocido: ${nombre}`);
  const argumentos = (params[MCP_CLAVE_ARGUMENTOS] ?? {}) as Record<string, unknown>;
  const texto = propio.texto.replace(/\{\{(\w+)\}\}/g, (_m, clave: string) => String(argumentos[clave] ?? ""));
  return {
    resultType: MCP_TIPO_RESULTADO,
    ...(propio.descripcion ? { description: propio.descripcion } : {}),
    messages: [{ role: MCP_ROL_MENSAJE.user, content: { type: MCP_TIPO_TEXTO, text: texto } }],
  };
}

/** Los metodos que NO exigen sesion: el apretón de manos (el cliente negocia antes de tener credencial). */
export function esPublico(metodo: string): boolean { return MCP_METODOS_PUBLICOS.includes(metodo); }

/** Despacha el metodo MCP (la tabla de metodos del protocolo). */
export async function despacha(plugin: ServerPlugin, peticion: McpPeticion, ctx: ServerCtx, sesion: SessionInfo | null, cfg: McpConfig, soloPlugin: string | null, versiones: string[]): Promise<unknown> {
  const router = plugin.router;
  if (peticion.method === MCP_METODOS.initialize) return servidorMcp(cfg, versiones, peticion.params?.["protocolVersion"]);
  if (peticion.method === MCP_METODOS.discover) {
    const srv = servidorMcp(cfg, versiones);
    return {
      resultType: MCP_TIPO_RESULTADO,
      supportedVersions: versiones,
      capabilities: srv.capabilities,
      [MCP_CLAVE_META]: { [MCP_META_SERVIDOR]: srv.serverInfo },
      ...(srv.instructions ? { instructions: srv.instructions } : {}),
      ttlMs: MCP_TTL_DESCUBRIMIENTO,
      cacheScope: MCP_ALCANCE.publico,
    };
  }
  if (peticion.method === MCP_METODOS.ping) return {};
  if (peticion.method === MCP_METODOS.initialized) return undefined;
  if (peticion.method === MCP_METODOS.toolsList) {
    if (!router) throw falloMcp(500, CODIGO_INTERNO, "El plugin MCP no esta montado en un router.");
    const catalogo = catalogoDe(plugin, cfg, soloPlugin);
    return { resultType: MCP_TIPO_RESULTADO, tools: [...catalogo.map((h) => h.herramienta), ...(soloPlugin === null ? [herramientaProponer()] : [])], ttlMs: MCP_TTL_HERRAMIENTAS, cacheScope: MCP_ALCANCE.privado };
  }
  if (peticion.method === MCP_METODOS.toolsCall) return await llamaHerramienta(plugin, peticion, ctx, sesion, cfg, soloPlugin);
  if (peticion.method === "resources/list") {
    if (!router) throw falloMcp(500, CODIGO_INTERNO, "El plugin MCP no esta montado en un router.");
    return { resultType: MCP_TIPO_RESULTADO, resources: catalogoRecursos(router, cfg), ttlMs: MCP_TTL_LISTAS, cacheScope: MCP_ALCANCE.privado };
  }
  if (peticion.method === MCP_METODOS.resourcesRead) return await leeRecurso(plugin, peticion, ctx, cfg);
  if (peticion.method === MCP_METODOS.promptsList) return { resultType: MCP_TIPO_RESULTADO, prompts: catalogoPrompts(cfg), ttlMs: MCP_TTL_LISTAS, cacheScope: MCP_ALCANCE.publico };
  if (peticion.method === MCP_METODOS.promptsGet) return tomaPrompt(cfg, peticion);
  throw falloMcp(404, CODIGO_METODO, `Metodo MCP desconocido: ${peticion.method}`);
}
