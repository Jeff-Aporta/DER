/**
 * Plugin de vistas (server): `GET /views/<nombre>` responde el HTML de la vista registrada por la app.
 *
 * - Pública: carga la plantilla (CDN + SHA, caché), calcula las variables (`vars(ctx)`) y responde el HTML.
 * - Protegida: sin sesión → redirige a `cfg.login` (302) o sirve el HTML de login que trae `cfg.loginHtml` (401); con
 *   sesión, la `politica(sesion, app)` de la app decide (403 si no). La sesión la extrae la puerta del registro
 *   (identidad: JWT por `Authorization: Bearer` o por la cookie de sesión), y `services.enriquecer` puede añadirle los roles.
 * - El HTML de error (404/403/500) y el de login NO están en DER: el consumidor declara sus URL en `cfg.errorHtml` y
 *   `cfg.loginHtml` y el servidor las trae (fetch, con caché) y las sirve. Sin esas URL, la respuesta es mínima y sin HTML.
 * - Una variable que falta es un fallo de la app (500 con el nombre de la variable), nunca HTML a medias.
 *
 * ```ts
 * const vistas = createServer(vistasServer, { db, cfg: { login: "/login", errorHtml: "https://cdn.miapp.com/error.html" }, services: { vistas: [{ nombre: "panel", template: { url, sha }, acceso: "protegido", vars, politica }], enriquecer: roles.conRoles } });
 * const router = createRouter(ctrls, { basePath: "/api", plugins: [auth, roles, vistas] });
 * vistas.registrar({ nombre: "doc", template: { url, sha }, acceso: "publico" });   // también en caliente
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/vistas.md
 */
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { vistasPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-vistas/index.ts";
import { ZVistaDef, ZVistasConfig, ZVistasServicios, MCP_VISTAS } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-vistas/schemas.ts";
import type { VistasConfig, VistasServicios, VistaCtx, VistaDef } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-vistas/schemas.ts";
import { esVariableFaltante, htmlDeError, htmlDeLogin, renderizarVista, resolverAcceso } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-vistas/lu.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-vistas/index.ts";

/** Clave del estado del plugin donde viven las vistas registradas. */
const VISTAS = "vistas";

/** La configuración validada del plugin. */
function configDe(p: ServerPlugin): VistasConfig {
  return ZVistasConfig.parse(p.cfg ?? {});
}

/** Los servicios validados del plugin (vistas iniciales, enriquecedor y fetch). */
function serviciosDe(p: ServerPlugin): VistasServicios {
  return ZVistasServicios.parse(p.services ?? {});
}

/** El mapa de vistas registradas (lo crea `setup`). */
function vistasDe(p: ServerPlugin): Map<string, VistaDef> {
  const actual = p.state[VISTAS];
  if (actual instanceof Map) return actual;
  const nuevo = new Map<string, VistaDef>();
  p.state[VISTAS] = nuevo;
  return nuevo;
}

/** La sesión del request (la puso la puerta del registro), enriquecida si la app lo pidió. */
async function sesionDe(p: ServerPlugin, ctx: ServerCtx): Promise<SessionInfo | null> {
  const sesion = ctx.session ?? null;
  if (!sesion) return null;
  const enriquecer = serviciosDe(p).enriquecer;
  if (!enriquecer) return sesion;
  const enriquecida = await enriquecer(sesion);
  return enriquecida;
}

/** Una respuesta HTML con su status (las protegidas no se cachean en intermediarios). */
function respuestaHtml(status: number, cuerpo: string): Response {
  return new Response(cuerpo, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

/** Una respuesta mínima SIN HTML (cuando el consumidor no declara la URL de su página de error o de login). */
function respuestaMinima(status: number, mensaje: string): Response {
  return new Response(`${status} ${mensaje}`, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
}

/** La respuesta del login: el HTML que trae `cfg.loginHtml` o, si no lo hay, una respuesta mínima sin HTML. */
async function respuestaLogin(cfg: VistasConfig, servicios: VistasServicios): Promise<Response> {
  const html = await htmlDeLogin(cfg, { cache: cfg.cache ?? true, fetch: servicios.fetch });
  if (html === null) return respuestaMinima(401, "Necesitas iniciar sesión");
  return respuestaHtml(401, html);
}

/** La respuesta del error: el HTML que trae `cfg.errorHtml` o, si no lo hay, una respuesta mínima sin HTML. */
async function respuestaError(cfg: VistasConfig, servicios: VistasServicios, status: number, mensaje: string): Promise<Response> {
  const html = await htmlDeError(cfg, { cache: cfg.cache ?? true, fetch: servicios.fetch }, status, mensaje);
  if (html === null) return respuestaMinima(status, mensaje);
  return respuestaHtml(status, html);
}

/** JSON transversal + el handler de `GET /views/{nombre}` y las operaciones en proceso (`registrar`, `vistas`, `renderizar`). */
export const vistasServer: ServerPluginDef = Obj.insert(vistasPlugin, {
  mcp: MCP_VISTAS,
  cfg: ZVistasConfig,
  rootPaths: {
    vista: {
      async handler(this: ServerPlugin, { params, query, request }: ExtraRouteInput, ctx: ServerCtx): Promise<Response> {
        const nombre = params["nombre"] ?? "";
        const cfg = configDe(this);
        const servicios = serviciosDe(this);
        const vista = vistasDe(this).get(nombre) ?? null;
        const sesion = await sesionDe(this, ctx);
        const app = vista?.app ?? query.get("app");
        const decision = await resolverAcceso(vista, nombre, sesion, app, cfg, request);
        if (decision.tipo === "login") {
          if (decision.redireccion) return new Response(null, { status: 302, headers: { location: decision.redireccion, "cache-control": "no-store" } });
          const login = await respuestaLogin(cfg, servicios);
          return login;
        }
        if (decision.tipo === "error") {
          const error = await respuestaError(cfg, servicios, decision.status, decision.mensaje);
          return error;
        }
        const vctx: VistaCtx = { sesion, app, request, query, nombre };
        try {
          const cuerpo = await renderizarVista(decision.vista, vctx, { cache: cfg.cache ?? true, fetch: servicios.fetch });
          return respuestaHtml(200, cuerpo);
        } catch (e) {
          if (esVariableFaltante(e)) {
            const error = await respuestaError(cfg, servicios, 500, `La vista ${nombre} no recibió la variable ${e.variables.join(", ")}`);
            return error;
          }
          throw e;
        }
      },
      ops: {
        /** Registra (o reemplaza) una vista; valida su forma con Zod. */
        registrar(this: ServerPlugin, vista: VistaDef): void {
          const valida = ZVistaDef.parse(vista);
          vistasDe(this).set(valida.nombre, valida);
        },
        /** Los nombres de las vistas registradas. */
        vistas(this: ServerPlugin): string[] {
          return [...vistasDe(this).keys()];
        },
        /** Renderiza una vista en proceso (sin política): plantilla por CDN + variables de la app. */
        async renderizar(this: ServerPlugin, vista: VistaDef, vctx: VistaCtx): Promise<string> {
          const cuerpo = await renderizarVista(vista, vctx, { cache: configDe(this).cache ?? true, fetch: serviciosDe(this).fetch });
          return cuerpo;
        },
      },
    },
  },
  /** Registra las vistas iniciales de `services.vistas`. */
  setup(this: ServerPlugin) {
    const mapa = vistasDe(this);
    for (const vista of serviciosDe(this).vistas ?? []) mapa.set(vista.nombre, vista);
  },
}) as ServerPluginDef;
