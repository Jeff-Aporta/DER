/**
 * fns/logica.ts (plugin de vistas) — la LÓGICA PURA de las vistas: las plantillas (`cargarTemplate`, `renderTemplate`,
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
import type { CargarPaginaOpciones, CargarTemplateOpciones, DecisionVista, PaginaRemota, RenderOpciones, TemplateRef, ValorTemplate, VariableFaltanteError, VarsTemplate, VistaCtx, VistaDef, VistasConfig } from "../schemas.ts";
import { ESCAPES, JSDELIVR_GH, VARIABLE, VISTA_ACCESO_PROTEGIDO, VISTA_CODIGO_VARIABLE_FALTA, VISTA_HTTP_FIN_2XX, VISTA_HTTP_NO_EXISTE, VISTA_HTTP_OK, VISTA_HTTP_SIN_PERMISO, VISTA_HTTP_SIN_SESION, VISTA_LOGIN_ENDPOINT_POR_DEFECTO, VISTA_MSG_NO_EXISTE, VISTA_MSG_SIN_PERMISO, VISTA_MSG_SIN_SESION, VISTA_TIPO_DECISION_ERROR, VISTA_TIPO_DECISION_LOGIN, VISTA_TIPO_DECISION_VISTA } from "../schemas.ts";

/** Caché en memoria de las plantillas (por URL resuelta). */
const cachePlantillas = new Map<string, string>();
/** Caché en memoria de las páginas remotas (error y login, por URL). */
const cachePaginas = new Map<string, PaginaRemota>();

