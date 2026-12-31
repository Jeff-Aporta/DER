/**
 * ClientController: misma entidad, mismas verificaciones (corren antes del fetch), pero las acciones son fetch a la API.
 *
 * ```ts
 * const productos = new ClientController(ProductoEntity, { baseUrl: "https://api.x.com/api", headers: () => ({ authorization }) });
 * const p = await productos.get({ iproducto: 1 });
 * for await (const t of productos.stream("post", nuevo)) console.log(t);   // POST producto/sse
 * ```
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/controllers.md
 */
import { BaseController } from "@Jeff-Aporta/DER/src/02-controllers/controller.ts";
import type { Entity } from "@Jeff-Aporta/DER/src/01-objects/entity.ts";
import type { Action, CfgAction, ClientConfig, ClientFail, ClientCtx, EndpointDef, HeadersSource, RespuestaCanal } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { HttpError, NotFoundError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { sanea } from "@Jeff-Aporta/DER/src/00-common/saneo.ts";
import type { Pojo } from "@Jeff-Aporta/DER/src/01-objects/pojo.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { encodeQuery } from "@Jeff-Aporta/DER/src/01-objects/query.ts";
import { parseEvents } from "@Jeff-Aporta/DER/src/00-common/sse.ts";

const SINGULAR: ReadonlySet<string> = new Set(["get", "put", "delete"]);

/** Las acciones de LECTURA (las que pueden ir por el canal en vivo). */
const LECTURAS: ReadonlySet<string> = new Set(["get", "list", "query"]);

/** Mensaje de error de una respuesta: `{ error }` JSON, el texto plano o `status statusText`. */
export async function errorMessage(res: Response): Promise<string> {
  const text = await res.text().catch(() => "");
  try {
    const j = JSON.parse(text);
    if (j && typeof j.error === "string") return j.error;
  } catch { /* texto plano */ }
  return text || `${res.status} ${res.statusText}`;
}

/**
 * Avisa de un fallo (lo que recibe `onFail`): el mismo aviso que por HTTP (el metodo, la ruta, el estado y el
 * mensaje, con el cuerpo saneado).
 */
function avisaFallo(
  config: { onFail?: ((fallo: ClientFail) => void) },
  method: string,
  path: string,
  body: unknown,
  status: number,
  message: string,
  url: string,
  stack?: string,
): void {
  try {
    const fallo: ClientFail = { method, path, status, message, controller: path.split("/")[0] ?? "", url };
    if (body !== undefined) fallo.body = sanea(body);
    if (stack !== undefined) fallo.stack = stack;
    config.onFail?.(fallo);
  } catch { /* el reporte de fallos nunca tumba la peticion */ }
}

/**
 * fetch con headers y manejo de errores, común al ClientController y a los plugins: 400 → ValidationError, otros ≥400 → HttpError.
 * 404 se devuelve como respuesta para que cada acción decida (null o error).
 */
export async function clientRequest(config: { baseUrl: string; fetch?: typeof fetch; headers?: HeadersSource; onFail?: ((fallo: ClientFail) => void)}, method: string, path: string, body?: unknown, ctx?: ClientCtx, accept = "application/json"): Promise<Response> {
  const headers = new Headers(typeof config.headers === "function" ? await config.headers() : config.headers);
  for (const [k, v] of new Headers(ctx?.headers)) headers.set(k, v);
  headers.set("accept", accept);
  if (body !== undefined) headers.set("content-type", "application/json");
  const init: RequestInit = { method, headers };
  if (body !== undefined) init.body = JSON.stringify(body);
  if (ctx?.signal) init.signal = ctx.signal;
  const url = `${config.baseUrl.replace(/\/+$/, "")}/${path}`;
  // El aviso lleva el contexto MÁXIMO y SANEADO (la entrada sin secretos): lo usa el autorreporte de errores.
  const avisar = (status: number, message: string, stack?: string) => {
    avisaFallo(config, method, path, body, status, message, url, stack);
  };
  let res: Response;
  try {
    res = await (config.fetch ?? fetch)(url, init);
  } catch (e) {
    const stack = e instanceof Error ? e.stack : undefined;
    avisar(0, (e as Error).message, stack);
    throw e;
  }
  if (res.ok || res.status === 404) return res;
  const msg = await errorMessage(res);
  avisar(res.status, msg);
  throw res.status === 400 ? new ValidationError(msg) : new HttpError(res.status, msg);
}

/** Controller del lado cliente: las mismas verificaciones que el server, ejecutadas antes de un `fetch` a la API. */
export class ClientController<P extends Pojo> extends BaseController<P, ClientCtx> {
  /** La ultima lectura (para la puesta al dia: lo que hay en pantalla). */
  #ultima: { accion: Action; arg: unknown; ctx: ClientCtx } | null = null;
  /** Los que oyen el cambio de lo que hay en pantalla. */
  #cambios = new Set<(datos: unknown) => void>();
  /** Suelta la oyeza de la puesta al dia (cuando el controller se va). */
  #soltarPuesta: (() => void) | undefined;

  constructor(entity: Entity<P>, readonly config: ClientConfig<P, ClientController<P>>) {
    super(entity, config);
    // El canal avisa (una vez) de que la app se ponga al dia: el controller vuelve a leer lo que tiene en pantalla.
    this.#soltarPuesta = config.canal?.alPonerAlDia(() => { void this.#ponerAlDia(); });
  }

  /** Lo que oye el cambio de lo que hay en pantalla (el canal aviso: se vuelve a leer). */
  alCambiar(fn: (datos: unknown) => void): () => void {
    this.#cambios.add(fn);
    return () => { this.#cambios.delete(fn); };
  }

  /** Cierra el controller: suelta la oyeza del canal y a quien lo oye (al cerrar la sesion no queda nada). */
  cerrar(): void {
    this.#soltarPuesta?.();
    this.#soltarPuesta = undefined;
    this.#cambios.clear();
    this.#ultima = null;
  }

  /** La puesta al dia: se vuelve a leer lo ultimo que se leyo y se lo pasa a quien oye. */
  async #ponerAlDia(): Promise<void> {
    const ultima = this.#ultima;
    if (!ultima) return;
    try {
      const datos = await this.execute(ultima.accion, ultima.arg, ultima.ctx);
      for (const fn of this.#cambios) {
        try {
          fn(datos);
        } catch { /* un oyente que falla no tumba a los demas */ }
      }
    } catch { /* la puesta al dia no tumba la app */ }
  }

  /** URL absoluta de una ruta relativa al `baseUrl` (normaliza la barra final). */
  url(path: string): string { return `${this.config.baseUrl.replace(/\/+$/, "")}/${path}`; }

  /** fetch de bajo nivel con las cabeceras de la config: 400 → `ValidationError`, ≥400 → `HttpError`, 404 se devuelve. */
  request(method: string, path: string, body?: unknown, ctx?: ClientCtx, accept = "application/json"): Promise<Response> {
    return clientRequest(this.config, method, path, body, ctx, accept);
  }

  protected makeCtx(partial?: Partial<ClientCtx>): ClientCtx {
    return { session: registry.session, ...partial };
  }

  #routeFor(name: string, arg: unknown, sse = false) {
    const ep = this.entity.endpoints[name];
    const needsPojo = SINGULAR.has(name) || ep?.scope === "one";
    return this.entity.route(name, needsPojo ? arg as P : undefined, sse);
  }

  /** Body/query string según método: GET no lleva body, va como `?q=`. */
  #payload(name: string, method: string, path: string, arg: unknown, ctx: ClientCtx) {
    const params = new URLSearchParams();
    let body: unknown;
    const inc = ctx.include ?? this.entity.def.getInclude;
    if (name === "get" && inc) params.set("include", encodeQuery(inc));
    else if (name === "delete" || name === "list" || name === "get") body = undefined;
    else if (name === "query") params.set("q", encodeQuery(arg ?? {}));
    else if (method === "GET" && arg !== undefined) params.set("q", encodeQuery(arg));
    else if (method !== "GET") body = arg;
    const qs = params.toString();
    return { path: qs ? `${path}?${qs}` : path, body };
  }

  protected async execute(action: Action, arg: unknown, ctx: ClientCtx): Promise<unknown> {
    const r = this.#routeFor(action, arg);
    const { path, body } = this.#payload(action, r.method, r.path, arg, ctx);
    if (LECTURAS.has(action)) this.#ultima = { accion: action, arg, ctx };
    const res = await this.#responde(action, r.method, path, body, ctx);
    if (res.status === 404 && SINGULAR.has(action)) {
      await res.body?.cancel();
      return null;
    }
    if (res.status === 404) throw new NotFoundError(await errorMessage(res));
    const data = await res.json();
    return Array.isArray(data) ? this.entity.toPojos(data) : this.entity.toPojo(data);
  }

  /**
   * La respuesta de una peticion: por el canal en vivo si la entidad lo declara (y el canal esta abierto), por HTTP
   * si no. La VALIDACION es la misma en los dos caminos (400 → `ValidationError`, ≥400 → `HttpError`, 404 lo decide
   * la accion): quien lo usa no nota la diferencia.
 */
  async #responde(accion: Action, metodo: string, path: string, body: unknown, ctx: ClientCtx): Promise<Response> {
    const canal = this.config.canal;
    if (canal && metodo === "GET" && this.#leePorElCanal(accion)) {
      const empresa = ctx["empresa"];
      const peticion = typeof empresa === "string" ? { metodo: "GET", empresa } : { metodo: "GET" };
      const respuesta = await canal.pedir(path, peticion);
      if (respuesta) return await this.#respuestaDelCanal(respuesta, metodo, path, body);
      // el canal no esta: por HTTP (quien lo usa no nota la diferencia)
    }
    return this.request(metodo, path, body, ctx);
  }

  /** La respuesta del canal, con la misma validacion que por HTTP. */
  async #respuestaDelCanal(respuesta: RespuestaCanal, metodo: string, path: string, body: unknown): Promise<Response> {
    const res = new Response(JSON.stringify(respuesta.datos ?? null), {
      status: respuesta.estado,
      headers: { "content-type": "application/json" },
    });
    if (res.ok || res.status === 404) return res;
    const msg = await errorMessage(res);
    avisaFallo(this.config, metodo, path, body, res.status, msg, this.url(path));
    throw res.status === 400 ? new ValidationError(msg) : new HttpError(res.status, msg);
  }

  /** Si esta lectura se puede pedir por el canal (la entidad la declara en `vivo.lee`). */
  #leePorElCanal(accion: Action): boolean {
    const lee = this.entity.def.vivo?.lee;
    if (!lee || lee.length === 0) return false;
    return lee.includes(accion);
  }

  protected async executeEndpoint(name: string, ep: EndpointDef<P>, arg: unknown, ctx: ClientCtx): Promise<unknown> {
    const r = this.#routeFor(name, arg);
    const { path, body } = this.#payload(name, r.method, r.path, arg, ctx);
    const res = await this.request(r.method, path, body, ctx);
    if (res.status === 404) throw new NotFoundError(await errorMessage(res));
    if (res.status === 204) return undefined;
    const data = await res.json();
    if (ep.returns === "pojo") return data == null ? null : this.entity.toPojo(data);
    if (ep.returns === "list") return this.entity.toPojos(data);
    return data;
  }

  protected async executeDoc(ctx: ClientCtx): Promise<string> {
    const r = this.entity.route("doc");
    const res = await this.request(r.method, r.path, undefined, ctx, "text/markdown");
    if (res.status === 404) throw new NotFoundError(await errorMessage(res));
    return await res.text();
  }

  /** `plural/cfg`: 404 = el server no expone la configuración de esta entidad (no definió tabla de cfg). */
  protected async executeCfg(action: CfgAction, cambios: Record<string, unknown> | undefined, ctx: ClientCtx): Promise<unknown> {
    const r = this.entity.route(action);
    const res = await this.request(r.method, r.path, action === "putCfg" ? cambios : undefined, ctx);
    if (res.status === 404) throw new NotFoundError(await errorMessage(res));
    return await res.json();
  }

  protected async *executeStream(name: string, arg: unknown, ctx: ClientCtx): AsyncIterable<string> {
    const r = this.#routeFor(name, arg, true);
    const { path, body } = this.#payload(name, r.method, r.path, arg, ctx);
    const res = await this.request(r.method, path, body, ctx, "text/event-stream");
    if (res.status === 404) throw new NotFoundError(await errorMessage(res));
    if (!res.body) return;
    for await (const ev of parseEvents(res.body)) {
      if (ev.event === "error") throw new HttpError(500, ev.data);
      if (ev.event === "message") yield ev.data;
    }
  }
}
