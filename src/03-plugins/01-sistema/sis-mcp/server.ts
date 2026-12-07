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
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { mcpPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/index.ts";
import { herramientaRegistrar } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/entidades.ts";
import { catalogoHerramientas, catalogoMcp, catalogoPrompts, catalogoRecursos, recursosDePlugins, registroMcp, CODIGO_AUTOR, CODIGO_INTERNO, CODIGO_METODO, CODIGO_PARAMS, CODIGO_RECURSO, exigePermiso, esFalloMcp, falloMcp, respuestaError, respuestaOk, servidorMcp, textoResultado, validaNombre, validaPeticion, VERSIONES_MCP } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/protocolo.ts";
import type { McpClave, McpConfig, McpCtx, McpHerramientaInterna, McpPeticion, McpRespuesta } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/schemas.ts";
import { ZMcpConfig } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-mcp/schemas.ts";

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

/** El texto del resultado de una herramienta (si el handler devolvio una Response, su cuerpo). */
async function textoDe(valor: unknown): Promise<string> {
  if (valor instanceof Response) return await valor.text();
  return textoResultado(valor);
}

/** Compara dos cadenas sin filtrar el tiempo (la clave de la credencial). */
function igual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

/** La clave de maquina que trae la peticion (si es una de las declaradas en `cfg.claves`). */
function claveDe(req: Request, cfg: McpConfig): McpClave | null {
  const claves = cfg.claves ?? {};
  const cabecera = req.headers.get("authorization") ?? "";
  const bearer = /^Bearer\s+(.+)$/i.exec(cabecera)?.[1] ?? "";
  const candidata = bearer || (req.headers.get("x-api-key") ?? "");
  if (!candidata) return null;
  for (const [clave, datos] of Object.entries(claves)) {
    if (!igual(clave, candidata)) continue;
    return {
      nombre: datos.nombre ?? "maquina",
      ...(datos.rol ? { rol: datos.rol } : {}),
      ...(datos.iapp ? { iapp: datos.iapp } : {}),
      ...(datos.acciones ? { acciones: datos.acciones } : {}),
    };
  }
  return null;
}

/** La sesion que representa una clave de maquina (con su rol y sus acciones). */
function sesionDeClave(clave: McpClave): SessionInfo {
  const id = `clave:${clave.nombre ?? "maquina"}`;
  const claims: Record<string, unknown> = { sub: id };
  if (clave.iapp) claims["iapp"] = clave.iapp;
  if (clave.acciones) claims["acciones"] = clave.acciones;
  return { id, claims, ...(clave.rol ? { role: clave.rol } : {}) };
}

/**
 * La sesion de la peticion: la clave de maquina si la hay; si no, la sesion que extrajo el router; si hay cabecera
 * de autorizacion pero no sesion, el token no vale (el router dejo pasar el error por ser una ruta publica).
 */
async function sesionDe(req: Request, ctx: ServerCtx, cfg: McpConfig): Promise<SessionInfo | null> {
  const clave = claveDe(req, cfg);
  if (clave) return sesionDeClave(clave);
  const sesion = ctx.session ?? (ctx.state?.["session"] as SessionInfo | null | undefined) ?? null;
  if (sesion) return sesion;
  if (req.headers.get("authorization") && registry.secured) {
    const extract = registry.security.extract;
    if (extract) return await extract(req);
  }
  return null;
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
  const router = plugin.router;
  if (!router) throw falloMcp(500, CODIGO_INTERNO, "El plugin MCP no esta montado en un router.");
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

/** Despacha el metodo MCP (la tabla de metodos del protocolo). */
async function despacha(plugin: ServerPlugin, peticion: McpPeticion, ctx: ServerCtx, sesion: SessionInfo | null, cfg: McpConfig, soloPlugin: string | null): Promise<unknown> {
  const router = plugin.router;
  const versiones = versionesDe(cfg);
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

/** Los metodos que NO exigen sesion: el apretón de manos (el cliente negocia antes de tener credencial). */
function esPublico(metodo: string): boolean {
  return metodo === "initialize" || metodo === "server/discover" || metodo === "ping" || metodo === "notifications/initialized";
}

/** Atiende un POST MCP (el agregado `POST /mcp` o el de un plugin `POST /mcp/{plugin}`): una petición JSON-RPC, una respuesta. */
async function atender(plugin: ServerPlugin, input: ExtraRouteInput, ctx: ServerCtx, soloPlugin: string | null): Promise<Response> {
  const cfg = configDe(plugin);
  const req = input.request;
  const cuerpo = input.body;
  const id = (cuerpo as McpPeticion | undefined)?.id ?? null;
  try {
    const origen = req.headers.get("origin");
    if (origen && cfg.origenes?.length && !cfg.origenes.includes(origen)) {
      throw falloMcp(403, CODIGO_AUTOR, "Origen no permitido.");
    }
    const peticion = validaPeticion(req, cuerpo, versionesDe(cfg));
    validaNombre(req, peticion);
    const sesion = await sesionDe(req, ctx, cfg);
    if (!sesion && cfg.requiereSesion !== false && !esPublico(peticion.method)) {
      throw falloMcp(401, CODIGO_AUTOR, "El endpoint MCP exige una sesion valida (Authorization: Bearer).");
    }
    const esNotificacion = peticion.id === undefined || peticion.id === null;
    const resultado = await despacha(plugin, peticion, ctx, sesion, cfg, soloPlugin);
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