/** Escapa un valor para HTML (texto y atributos entre comillas): nunca inyecta etiquetas ni cierra el atributo. */
export function escaparHtml(valor: ValorTemplate): string { return String(valor).replace(/[&<>"'`]/g, (c) => ESCAPES[c] ?? c); }

/**
 * La URL efectiva de una plantilla: con `sha`, la ref de jsdelivr se cambia por el SHA (o se añade si no la hay) y un
 * marcador `{sha}` se sustituye. Sin `sha`, la URL tal cual (sin fijar: sólo para desarrollo).
 */
export function resolverUrlTemplate(ref: TemplateRef): string {
  const sha = ref.sha;
  if (!sha) return ref.url;
  if (ref.url.includes("{sha}")) return ref.url.replaceAll("{sha}", sha);
  const m = JSDELIVR_GH.exec(ref.url);
  if (!m) return ref.url;
  return ref.url.replace(JSDELIVR_GH, `${m[1]}@${sha}/`);
}

/** Trae el HTML de una plantilla por CDN; con caché (por defecto) la segunda vez no hay red. Un status no 2xx falla. */
export async function cargarTemplate(opciones: CargarTemplateOpciones): Promise<string> {
  const url = resolverUrlTemplate(opciones);
  const usarCache = opciones.cache ?? true;
  const previa = usarCache ? cachePlantillas.get(url) : undefined;
  if (previa !== undefined) return previa;
  const traer = opciones.fetch ?? ((u: string): Promise<Response> => fetch(u));
  const res = await traer(url);
  if (!res.ok) throw new Error(`No se pudo cargar la plantilla ${url}: HTTP ${res.status}`);
  const html = await res.text();
  if (usarCache) cachePlantillas.set(url, html);
  return html;
}

/** Vacía la caché de plantillas (toda, o la de una URL ya resuelta). */
export function limpiarCacheTemplates(url?: string): void {
  if (url === undefined) {
    cachePlantillas.clear();
    return;
  }
  cachePlantillas.delete(url);
}

/** Las variables que pide una plantilla (sin repetir, en orden de aparición). */
export function variablesTemplate(html: string): string[] {
  const vistas = new Set<string>();
  for (const m of html.matchAll(VARIABLE)) {
    const nombre = m[1];
    if (nombre) vistas.add(nombre);
  }
  return [...vistas];
}

/** Crea el error tipado de variable faltante. */
function variableFaltante(variables: string[]): VariableFaltanteError {
  const primera = variables[0] ?? "";
  const error = new Error(`Falta la variable de plantilla: ${variables.join(", ")}`);
  error.name = "VariableFaltanteError";
  const codigo: typeof VISTA_CODIGO_VARIABLE_FALTA = VISTA_CODIGO_VARIABLE_FALTA;
  return Object.assign(error, { codigo, variable: primera, variables });
}

/** Guarda de tipo: ¿es el error de variable faltante de `renderTemplate`? */
export function esVariableFaltante(e: unknown): e is VariableFaltanteError { return e instanceof Error && "codigo" in e && e.codigo === VISTA_CODIGO_VARIABLE_FALTA; }

/**
 * Sustituye `{{nombre}}` (en texto y en atributos) por su valor escapado para HTML. Todas las variables que pide la
 * plantilla son obligatorias: si falta alguna, lanza `VariableFaltanteError` (antes de producir HTML a medias).
 */
export function renderTemplate(html: string, vars: VarsTemplate): string {
  const faltan = variablesTemplate(html).filter((v) => !Object.hasOwn(vars, v));
  if (faltan.length) throw variableFaltante(faltan);
  return html.replace(VARIABLE, (_m: string, nombre: string) => escaparHtml(vars[nombre] ?? ""));
}

/**
 * Sustituye en una página remota las variables que se le dan (escapadas) y deja intactas las demás: así el HTML de error
 * o de login puede llevar `{{status}}` o `{{mensaje}}` sin que falte ninguna.
 */
export function renderPagina(html: string, vars: VarsTemplate): string { return html.replace(VARIABLE, (m: string, nombre: string) => Object.hasOwn(vars, nombre) ? escaparHtml(vars[nombre] ?? "") : m); }

/**
 * Trae el HTML de una página remota (el HTML de error o el de login que declara el consumidor en `cfg`). Con caché
 * (por defecto) la segunda vez no hay red; un status no 2xx se devuelve tal cual (el `server.ts` decide el qué hacer).
 */
export async function cargarPagina(url: string, opciones: CargarPaginaOpciones): Promise<PaginaRemota> {
  const usarCache = opciones.cache ?? true;
  const previa = usarCache ? cachePaginas.get(url) : undefined;
  if (previa !== undefined) return previa;
  const traer = opciones.fetch ?? ((u: string): Promise<Response> => fetch(u));
  const res = await traer(url);
  const html = await res.text();
  const pagina: PaginaRemota = { url, status: res.status, html };
  if (usarCache && res.ok) cachePaginas.set(url, pagina);
  return pagina;
}

/** Vacía la caché de páginas remotas (toda, o la de una URL). */
export function limpiarCachePaginas(url?: string): void {
  if (url === undefined) {
    cachePaginas.clear();
    return;
  }
  cachePaginas.delete(url);
}

/** La URL a la que redirige una vista protegida sin sesión, con la página pedida en `volver`. */
function urlLogin(login: string, request: Request): string {
  const url = new URL(request.url);
  const destino = new URL(login, url);
  destino.searchParams.set("volver", `${url.pathname}${url.search}`);
  return destino.toString();
}

/**
 * El HTML de error que trae `cfg.errorHtml` (con `{{status}}` y `{{mensaje}}`), o `null` si el consumidor no lo declara
 * (o si su URL no responde): en ese caso el servidor responde mínimo y sin HTML.
 */
export async function htmlDeError(cfg: VistasConfig, opciones: CargarPaginaOpciones, status: number, mensaje: string): Promise<string | null> {
  if (!cfg.errorHtml) return null;
  const pagina = await cargarPagina(cfg.errorHtml, { cache: opciones.cache ?? cfg.cache ?? true, ...(opciones.fetch === undefined ? {} : { fetch: opciones.fetch }) });
  if (pagina.status < VISTA_HTTP_OK || pagina.status > VISTA_HTTP_FIN_2XX) return null;
  return renderPagina(pagina.html, { status, mensaje });
}

/**
 * El HTML de login que trae `cfg.loginHtml` (con `{{status}}`, `{{mensaje}}` y `{{endpoint}}`), o `null` si el
 * consumidor no lo declara: en ese caso el servidor responde mínimo y sin HTML.
 */
export async function htmlDeLogin(cfg: VistasConfig, opciones: CargarPaginaOpciones): Promise<string | null> {
  if (!cfg.loginHtml) return null;
  const pagina = await cargarPagina(cfg.loginHtml, { cache: opciones.cache ?? cfg.cache ?? true, ...(opciones.fetch === undefined ? {} : { fetch: opciones.fetch }) });
  if (pagina.status < VISTA_HTTP_OK || pagina.status > VISTA_HTTP_FIN_2XX) return null;
  return renderPagina(pagina.html, { status: VISTA_HTTP_SIN_SESION, mensaje: VISTA_MSG_SIN_SESION, endpoint: cfg.loginEndpoint ?? VISTA_LOGIN_ENDPOINT_POR_DEFECTO });
}

/**
 * Qué se sirve ante una petición a una vista: la vista, el login (con su redirección si la hay) o un error. La política
 * de la app se aplica aquí (la define la app, nunca DER); el `server.ts` sólo sirve lo que se decide.
 */
export async function resolverAcceso(vista: VistaDef | null, nombre: string, sesion: SessionInfo | null, app: string | null, cfg: VistasConfig, request: Request): Promise<DecisionVista> {
  if (!vista) return { tipo: VISTA_TIPO_DECISION_ERROR, status: VISTA_HTTP_NO_EXISTE, mensaje: `${VISTA_MSG_NO_EXISTE} ${nombre}` };
  if (vista.acceso !== VISTA_ACCESO_PROTEGIDO) return { tipo: VISTA_TIPO_DECISION_VISTA, vista };
  if (!sesion) return { tipo: VISTA_TIPO_DECISION_LOGIN, redireccion: cfg.login ? urlLogin(cfg.login, request) : null };
  const permitido = vista.politica ? await vista.politica(sesion, app) : true;
  if (!permitido) return { tipo: VISTA_TIPO_DECISION_ERROR, status: VISTA_HTTP_SIN_PERMISO, mensaje: VISTA_MSG_SIN_PERMISO };
  return { tipo: VISTA_TIPO_DECISION_VISTA, vista };
}

/** Renderiza una vista en proceso: plantilla por CDN + variables de la app. */
export async function renderizarVista(vista: VistaDef, ctx: VistaCtx, opciones: RenderOpciones): Promise<string> {
  const plantilla = await cargarTemplate({ ...vista.template, cache: opciones.cache ?? true, ...(opciones.fetch === undefined ? {} : { fetch: opciones.fetch }) });
  const vars = vista.vars ? await vista.vars(ctx) : {};
  return renderTemplate(plantilla, vars);
}
