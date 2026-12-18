/**
 * fns/context.ts (plugin de vistas) — el PUENTE con el server: la configuración y los servicios validados del plugin, el
 * mapa de vistas registradas (`plugin.state`), la sesión del request y las respuestas (HTML del login, HTML del error o
 * respuesta mínima). Aquí vive la lógica del handler de `GET /views/<nombre>`; el `server.ts` sólo cablea.
 *
 * NUNCA se re-exporta desde `index.ts`: el guardián de arquitectura (`tests/arch/structure/arch.test.ts`) prohíbe que la entrada de
 * cliente alcance `02-controllers/server/`.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/vistas.md
 */
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { ViewsConfig, ViewsServices, ViewCtx, ViewDef } from "../schemas.ts";
import { KEY_VIEWS, VIEW_CACHE_NO_STORE, VIEW_HEADER_LOCATION, VIEW_HTTP_FAILURE, VIEW_HTTP_OK, VIEW_HTTP_REDIRECT, VIEW_HTTP_WITHOUT_SESSION, VIEW_MSG_WITHOUT_SESSION, VIEW_MSG_VARIABLE_MISSING, VIEW_TIPO_DECISION_ERROR, VIEW_TIPO_DECISION_LOGIN, VIEW_TIPO_HTML, VIEW_TIPO_TEXT, ZViewDef, ZViewsConfig, ZViewsServices } from "../schemas.ts";
import { validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { esVariableMissing, htmlOfError, htmlOfLogin, renderizarView, resolveAccess } from "./logic.ts";

/** La configuración validada del plugin. */
export function configDe(p: ServerPlugin): ViewsConfig { return validado<ViewsConfig>(ZViewsConfig, p.cfg ?? {}); }

/** Los servicios validados del plugin (vistas iniciales, enriquecedor y fetch). */
function servicesOf(p: ServerPlugin): ViewsServices { return validado<ViewsServices>(ZViewsServices, p.services ?? {}); }

/** El mapa de vistas registradas (lo crea `setup`). */
function viewsOf(p: ServerPlugin): Map<string, ViewDef> {
  const actual = p.state[KEY_VIEWS];
  if (actual instanceof Map) return actual;
  const nuevo = new Map<string, ViewDef>();
  p.state[KEY_VIEWS] = nuevo;
  return nuevo;
}

/** La sesión del request (la puso la puerta del registro), enriquecida si la app lo pidió. */
export async function sessionOf(p: ServerPlugin, ctx: ServerCtx): Promise<SessionInfo | null> {
  const session = ctx.session ?? null;
  if (!session) return null;
  const enriquecer = servicesOf(p).enriquecer;
  if (!enriquecer) return session;
  const enriquecida = await enriquecer(session);
  return enriquecida;
}

/** Una respuesta HTML con su status (las protegidas no se cachean en intermediarios). */
function respuestaHtml(status: number, body: string): Response { return new Response(body, { status, headers: { "content-type": VIEW_TIPO_HTML, "cache-control": VIEW_CACHE_NO_STORE } }); }

/** Una respuesta mínima SIN HTML (cuando el consumidor no declara la URL de su página de error o de login). */
function respuestaMinima(status: number, message: string): Response { return new Response(`${status} ${message}`, { status, headers: { "content-type": VIEW_TIPO_TEXT, "cache-control": VIEW_CACHE_NO_STORE } }); }

/** La respuesta del login: el HTML que trae `cfg.loginHtml` o, si no lo hay, una respuesta mínima sin HTML. */
async function respuestaLogin(cfg: ViewsConfig, services: ViewsServices): Promise<Response> {
  const html = await htmlOfLogin(cfg, { cache: cfg.cache ?? true, ...(services.fetch === undefined ? {} : { fetch: services.fetch }) });
  if (html === null) return respuestaMinima(VIEW_HTTP_WITHOUT_SESSION, VIEW_MSG_WITHOUT_SESSION);
  return respuestaHtml(VIEW_HTTP_WITHOUT_SESSION, html);
}

/** La respuesta del error: el HTML que trae `cfg.errorHtml` o, si no lo hay, una respuesta mínima sin HTML. */
export async function errorResponse(cfg: ViewsConfig, services: ViewsServices, status: number, message: string): Promise<Response> {
  const html = await htmlOfError(cfg, { cache: cfg.cache ?? true, ...(services.fetch === undefined ? {} : { fetch: services.fetch }) }, status, message);
  if (html === null) return respuestaMinima(status, message);
  return respuestaHtml(status, html);
}

/**
 * Lo que se sirve ante una petición a una vista: la redirección al login, el HTML de login, el HTML de error o el HTML de
 * la vista (con sus variables). Una variable que falta es un 500 con el nombre de la variable (un fallo de la app).
 */
export async function serveView(p: ServerPlugin, input: ExtraRouteInput, ctx: ServerCtx): Promise<Response> {
  const name = input.params["nombre"] ?? "";
  const cfg = configDe(p);
  const services = servicesOf(p);
  const view = viewsOf(p).get(name) ?? null;
  const session = await sessionOf(p, ctx);
  const app = view?.app ?? input.query.get("app");
  const decision = await resolveAccess(view, name, session, app, cfg, input.request);
  if (decision.tipo === VIEW_TIPO_DECISION_LOGIN) {
    if (decision.redireccion) return new Response(null, { status: VIEW_HTTP_REDIRECT, headers: { [VIEW_HEADER_LOCATION]: decision.redireccion, "cache-control": VIEW_CACHE_NO_STORE } });
    return respuestaLogin(cfg, services);
  }
  if (decision.tipo === VIEW_TIPO_DECISION_ERROR) {
    return errorResponse(cfg, services, decision.status, decision.mensaje);
  }
  const vctx: ViewCtx = { sesion: session, app, request: input.request, query: input.query, nombre: name };
  try {
    const body = await renderizarView(decision.vista, vctx, { cache: cfg.cache ?? true, ...(services.fetch === undefined ? {} : { fetch: services.fetch }) });
    return respuestaHtml(VIEW_HTTP_OK, body);
  } catch (e) {
    if (esVariableMissing(e)) {
      return errorResponse(cfg, services, VIEW_HTTP_FAILURE, `La vista ${name} ${VIEW_MSG_VARIABLE_MISSING} ${e.variables.join(", ")}`);
    }
    throw e;
  }
}
/** @deprecated Renombrado a `serveView` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const servirVista = serveView;


/** Registra (o reemplaza) una vista; valida su forma con Zod. */
export function registerView(p: ServerPlugin, view: ViewDef): void {
  const valida = ZViewDef.parse(view);
  viewsOf(p).set(valida.nombre, valida);
}
/** @deprecated Renombrado a `registerView` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const registrarVista = registerView;


/** Los nombres de las vistas registradas. */
export function namesOfViews(p: ServerPlugin): string[] { return [...viewsOf(p).keys()]; }
/** @deprecated Renombrado a `namesOfViews` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const nombresDeVistas = namesOfViews;


/** Registra las vistas iniciales que declara la app en `services.vistas`. */
export function registerViewsInitial(p: ServerPlugin): void {
  const map = viewsOf(p);
  for (const view of servicesOf(p).vistas ?? []) map.set(view.nombre, view);
}
/** @deprecated Renombrado a `registerViewsInitial` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const registrarVistasIniciales = registerViewsInitial;


/** Renderiza una vista en proceso (sin política): plantilla por CDN + variables de la app. */
export async function renderizarEnProcess(p: ServerPlugin, view: ViewDef, vctx: ViewCtx): Promise<string> {
  const services = servicesOf(p);
  const body = await renderizarView(view, vctx, { cache: configDe(p).cache ?? true, ...(services.fetch === undefined ? {} : { fetch: services.fetch }) });
  return body;
}
/** @deprecated Renombrado a `renderizarEnProcess` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const renderizarEnProceso = renderizarEnProcess;


/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `sessionOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const sesionDe = sessionOf;
/** @deprecated Renombrado a `errorResponse` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const respuestaError = errorResponse;
