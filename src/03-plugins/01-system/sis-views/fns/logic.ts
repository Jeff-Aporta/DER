/**
 * fns/logic.ts (plugin de vistas) — la LÓGICA PURA de las vistas: las plantillas (`cargarTemplate`, `renderTemplate`,
 * `escaparHtml`), las páginas remotas que el consumidor declara por URL (`cargarPagina`, `renderPagina`) y la decisión de
 * qué se sirve ante una petición (`resolverAcceso`). Sin HTML quemado y sin estado de servidor: el `server.ts` cablea,
 * aquí se decide. Es la parte que consume también el cliente (por eso `index.ts` la re-exporta).
 *
 * ```ts
 * const html = await cargarTemplate({ url: "https://cdn.jsdelivr.net/gh/org/vistas@main/views/panel.template.html", sha: "0123abc…" });
 * const pagina = renderTemplate(html, { titulo: "Panel", app_id: "7" });
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/vistas.md
 */
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { LoadPageOptions, LoadTemplateOptions, ViewDecision, PageRemote, RenderOptions, TemplateRef, ValueTemplate, VariableMissingError, VarsTemplate, ViewCtx, ViewDef, ViewsConfig } from "../schemas.ts";
import { ESCAPES, JSDELIVR_GH, VARIABLE, VIEW_ACCESS_PROTECTED, VIEW_CODE_VARIABLE_MISSING, VIEW_HTTP_END_2XX, VIEW_HTTP_NO_EXISTS, VIEW_HTTP_OK, VIEW_HTTP_WITHOUT_PERMISSION, VIEW_HTTP_WITHOUT_SESSION, VIEW_LOGIN_ENDPOINT_POR_DEFAULT, VIEW_MSG_NO_EXISTS, VIEW_MSG_WITHOUT_PERMISSION, VIEW_MSG_WITHOUT_SESSION, VIEW_TIPO_DECISION_ERROR, VIEW_TIPO_DECISION_LOGIN, VIEW_TIPO_DECISION_VIEW } from "../schemas.ts";

/** Caché en memoria de las plantillas (por URL resuelta). */
const cacheTemplates = new Map<string, string>();
/** Caché en memoria de las páginas remotas (error y login, por URL). */
const cachePages = new Map<string, PageRemote>();

