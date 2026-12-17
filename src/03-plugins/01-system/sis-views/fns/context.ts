/**
 * fns/context.ts (plugin de vistas) — el PUENTE con el server: la configuración y los servicios validados del plugin, el
 * mapa de vistas registradas (`plugin.state`), la sesión del request y las respuestas (HTML del login, HTML del error o
 * respuesta mínima). Aquí vive la lógica del handler de `GET /views/<nombre>`; el `server.ts` sólo cablea.
 *
 * NUNCA se re-exporta desde `index.ts`: el guardián de arquitectura (`tests/arch/arch.test.ts`) prohíbe que la entrada de
 * cliente alcance `02-controllers/server/`.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/vistas.md
 */
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { VistasConfig, VistasServicios, VistaCtx, VistaDef } from "../schemas.ts";
import { CLAVE_VISTAS, VISTA_CACHE_NO_STORE, VISTA_CABECERA_LOCATION, VISTA_HTTP_FALLO, VISTA_HTTP_OK, VISTA_HTTP_REDIRECCION, VISTA_HTTP_SIN_SESION, VISTA_MSG_SIN_SESION, VISTA_MSG_VARIABLE_FALTA, VISTA_TIPO_DECISION_ERROR, VISTA_TIPO_DECISION_LOGIN, VISTA_TIPO_HTML, VISTA_TIPO_TEXTO, ZVistaDef, ZVistasConfig, ZVistasServicios } from "../schemas.ts";
import { validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { esVariableFaltante, htmlDeError, htmlDeLogin, renderizarVista, resolverAcceso } from "./logic.ts";

/** La configuración validada del plugin. */
export function configDe(p: ServerPlugin): VistasConfig { return validado<VistasConfig>(ZVistasConfig, p.cfg ?? {}); }

/** Los servicios validados del plugin (vistas iniciales, enriquecedor y fetch). */
function serviciosDe(p: ServerPlugin): VistasServicios { return validado<VistasServicios>(ZVistasServicios, p.services ?? {}); }

/** El mapa de vistas registradas (lo crea `setup`). */
function vistasDe(p: ServerPlugin): Map<string, VistaDef> {
  const actual = p.state[CLAVE_VISTAS];
  if (actual instanceof Map) return actual;
  const nuevo = new Map<string, VistaDef>();
  p.state[CLAVE_VISTAS] = nuevo;
  return nuevo;
}

/** La sesión del request (la puso la puerta del registro), enriquecida si la app lo pidió. */
export async function sessionOf(p: ServerPlugin, ctx: ServerCtx): Promise<SessionInfo | null> {
  const sesion = ctx.session ?? null;
  if (!sesion) return null;
  const enriquecer = serviciosDe(p).enriquecer;
  if (!enriquecer) return sesion;
  const enriquecida = await enriquecer(sesion);
  return enriquecida;
}

/** Una respuesta HTML con su status (las protegidas no se cachean en intermediarios). */
function respuestaHtml(status: number, cuerpo: string): Response { return new Response(cuerpo, { status, headers: { "content-type": VISTA_TIPO_HTML, "cache-control": VISTA_CACHE_NO_STORE } }); }

/** Una respuesta mínima SIN HTML (cuando el consumidor no declara la URL de su página de error o de login). */
function respuestaMinima(status: number, mensaje: string): Response { return new Response(`${status} ${mensaje}`, { status, headers: { "content-type": VISTA_TIPO_TEXTO, "cache-control": VISTA_CACHE_NO_STORE } }); }

/** La respuesta del login: el HTML que trae `cfg.loginHtml` o, si no lo hay, una respuesta mínima sin HTML. */
async function respuestaLogin(cfg: VistasConfig, servicios: VistasServicios): Promise<Response> {
  const html = await htmlDeLogin(cfg, { cache: cfg.cache ?? true, ...(servicios.fetch === undefined ? {} : { fetch: servicios.fetch }) });
  if (html === null) return respuestaMinima(VISTA_HTTP_SIN_SESION, VISTA_MSG_SIN_SESION);
  return respuestaHtml(VISTA_HTTP_SIN_SESION, html);
}

/** La respuesta del error: el HTML que trae `cfg.errorHtml` o, si no lo hay, una respuesta mínima sin HTML. */
export async function errorResponse(cfg: VistasConfig, servicios: VistasServicios, status: number, mensaje: string): Promise<Response> {
  const html = await htmlDeError(cfg, { cache: cfg.cache ?? true, ...(servicios.fetch === undefined ? {} : { fetch: servicios.fetch }) }, status, mensaje);
  if (html === null) return respuestaMinima(status, mensaje);
  return respuestaHtml(status, html);
}

/**
 * Lo que se sirve ante una petición a una vista: la redirección al login, el HTML de login, el HTML de error o el HTML de
 * la vista (con sus variables). Una variable que falta es un 500 con el nombre de la variable (un fallo de la app).
 */
export async function servirVista(p: ServerPlugin, entrada: ExtraRouteInput, ctx: ServerCtx): Promise<Response> {
  const nombre = entrada.params["nombre"] ?? "";
  const cfg = configDe(p);
  const servicios = serviciosDe(p);
  const vista = vistasDe(p).get(nombre) ?? null;
  const sesion = await sessionOf(p, ctx);
  const app = vista?.app ?? entrada.query.get("app");
  const decision = await resolverAcceso(vista, nombre, sesion, app, cfg, entrada.request);
  if (decision.tipo === VISTA_TIPO_DECISION_LOGIN) {
    if (decision.redireccion) return new Response(null, { status: VISTA_HTTP_REDIRECCION, headers: { [VISTA_CABECERA_LOCATION]: decision.redireccion, "cache-control": VISTA_CACHE_NO_STORE } });
    return respuestaLogin(cfg, servicios);
  }
  if (decision.tipo === VISTA_TIPO_DECISION_ERROR) {
    return errorResponse(cfg, servicios, decision.status, decision.mensaje);
  }
  const vctx: VistaCtx = { sesion, app, request: entrada.request, query: entrada.query, nombre };
  try {
    const cuerpo = await renderizarVista(decision.vista, vctx, { cache: cfg.cache ?? true, ...(servicios.fetch === undefined ? {} : { fetch: servicios.fetch }) });
    return respuestaHtml(VISTA_HTTP_OK, cuerpo);
  } catch (e) {
    if (esVariableFaltante(e)) {
      return errorResponse(cfg, servicios, VISTA_HTTP_FALLO, `La vista ${nombre} ${VISTA_MSG_VARIABLE_FALTA} ${e.variables.join(", ")}`);
    }
    throw e;
  }
}

/** Registra (o reemplaza) una vista; valida su forma con Zod. */
export function registrarVista(p: ServerPlugin, vista: VistaDef): void {
  const valida = ZVistaDef.parse(vista);
  vistasDe(p).set(valida.nombre, valida);
}

/** Los nombres de las vistas registradas. */
export function nombresDeVistas(p: ServerPlugin): string[] { return [...vistasDe(p).keys()]; }

/** Registra las vistas iniciales que declara la app en `services.vistas`. */
export function registrarVistasIniciales(p: ServerPlugin): void {
  const mapa = vistasDe(p);
  for (const vista of serviciosDe(p).vistas ?? []) mapa.set(vista.nombre, vista);
}

/** Renderiza una vista en proceso (sin política): plantilla por CDN + variables de la app. */
export async function renderizarEnProceso(p: ServerPlugin, vista: VistaDef, vctx: VistaCtx): Promise<string> {
  const servicios = serviciosDe(p);
  const cuerpo = await renderizarVista(vista, vctx, { cache: configDe(p).cache ?? true, ...(servicios.fetch === undefined ? {} : { fetch: servicios.fetch }) });
  return cuerpo;
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `sessionOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const sesionDe = sessionOf;
/** @deprecated Renombrado a `errorResponse` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const respuestaError = errorResponse;
