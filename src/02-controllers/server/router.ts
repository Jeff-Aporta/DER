/**
 * Router HTTP sobre Request/Response estándar (Web API). Construye la TABLA DE RUTAS (una por acción del controller)
 * que luego registra cada host:
 *
 * ```ts
 * const router = createRouter([productos, categorias], { basePath: "/api", cors: true, plugins: [auth, permisos] });
 * Deno.serve(router.fetch);                          // Deno / Bun / Node (matcher genérico)
 * registerAzure(app, router);                        // Azure Functions: una función por ruta
 * export default defineWorker((env) => router);      // Cloudflare Workers
 * ```
 *
 * Seguridad: las puertas del registro global (`registry.security`). Sin `extract` no hay seguridad (skip). Con ella, cada
 * request saca su sesión (`ctx.session`, `ctx.state.session`); una ruta `protected` exige sesión válida y, si además
 * evalúa `permissions`, consulta `permissions(sesión, acción, entidad)`; el valor efectivo viaja en `ctx.state.permiso`.
 * Los plugins (`createServer`) aportan sus puertas; entran al registro sólo donde el consumidor no definió la suya.
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/servidor.md
 */
import { encodeEvent, TextChannel } from "@Jeff-Aporta/DER/src/00-common/sse.ts";
import { HttpError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { Ambito, CanFn, Capacidad, FalloMiddleware, Include, Proveedores, RouteMatch, SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { PREFIJOS_RAIZ_RESERVADOS } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { decodeQuery } from "@Jeff-Aporta/DER/src/01-objects/query.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { Entity } from "@Jeff-Aporta/DER/src/01-objects/entity.ts";
import { apiIndexMd, composeFromSources, vaultHtml } from "@Jeff-Aporta/DER/src/02-controllers/server/doc.ts";
import { checkControllerSecurity, checkRouteSecurity, controllerRouteSpecs, controllerSecurity, entityPathRoutes, joinPath, literalCount, matchTemplate, routeId, routeKey, routeSecurity } from "@Jeff-Aporta/DER/src/02-controllers/server/routes.ts";
import { aplicarRenombres } from "@Jeff-Aporta/DER/src/02-controllers/server/migraciones.ts";
import { resolverCapacidades } from "@Jeff-Aporta/DER/src/02-controllers/server/capacidades.ts";
import type { Autorizacion, CorsOptions, DocSheet, ExtraRoute, ExtraRouteInput, OpcionesPeticion, RouteDef, RouteInfo, RouterOptions, ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";

/** `?v=1` (o cualquier valor salvo `0`/`false`) pide la vista HTML del mismo endpoint `/doc`. `?v=` vacío cuenta como truthy. */
function wantsView(url: URL): boolean {
  const v = url.searchParams.get("v");
  return v !== null && v !== "0" && v.toLowerCase() !== "false";
}

function markdown(text: string): Response {
  return new Response(text, { headers: { "content-type": "text/markdown; charset=utf-8" } });
}

function html(text: string): Response {
  return new Response(text, { headers: { "content-type": "text/html; charset=utf-8" } });
}

function json(status: number, body: unknown): Response {
  return body === undefined ? new Response(null, { status: 204 }) : Response.json(body, { status });
}

/** El motivo de una respuesta de error (su `error`, o su texto). */
async function textoError(res: Response): Promise<string> {
  const texto = await res.text();
  try {
    const error = (JSON.parse(texto) as { error?: unknown }).error;
    return typeof error === "string" ? error : texto;
  } catch {
    return texto;
  }
}

/** Tabla de rutas + ejecución común (contexto, seguridad, guard, CORS, errores) para todo host. */
export class Router {
  /** Segmentos del `basePath` (`["api"]`). */
  readonly basePath: string[];
  /** Tabla de rutas (relativas al basePath): lo que registra cada host. */
  readonly routes: RouteDef[];
  /** Rutas de RAÍZ (en el ORIGEN, fuera del basePath): las que montan los plugins (`rootPaths`) y las del consumidor (`raiz`). */
  readonly rootRoutes: RouteDef[];
  readonly #cors: Required<CorsOptions> | null;
  /** Controllers propios + los que aportan los plugins. */
  readonly controllers: ServerController<any>[];
  /** Plugins armados con `createServer` que aportan controllers, rutas y puertas. */
  readonly plugins: ServerPlugin[];

  constructor(controllers: ServerController<any>[], readonly options: RouterOptions = {}) {
    this.plugins = options.plugins ?? [];
    this.controllers = [...controllers, ...this.plugins.flatMap((p) => p.list)];
    this.basePath = (options.basePath ?? "").split("/").filter(Boolean);
    const cors = options.cors;
    this.#cors = cors ? { origin: "*", methods: "GET, POST, PUT, DELETE, PATCH, OPTIONS", headers: "content-type, authorization, accept", maxAge: 86400, ...(cors === true ? {} : cors) } : null;
    for (const plugin of this.plugins) {
      plugin.router = this;
      // las puertas del plugin entran al registro sólo donde el consumidor no definió la suya
      const hooks = registry.security;
      registry.secure({ ...(hooks.extract ? {} : { extract: plugin.security.extract }), ...(hooks.protected ? {} : { protected: plugin.security.protected }), ...(hooks.permissions ? {} : { permissions: plugin.security.permissions }) });
    }
    this.routes = this.#buildRoutes();
    this.rootRoutes = this.#buildRootRoutes();
    // capacidades: proveedores (los del consumidor ganan; permisos se compone) y orden de seed; requisito sin proveedor = error
    const resueltas = resolverCapacidades(this.plugins, options.capacidades ?? {}, registry.secured);
    this.#proveedores = resueltas.proveedores;
    this.#orden = resueltas.orden;
    // ya montado todo: cada plugin puede validar lo que necesita del router (un error aquí detiene el arranque)
    for (const plugin of this.plugins) plugin.def.mounted?.call(plugin);
  }

  #proveedores: Partial<Proveedores> = {};
  #orden: ServerPlugin[] = [];

  /** El proveedor de una capacidad (`null` si nadie la ofrece: una capacidad opcional es `T | null`, sin casts). */
  capacidad<K extends Capacidad>(cap: K): Proveedores[K] | null { return this.#proveedores[cap] ?? null; }

  /** basePath normalizado (`/api` o ""). */
  get basePathStr(): string { return this.basePath.length ? `/${this.basePath.join("/")}` : ""; }

  // ================================================================ tabla de rutas

  #buildRoutes(): RouteDef[] {
    const routes: RouteDef[] = [];
    const seen = new Map<string, string>();
    const push = (def: RouteDef, origen: string) => {
      const key = routeKey(def.method, def.path);
      const previa = seen.get(key);
      if (previa) throw new Error(`Ruta duplicada o ambigua: ${def.method} /${def.path} (${origen}) ya la registró ${previa}`);
      seen.set(key, origen);
      routes.push(def);
    };
    const docInfo: RouteInfo = { id: routeId("GET", "doc"), method: "GET", path: "doc", kind: "doc", name: "doc", sse: false, security: routeSecurity(false) };
    push({ ...docInfo, handle: (req, _params, opciones) => this.#run(docInfo, req, () => this.#docResponse(req), opciones) }, "router");
    for (const ctrl of this.controllers) {
      for (const spec of controllerRouteSpecs(ctrl)) {
        const ruta = routeId(spec.method, spec.path);
        // lo contradictorio da error AL REGISTRAR la ruta (nunca al pedirla: los resolutores no lanzan)
        checkControllerSecurity(ctrl, spec.name, ruta);
        if (spec.name === "list" && !spec.sse) checkControllerSecurity(ctrl, "query", ruta);
        const info: RouteInfo = { id: ruta, method: spec.method, path: joinPath(spec.path), kind: spec.name === "doc" ? "doc" : "action", name: spec.name, entity: ctrl.entity.name, sse: spec.sse, security: controllerSecurity(ctrl, spec.name) };
        // `GET plural` es `list`; con `?q=` es `query` (misma ruta, otra acción y su propia seguridad)
        const queryExposed = !ctrl.config.expose || ctrl.config.expose.includes("query");
        const queryInfo: RouteInfo = { ...info, name: "query", security: controllerSecurity(ctrl, "query") };
        const handle = (req: Request, params: Record<string, string>, opciones?: OpcionesPeticion) => {
          const esQuery = spec.name === "list" && !spec.sse && new URL(req.url).searchParams.has("q");
          if (esQuery && !queryExposed) return Promise.resolve(this.#withCors(json(404, { error: "Ruta no encontrada" })));
          const m: RouteMatch = { name: esQuery ? "query" : spec.name, pks: spec.pkParams.map((k) => params[k] ?? ""), sse: spec.sse };
          if (spec.endpoint) m.endpoint = spec.endpoint;
          return this.#run(esQuery ? queryInfo : info, req, (ctx) => this.#dispatch(ctrl, m, req, ctx), opciones);
        };
        push({ ...info, handle }, ctrl.entity.name);
      }
      for (const extra of [...entityPathRoutes(ctrl), ...(ctrl.config.routes ?? [])]) {
        for (const def of this.#extraDefs(extra, ctrl, ctrl.entity.name)) push(def, ctrl.entity.name);
      }
    }
    for (const extra of this.options.routes ?? []) {
      for (const def of this.#extraDefs(extra, this, "router")) push(def, "router");
    }
    for (const plugin of this.plugins) {
      for (const extra of plugin.routes) {
        for (const def of this.#extraDefs(extra, plugin, "router")) push(def, `plugin ${plugin.name}`);
      }
    }
    return routes;
  }

  /** Rutas de RAÍZ: las del consumidor (`raiz`) y las que montan los plugins fuera del `basePath` (el MCP). */
  #buildRootRoutes(): RouteDef[] {
    const routes: RouteDef[] = [];
    const seen = new Map<string, string>();
    const push = (def: RouteDef, origen: string): void => {
      const key = routeKey(def.method, def.path);
      const previa = seen.get(key);
      if (previa) throw new Error(`Ruta duplicada o ambigua: ${def.method} /${def.path} (${origen}) ya la registró ${previa}`);
      seen.set(key, origen);
      routes.push(def);
    };
    for (const extra of this.options.raiz ?? []) {
      this.#reservaPrefijo(extra.path, "");
      for (const def of this.#extraDefs(extra, this, "router")) push(def, "router");
    }
    for (const plugin of this.plugins) {
      for (const extra of plugin.rootRoutes) {
        this.#reservaPrefijo(extra.path, plugin.name);
        for (const def of this.#extraDefs(extra, plugin, "router")) push(def, `plugin ${plugin.name}`);
      }
    }
    return routes;
  }

  /**
   * Un prefijo de RAÍZ RESERVADO es de un plugin (y sólo suyo): el motor avisa al registrar la ruta y nombra a los dos.
   * `dueno` vacío = la app del consumidor (que tampoco puede pisarlo).
   */
  #reservaPrefijo(path: string, dueno: string): void {
    const prefijo = joinPath(path).split("/")[0] ?? "";
    const reservado = PREFIJOS_RAIZ_RESERVADOS[prefijo];
    if (!reservado) return;
    if (reservado === dueno) return;
    const quien = dueno ? `el plugin "${dueno}"` : "la app";
    throw new Error(`El prefijo de raíz "/${prefijo}" está reservado al plugin "${reservado}": ${quien} no puede servirlo`);
  }

  /**
   * Añade un controller DESPUÉS de construido y reconstruye la tabla de rutas (lo usan los plugins que registran
   * entidades en caliente, como el MCP). Si la tabla nueva choca con una ruta existente, el controller se descarta y
   * el error sube: el router queda como estaba.
   */
  registrar(ctrl: ServerController<any>): void {
    if (this.controllers.includes(ctrl)) return;
    this.controllers.push(ctrl);
    try {
      this.#reconstruir();
    } catch (err) {
      this.controllers.pop();
      throw err;
    }
  }

  /** Reconstruye la tabla de rutas (la de siempre, con los controllers que haya ahora). */
  #reconstruir(): void {
    this.routes.splice(0, this.routes.length, ...this.#buildRoutes());
    this.rootRoutes.splice(0, this.rootRoutes.length, ...this.#buildRootRoutes());
  }

  /** Ruta irregular (y su `/sse`) como RouteDef. */
  #extraDefs<Ctl>(extra: ExtraRoute<Ctl>, self: Ctl, entity: string): RouteDef[] {
    const path = joinPath(extra.path);
    const defs: RouteDef[] = [];
    const make = (sse: boolean): RouteDef => {
      const p = sse ? joinPath(path, "sse") : path;
      const info: RouteInfo = { id: extra.id ?? routeId(extra.method, p), method: extra.method, path: p, kind: "extra", name: extra.id ?? routeId(extra.method, p), sse, security: routeSecurity(extra.security) };
      checkRouteSecurity(extra.security, info.id);
      if (entity !== "router") info.entity = entity;
      return { ...info, handle: (req, params, opciones) => this.#run(info, req, (ctx) => this.#runExtra(extra, self, sse, req, params, ctx), opciones) };
    };
    if (extra.handler) defs.push(make(false));
    if (extra.sse) defs.push(make(true));
    if (!defs.length) throw new Error(`Ruta irregular ${extra.method} /${path}: falta handler o sse`);
    return defs;
  }

  /** Busca la ruta del request: los segmentos literales ganan sobre los parámetros. */
  match(method: string, pathname: string): { route: RouteDef; params: Record<string, string> } | null {
    const segs = pathname.split("/").filter(Boolean);
    // primero las del API (dentro del basePath); si no hay ninguna, las de RAÍZ (fuera de él: el MCP).
    if (this.basePath.every((b, i) => segs[i] === b)) {
      const dentro = this.#matchIn(this.routes, method, segs.slice(this.basePath.length));
      if (dentro) return dentro;
    }
    return this.#matchIn(this.rootRoutes, method, segs);
  }

  /** La ruta que mejor casa con el método y los segmentos (gana la de más literales). */
  #matchIn(routes: RouteDef[], method: string, segs: string[]): { route: RouteDef; params: Record<string, string> } | null {
    let best: { route: RouteDef; params: Record<string, string>; score: number } | null = null;
    for (const route of routes) {
      if (route.method !== method.toUpperCase()) continue;
      const params = matchTemplate(route.path, segs);
      if (!params) continue;
      const score = literalCount(route.path);
      if (!best || score > best.score) best = { route, params, score };
    }
    return best ? { route: best.route, params: best.params } : null;
  }

  /** ¿Alguna ruta (de cualquier método) atiende este path? (para los preflight `OPTIONS`). */
  #pathExists(pathname: string): boolean {
    return ["GET", "POST", "PUT", "DELETE", "PATCH"].some((m) => this.match(m, pathname));
  }

  /** Respuesta para el request, o `null` si ninguna ruta lo atiende. */
  /**
   * Respuesta para el request, o `null` si ninguna ruta lo atiende.
   *
   * `opciones` es para las peticiones INTERNAS (las que no llegan por la red): con `sesion` no se vuelve a extraer la
   * sesion del `Request` (la lleva ya resuelta) y con `empresa`/`app` se fija el ambito. El camino es el MISMO que por
   * HTTP: contexto, puerta, permiso, Zod y ganchos.
   */
  async handle(req: Request, opciones?: OpcionesPeticion): Promise<Response | null> {
    const url = new URL(req.url);
    if (req.method === "OPTIONS" && this.#cors) return this.#pathExists(url.pathname) ? this.preflight() : null;
    const found = this.match(req.method, url.pathname);
    return found ? await found.route.handle(req, found.params, opciones) : null;
  }

  /** Handler listo para `Deno.serve` / Workers: 404 si no hay ruta. */
  fetch = async (req: Request): Promise<Response> => (await this.handle(req)) ?? this.#withCors(json(404, { error: "Ruta no encontrada" }));

  /** Respuesta del preflight CORS. */
  preflight(): Response { return this.#withCors(new Response(null, { status: 204 })); }

  // ================================================================ ejecución común

  /** Lo que pasa ANTES de ejecutar una ruta: contexto, seguridad y guard (devuelve la respuesta si el guard la corta). */
  async #puertas(info: RouteInfo, req: Request, ctx: Partial<ServerCtx>, opciones?: OpcionesPeticion): Promise<Response | null> {
    Object.assign(ctx, { request: req, ...(info.sse ? { signal: req.signal } : {}), ...(await this.options.context?.(req)) });
    ctx.state = { ...ctx.state, route: info, basePath: this.basePathStr };
    await this.#security(info, req, ctx, opciones);
    return (await this.options.guard?.(info, req, ctx)) ?? null;
  }

  /**
   * ¿Dejaría pasar el servidor esta petición? Corre las MISMAS puertas que la ruta (sesión, ámbito, permiso y guard) sin
   * ejecutarla: quien pregunta desde otro sitio (el MCP) no tiene una segunda copia de los permisos.
   */
  async autoriza(req: Request): Promise<Autorizacion> {
    const found = this.match(req.method, new URL(req.url).pathname);
    if (!found) return { autorizada: false, status: 404, motivo: "Ruta no encontrada", state: {} };
    const ctx: Partial<ServerCtx> = {};
    try {
      const cortada = await this.#puertas(found.route, req, ctx);
      if (cortada) return { autorizada: false, status: cortada.status, motivo: await textoError(cortada), state: {} };
      return { autorizada: true, status: 200, motivo: "", state: ctx.state ?? {} };
    } catch (err) {
      const res = this.#errorResponse(err, req, found.route, ctx);
      return { autorizada: false, status: res.status, motivo: await textoError(res), state: {} };
    }
  }

  /** Contexto, seguridad, guard, CORS y errores: igual para toda ruta y todo host. */
  async #run(info: RouteInfo, req: Request, inner: (ctx: Partial<ServerCtx>) => Promise<Response>, opciones?: OpcionesPeticion): Promise<Response> {
    const ctx: Partial<ServerCtx> = {};
    try {
      // la señal sólo en SSE (detectar desconexión): leer req.signal en cada request dispara un aviso en Deno 2.9+
      const blocked = await this.#puertas(info, req, ctx, opciones);
      if (blocked) return this.#withCors(blocked);
      const res = await inner(ctx);
      // el middleware global: una respuesta 5xx (sin excepción) también es un fallo de la ruta.
      if (res.status >= 500) await this.#avisaFallo({ error: undefined, status: res.status, request: req, ruta: info, sesion: ctx.session ?? null, entrada: ctx.body });
      return this.#withCors(res);
    } catch (err) {
      const res = this.#errorResponse(err, req, info, ctx);
      await this.#avisaFallo({ error: err, status: res.status, request: req, ruta: info, sesion: ctx.session ?? null, entrada: ctx.body });
      return this.#withCors(res);
    }
  }

  /**
   * El MIDDLEWARE GLOBAL: avisa a los plugins que lo piden (`def.onFallo`) de que una ruta falló (excepción o 5xx).
   * Un plugin que falla al avisar NUNCA rompe la respuesta.
   */
  async #avisaFallo(fallo: FalloMiddleware): Promise<void> {
    for (const plugin of this.plugins) {
      const avisa = plugin.def.onFallo;
      if (!avisa) continue;
      try {
        await avisa.call(plugin, fallo);
      } catch (err) {
        console.error("[router] el middleware de un plugin falló", err instanceof Error ? err.message : String(err));
      }
    }
  }

  /** Puertas del registro: `extract` → sesión; ruta protegida → sesión válida; `permissions` → decisión (valor en `state.permiso`). */
  async #security(info: RouteInfo, req: Request, ctx: Partial<ServerCtx>, opciones?: OpcionesPeticion): Promise<void> {
    const state = ctx.state ?? {};
    ctx.state = state;
    let session: SessionInfo | null = null;
    const can: CanFn = (action, entity = null) => registry.decide(session, action, entity, { method: info.method, route: info });
    state["can"] = can;
    ctx.session = null;
    state["session"] = null;
    const porCapacidad = this.#proveedores.sesion ?? null;
    if (opciones?.sesion !== undefined) {
      session = opciones.sesion;
    } else {
      if (!registry.secured && !porCapacidad) return;
      try {
        session = porCapacidad ? await porCapacidad.sesion(req) : await registry.security.extract!(req);
      } catch (err) {
        if (info.security.protected) throw err;
      }
    }
    ctx.session = session;
    state["session"] = session;
    if (!info.security.protected) return;
    const logueado = registry.secured ? await registry.isLogged(session) : session !== null;
    if (!logueado || !session) throw new HttpError(401, `Requiere autenticación: ${info.id}`);
    const contexto = this.#proveedores.contexto ?? null;
    const delContexto: Ambito = contexto ? await contexto.ambito({ request: req, sesion: session, patron: info.path }) : { app: null, empresa: null };
    const appElegido = opciones?.app === undefined ? delContexto.app : opciones.app;
    const empresaElegida = opciones?.empresa === undefined ? delContexto.empresa : opciones.empresa;
    const ambito: Ambito = { app: appElegido, empresa: empresaElegida };
    state["ambito"] = ambito;
    if (!info.security.permissions) return;
    const accion = info.security.action ?? info.id;
    const porProveedor = this.#proveedores.permisos ? await this.#proveedores.permisos.decidir(session, accion, { ambito, metodo: info.method, ruta: info.id }) : null;
    const decision = porProveedor ?? await registry.decide(session, accion, info.entity ?? null, { method: info.method, route: info });
    if (!decision.allowed) throw new HttpError(403, decision.reason ?? `Sin permiso: ${info.id}`);
    state["permiso"] = decision.value;
  }

  /** Seed completo: tablas de todos los controllers (también los de los plugins, en cada base usada) y el seed de datos de cada plugin. Idempotente. */
  async seed(): Promise<void> {
    // 1) los renombres de tabla (el prefijo de dominio): idempotentes y ANTES de sembrar, para que el seed vea
    //    la base ya con los nombres nuevos y no cree tablas duplicadas.
    //    los declara cada plugin (su `def`): el núcleo no conoce los nombres de tabla de ningún plugin.
    for (const plugin of this.#orden) {
      const renombres = plugin.def.renombres ?? [];
      if (!renombres.length) continue;
      await aplicarRenombres(plugin.db.kysely, renombres);
    }
    // 2) el esquema de cada controller (que ademas migra los datos de los plugins consolidados)
    const visited = new Set<ServerController<any>>();
    for (const c of this.controllers) await c.seed({}, visited);
    // 3) el seed de cada plugin en orden topológico: los proveedores de una capacidad antes que quien la requiere
    for (const plugin of this.#orden) await plugin.seed();
  }

  #withCors(res: Response): Response {
    const cors = this.#cors;
    if (!cors) return res;
    const headers = new Headers(res.headers);
    headers.set("access-control-allow-origin", cors.origin);
    headers.set("access-control-allow-methods", cors.methods);
    headers.set("access-control-allow-headers", cors.headers);
    headers.set("access-control-max-age", String(cors.maxAge));
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  }

  async #runExtra<Ctl>(extra: ExtraRoute<Ctl>, self: Ctl, sse: boolean, req: Request, params: Record<string, string>, ctx: Partial<ServerCtx>): Promise<Response> {
    const url = new URL(req.url);
    const body = await readBody(req);
    const input: ExtraRouteInput = { request: req, params, query: url.searchParams, body };
    ctx.body = body;
    const full = this.#fullCtx(ctx);
    if (sse && extra.sse) {
      const handler = extra.sse;
      const ch = new TextChannel();
      queueMicrotask(async () => {
        try {
          await handler.call(self, input, (t) => ch.push(t), full);
          ch.close();
        } catch (e) {
          ch.close(e);
        }
      });
      return sseResponse(ch);
    }
    const result = await extra.handler?.call(self, input, full);
    return result instanceof Response ? result : json(200, result);
  }

  /** ctx completo para handlers propios (el de los controllers lo completa cada controller). */
  #fullCtx(ctx: Partial<ServerCtx>): ServerCtx {
    // la conexión sale del primer controller; si no hay ninguno (un server sólo con plugins sin tablas, como el CDN),
    // sale de la base del primer plugin.
    const exec = ctx.exec ?? this.controllers[0]?.db.kysely ?? this.plugins[0]?.db.kysely;
    if (!exec) throw new Error("Router sin controllers: no hay conexión para el ctx");
    return { state: {}, ...ctx, exec };
  }

  // ================================================================ documentación

  /** Doc general: el índice autogenerado del API + las fuentes de `options.doc` concatenadas como secciones. */
  async doc(): Promise<string> {
    const index = apiIndexMd(this.#documented().map((c) => c.entity), this.basePathStr);
    return composeFromSources(index, await this.#docSources(), this.options.docBase);
  }

  /** Hojas del libro del API: el índice general y la doc compuesta de cada controller. */
  async docSheets(): Promise<DocSheet[]> {
    const pool = this.#entities();
    const per = await Promise.all(this.#documented().map((c) => c.docSheet(this.basePathStr, pool)));
    return [{ path: "README.md", content: await this.doc() }, ...per];
  }

  /** `{base}/doc?v=1`: HTML del libro completo del API. */
  async docView(): Promise<string> {
    return vaultHtml(await this.docSheets(), this.options.docView?.title ?? "API · Documentación", this.options.docView);
  }

  /** Los controllers que publican su doc (`exposeDoc: true`). */
  #documented(): ServerController<any>[] { return this.controllers.filter((c) => c.docExposed()); }

  /** Todas las entidades del API: el diagrama de una entidad dibuja también sus vecinas. */
  #entities(): Entity<any>[] { return this.controllers.map((c) => c.entity); }

  async #docSources(): Promise<string[]> {
    const d = this.options.doc ?? [];
    return typeof d === "function" ? await d.call(this) : d;
  }

  async #docResponse(req: Request): Promise<Response> {
    return wantsView(new URL(req.url)) ? html(await this.docView()) : markdown(await this.doc());
  }

  // ================================================================ acciones del controller

  async #dispatch(ctrl: ServerController<any>, m: RouteMatch, req: Request, ctx: Partial<ServerCtx>): Promise<Response> {
    const url = new URL(req.url);
    const inc = url.searchParams.get("include");
    if (inc) ctx.include = parseQ(inc, "include") as Include;
    const e = ctrl.entity;
    if (m.name === "doc" && wantsView(url)) return html(await ctrl.docView(this.basePathStr, this.options.docView, this.#entities()));
    if (m.name === "doc") return markdown(await ctrl.doc(ctx));
    const body = await readBody(req);
    ctx.body = body;
    const q = url.searchParams.get("q");
    const qArg = q ? parseQ(q, "q") : undefined;
    if (m.name === "getCfg") return json(200, await ctrl.getCfg(ctx));
    if (m.name === "putCfg") return json(200, await ctrl.putCfg(requireObject(body), ctx));
    let arg: unknown;
    if (m.name === "get" || m.name === "delete") arg = e.pojoFromPks(m.pks);
    else if (m.name === "put") arg = e.pojoFromPks(m.pks, body);
    else if (m.name === "post") arg = requireObject(body);
    else if (m.name === "query") arg = qArg ?? {};
    else if (m.name === "postList" || m.name === "putList" || m.name === "deleteList") arg = requireArray(body);
    else if (m.name !== "list") arg = m.endpoint?.scope === "one" ? e.pojoFromPks(m.pks, body ?? qArg) : requireArray(body ?? qArg ?? []);
    if (m.sse) return sseResponse(await ctrl.openStream(m.name, arg, ctx));
    if (m.name === "post") return json(201, await ctrl.post(arg as never, ctx));
    if (m.name === "postList") return json(201, await ctrl.postList(arg as never, ctx));
    let result: unknown;
    if (m.name === "get") result = await ctrl.get(arg as never, ctx);
    else if (m.name === "put") result = await ctrl.put(arg as never, ctx);
    else if (m.name === "delete") result = await ctrl.delete(arg as never, ctx);
    else if (m.name === "list") result = await ctrl.list(ctx);
    else if (m.name === "query") result = await ctrl.query(arg as never, ctx);
    else if (m.name === "putList") result = await ctrl.putList(arg as never, ctx);
    else if (m.name === "deleteList") result = await ctrl.deleteList(arg as never, ctx);
    else return json(200, await ctrl.call(m.name, arg, ctx));
    return result === null ? json(404, { error: "No encontrado" }) : json(200, result);
  }

  #errorResponse(err: unknown, req: Request, info?: RouteInfo, ctx?: Partial<ServerCtx>): Response {
    if (err instanceof HttpError) return json(err.status, { error: err.message, ...(err.datos ?? {}) });
    if (err instanceof TypeError && /arreglo|JSON/.test(err.message)) return json(400, { error: err.message });
    if (this.options.onError) this.options.onError(err, req, info, ctx);
    else console.error(err);
    const msg = this.options.exposeErrors && err instanceof Error ? err.message : "Error interno";
    return json(500, { error: msg });
  }
}

/** Router listo para `Deno.serve(router.fetch)` o para registrar en un host. */
export function createRouter(controllers: ServerController<any>[], options?: RouterOptions): Router {
  return new Router(controllers, options);
}

/** Respuesta `text/event-stream`: un evento `message` por cada texto; `event: error` si el handler falla. */
function sseResponse(it: AsyncIterable<string>): Response {
  const enc = new TextEncoder();
  const iter = it[Symbol.asyncIterator]();
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const r = await iter.next();
        if (r.done) controller.close();
        else controller.enqueue(enc.encode(encodeEvent(r.value)));
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        controller.enqueue(enc.encode(encodeEvent(msg, "error")));
        controller.close();
      }
    },
    async cancel() { await iter.return?.(); },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache", "x-accel-buffering": "no" } });
}

/** Cuerpo JSON del request. Un cuerpo binario (content-type que no es JSON, texto ni formulario: `application/octet-stream`, `image/*`, `multipart/form-data`…) NO se consume: el handler lo lee de `input.request`. */
async function readBody(req: Request): Promise<unknown> {
  if (req.method === "GET" || req.method === "HEAD" || !req.body) return undefined;
  if (isBinaryBody(req.headers.get("content-type"))) return undefined;
  const text = await req.text();
  return text.trim() ? parseJson(text, "body") : undefined;
}

/** ¿El content-type es de un cuerpo que no se parsea como JSON? (vacío, `application/json`, `*+json`, `text/*` y `x-www-form-urlencoded` sí se parsean). */
function isBinaryBody(contentType: string | null): boolean {
  const ct = (contentType ?? "").split(";")[0]!.trim().toLowerCase();
  if (!ct || ct.startsWith("text/") || ct === "application/json" || ct.endsWith("+json") || ct === "application/x-www-form-urlencoded") return false;
  return true;
}

function parseJson(text: string, what: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new ValidationError(`${what}: JSON inválido`);
  }
}

/** Parámetro de URL (`q`, `include`): JSON en base64url o JSON plano. */
function parseQ(text: string, what: string): unknown {
  try {
    return decodeQuery(text);
  } catch {
    throw new ValidationError(`${what}: debe ser JSON en base64url`);
  }
}

function requireObject(v: unknown): Record<string, unknown> {
  if (v == null || typeof v !== "object" || Array.isArray(v)) throw new ValidationError("Se esperaba un objeto");
  return v as Record<string, unknown>;
}

function requireArray(v: unknown): unknown[] {
  if (!Array.isArray(v)) throw new ValidationError("Se esperaba un arreglo");
  return v;
}