/** Escapa un valor para HTML (texto y atributos entre comillas): nunca inyecta etiquetas ni cierra el atributo. */
export function escaparHtml(value: ValueTemplate): string { return String(value).replace(/[&<>"'`]/g, (c) => ESCAPES[c] ?? c); }

/**
 * La URL efectiva de una plantilla: con `sha`, la ref de jsdelivr se cambia por el SHA (o se añade si no la hay) y un
 * marcador `{sha}` se sustituye. Sin `sha`, la URL tal cual (sin fijar: sólo para desarrollo).
 */
export function resolveUrlTemplate(ref: TemplateRef): string {
  const sha = ref.sha;
  if (!sha) return ref.url;
  if (ref.url.includes("{sha}")) return ref.url.replaceAll("{sha}", sha);
  const m = JSDELIVR_GH.exec(ref.url);
  if (!m) return ref.url;
  return ref.url.replace(JSDELIVR_GH, `${m[1]}@${sha}/`);
}
/** @deprecated Renombrado a `resolveUrlTemplate` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const resolverUrlTemplate = resolveUrlTemplate;


/** Trae el HTML de una plantilla por CDN; con caché (por defecto) la segunda vez no hay red. Un status no 2xx falla. */
export async function loadTemplate(options: LoadTemplateOptions): Promise<string> {
  const url = resolveUrlTemplate(options);
  const usarCache = options.cache ?? true;
  const previa = usarCache ? cacheTemplates.get(url) : undefined;
  if (previa !== undefined) return previa;
  const traer = options.fetch ?? ((u: string): Promise<Response> => fetch(u));
  const res = await traer(url);
  if (!res.ok) throw new Error(`No se pudo cargar la plantilla ${url}: HTTP ${res.status}`);
  const html = await res.text();
  if (usarCache) cacheTemplates.set(url, html);
  return html;
}
/** @deprecated Renombrado a `loadTemplate` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const cargarTemplate = loadTemplate;


/** Vacía la caché de plantillas (toda, o la de una URL ya resuelta). */
export function cleanCacheTemplates(url?: string): void {
  if (url === undefined) {
    cacheTemplates.clear();
    return;
  }
  cacheTemplates.delete(url);
}
/** @deprecated Renombrado a `cleanCacheTemplates` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const limpiarCacheTemplates = cleanCacheTemplates;


/** Las variables que pide una plantilla (sin repetir, en orden de aparición). */
export function variablesTemplate(html: string): string[] {
  const views = new Set<string>();
  for (const m of html.matchAll(VARIABLE)) {
    const name = m[1];
    if (name) views.add(name);
  }
  return [...views];
}

/** Crea el error tipado de variable faltante. */
function variableMissing(variables: string[]): VariableMissingError {
  const primera = variables[0] ?? "";
  const error = new Error(`Falta la variable de plantilla: ${variables.join(", ")}`);
  error.name = "VariableFaltanteError";
  const code: typeof VIEW_CODE_VARIABLE_MISSING = VIEW_CODE_VARIABLE_MISSING;
  return Object.assign(error, { codigo: code, variable: primera, variables });
}

/** Guarda de tipo: ¿es el error de variable faltante de `renderTemplate`? */
export function esVariableMissing(e: unknown): e is VariableMissingError { return e instanceof Error && "codigo" in e && e.codigo === VIEW_CODE_VARIABLE_MISSING; }
/** @deprecated Renombrado a `esVariableMissing` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const esVariableFaltante = esVariableMissing;


/**
 * Sustituye `{{nombre}}` (en texto y en atributos) por su valor escapado para HTML. Todas las variables que pide la
 * plantilla son obligatorias: si falta alguna, lanza `VariableFaltanteError` (antes de producir HTML a medias).
 */
export function renderTemplate(html: string, vars: VarsTemplate): string {
  const faltan = variablesTemplate(html).filter((v) => !Object.hasOwn(vars, v));
  if (faltan.length) throw variableMissing(faltan);
  return html.replace(VARIABLE, (_m: string, name: string) => escaparHtml(vars[name] ?? ""));
}

/**
 * Sustituye en una página remota las variables que se le dan (escapadas) y deja intactas las demás: así el HTML de error
 * o de login puede llevar `{{status}}` o `{{mensaje}}` sin que falte ninguna.
 */
export function renderPage(html: string, vars: VarsTemplate): string { return html.replace(VARIABLE, (m: string, name: string) => Object.hasOwn(vars, name) ? escaparHtml(vars[name] ?? "") : m); }
/** @deprecated Renombrado a `renderPage` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const renderPagina = renderPage;


/**
 * Trae el HTML de una página remota (el HTML de error o el de login que declara el consumidor en `cfg`). Con caché
 * (por defecto) la segunda vez no hay red; un status no 2xx se devuelve tal cual (el `server.ts` decide el qué hacer).
 */
export async function loadPage(url: string, options: LoadPageOptions): Promise<PageRemote> {
  const usarCache = options.cache ?? true;
  const previa = usarCache ? cachePages.get(url) : undefined;
  if (previa !== undefined) return previa;
  const traer = options.fetch ?? ((u: string): Promise<Response> => fetch(u));
  const res = await traer(url);
  const html = await res.text();
  const page: PageRemote = { url, status: res.status, html };
  if (usarCache && res.ok) cachePages.set(url, page);
  return page;
}
/** @deprecated Renombrado a `loadPage` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const cargarPagina = loadPage;


/** Vacía la caché de páginas remotas (toda, o la de una URL). */
export function cleanCachePages(url?: string): void {
  if (url === undefined) {
    cachePages.clear();
    return;
  }
  cachePages.delete(url);
}
/** @deprecated Renombrado a `cleanCachePages` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const limpiarCachePaginas = cleanCachePages;


/** La URL a la que redirige una vista protegida sin sesión, con la página pedida en `volver`. */
function urlLogin(login: string, request: Request): string {
  const url = new URL(request.url);
  const target = new URL(login, url);
  target.searchParams.set("volver", `${url.pathname}${url.search}`);
  return target.toString();
}

/**
 * El HTML de error que trae `cfg.errorHtml` (con `{{status}}` y `{{mensaje}}`), o `null` si el consumidor no lo declara
 * (o si su URL no responde): en ese caso el servidor responde mínimo y sin HTML.
 */
export async function htmlOfError(cfg: ViewsConfig, options: LoadPageOptions, status: number, message: string): Promise<string | null> {
  if (!cfg.errorHtml) return null;
  const page = await loadPage(cfg.errorHtml, { cache: options.cache ?? cfg.cache ?? true, ...(options.fetch === undefined ? {} : { fetch: options.fetch }) });
  if (page.status < VIEW_HTTP_OK || page.status > VIEW_HTTP_END_2XX) return null;
  return renderPage(page.html, { status, mensaje: message });
}
/** @deprecated Renombrado a `htmlOfError` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const htmlDeError = htmlOfError;


/**
 * El HTML de login que trae `cfg.loginHtml` (con `{{status}}`, `{{mensaje}}` y `{{endpoint}}`), o `null` si el
 * consumidor no lo declara: en ese caso el servidor responde mínimo y sin HTML.
 */
export async function htmlOfLogin(cfg: ViewsConfig, options: LoadPageOptions): Promise<string | null> {
  if (!cfg.loginHtml) return null;
  const page = await loadPage(cfg.loginHtml, { cache: options.cache ?? cfg.cache ?? true, ...(options.fetch === undefined ? {} : { fetch: options.fetch }) });
  if (page.status < VIEW_HTTP_OK || page.status > VIEW_HTTP_END_2XX) return null;
  return renderPage(page.html, { status: VIEW_HTTP_WITHOUT_SESSION, mensaje: VIEW_MSG_WITHOUT_SESSION, endpoint: cfg.loginEndpoint ?? VIEW_LOGIN_ENDPOINT_POR_DEFAULT });
}
/** @deprecated Renombrado a `htmlOfLogin` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const htmlDeLogin = htmlOfLogin;


/**
 * Qué se sirve ante una petición a una vista: la vista, el login (con su redirección si la hay) o un error. La política
 * de la app se aplica aquí (la define la app, nunca DER); el `server.ts` sólo sirve lo que se decide.
 */
export async function resolveAccess(view: ViewDef | null, name: string, session: SessionInfo | null, app: string | null, cfg: ViewsConfig, request: Request): Promise<ViewDecision> {
  if (!view) return { tipo: VIEW_TIPO_DECISION_ERROR, status: VIEW_HTTP_NO_EXISTS, mensaje: `${VIEW_MSG_NO_EXISTS} ${name}` };
  if (view.acceso !== VIEW_ACCESS_PROTECTED) return { tipo: VIEW_TIPO_DECISION_VIEW, vista: view };
  if (!session) return { tipo: VIEW_TIPO_DECISION_LOGIN, redireccion: cfg.login ? urlLogin(cfg.login, request) : null };
  const allowed = view.politica ? await view.politica(session, app) : true;
  if (!allowed) return { tipo: VIEW_TIPO_DECISION_ERROR, status: VIEW_HTTP_WITHOUT_PERMISSION, mensaje: VIEW_MSG_WITHOUT_PERMISSION };
  return { tipo: VIEW_TIPO_DECISION_VIEW, vista: view };
}
/** @deprecated Renombrado a `resolveAccess` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const resolverAcceso = resolveAccess;


/** Renderiza una vista en proceso: plantilla por CDN + variables de la app. */
export async function renderizarView(view: ViewDef, ctx: ViewCtx, options: RenderOptions): Promise<string> {
  const template = await loadTemplate({ ...view.template, cache: options.cache ?? true, ...(options.fetch === undefined ? {} : { fetch: options.fetch }) });
  const vars = view.vars ? await view.vars(ctx) : {};
  return renderTemplate(template, vars);
}
/** @deprecated Renombrado a `renderizarView` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const renderizarVista = renderizarView;

