/**
 * Plugin de vistas (server): `GET /views/<nombre>` responde el HTML de la vista registrada por la app.
 *
 * - Pública: carga la plantilla (CDN + SHA, caché), calcula las variables (`vars(ctx)`) y responde el HTML.
 * - Protegida: sin sesión → redirige a `cfg.login` (302) o devuelve la página de login genérica (401); con sesión, la
 *   `politica(sesion, app)` de la app decide (403 si no). La sesión la extrae la puerta del registro (identidad: JWT
 *   por `Authorization: Bearer` o por la cookie de sesión), y `services.enriquecer` puede añadirle los roles.
 * - Una variable que falta es un fallo de la app (500 con el nombre de la variable), nunca HTML a medias.
 *
 * ```ts
 * const vistas = createServer(vistasServer, { db, cfg: { login: "/login" }, services: { vistas: [{ nombre: "panel", template: { url, sha }, acceso: "protegido", vars, politica }], enriquecer: roles.conRoles } });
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
import { ZVistaDef, ZVistasConfig, ZVistasServicios } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-vistas/schemas.ts";
import type { VistaCtx, VistaDef, VistasConfig, VistasServicios } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-vistas/schemas.ts";
import { cargarTemplate, escaparHtml, esVariableFaltante, renderTemplate } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-vistas/templates.ts";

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

/** Respuesta HTML con su status (las protegidas no se cachean en intermediarios). */
function html(status: number, cuerpo: string, extra: Record<string, string> = {}): Response {
  return new Response(cuerpo, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...extra } });
}

/** Página mínima de error (sin datos del usuario sin escapar). */
function paginaError(status: number, mensaje: string): Response {
  return html(status, `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>${status}</title></head><body><h1>${status}</h1><p>${escaparHtml(mensaje)}</p></body></html>`);
}

/** Página de login genérica: hace POST JSON a `loginEndpoint`; el servidor deja la cookie de sesión y se recarga la vista. */
function paginaLogin(endpoint: string): Response {
  const ep = escaparHtml(endpoint);
  const script = `document.querySelector("form").addEventListener("submit",async(e)=>{e.preventDefault();const f=new FormData(e.target);const r=await fetch(e.target.dataset.endpoint,{method:"POST",credentials:"include",headers:{"content-type":"application/json"},body:JSON.stringify({usuario:f.get("usuario"),password:f.get("password")})});if(r.ok){location.reload();}else{document.querySelector("output").textContent="Usuario o contraseña inválidos";}});`;
  return html(401, `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Iniciar sesión</title></head><body><form data-endpoint="${ep}"><h1>Iniciar sesión</h1><label>Usuario <input name="usuario" autocomplete="username" required></label><label>Contraseña <input name="password" type="password" autocomplete="current-password" required></label><button type="submit">Entrar</button><output></output></form><script>${script}</script></body></html>`);
}

/** Sin sesión en una vista protegida: redirección a `cfg.login` (con `volver`) o la página de login genérica. */
function sinSesion(cfg: VistasConfig, request: Request): Response {
  if (!cfg.login) return paginaLogin(cfg.loginEndpoint ?? "/api/usuarios/login");
  const url = new URL(request.url);
  const destino = new URL(cfg.login, url);
  destino.searchParams.set("volver", `${url.pathname}${url.search}`);
  return new Response(null, { status: 302, headers: { location: destino.toString(), "cache-control": "no-store" } });
}

/** La sesión del request (la puso la puerta del registro), enriquecida si la app lo pidió. */
function sesionDe(p: ServerPlugin, ctx: ServerCtx): Promise<SessionInfo | null> {
  const sesion = ctx.session ?? null;
  if (!sesion) return Promise.resolve(null);
  const enriquecer = serviciosDe(p).enriquecer;
  if (!enriquecer) return Promise.resolve(sesion);
  return Promise.resolve(enriquecer(sesion));
}

/** Renderiza una vista en proceso (sin política): plantilla por CDN + variables de la app. Es la op `renderizar`. */
async function renderizar(this: ServerPlugin, vista: VistaDef, vctx: VistaCtx): Promise<string> {
  const cfg = configDe(this);
  const fetchTemplate = serviciosDe(this).fetch;
  const plantilla = await cargarTemplate({ ...vista.template, cache: cfg.cache ?? true, fetch: fetchTemplate });
  const vars = vista.vars ? await vista.vars(vctx) : {};
  return renderTemplate(plantilla, vars);
}

/** JSON transversal + el handler de `GET /views/{nombre}` y las operaciones en proceso (`registrar`, `vistas`, `renderizar`). */
export const vistasServer: ServerPluginDef = Obj.insert(vistasPlugin, {
  cfg: ZVistasConfig,
  rootPaths: {
    vista: {
      async handler(this: ServerPlugin, { params, query, request }: ExtraRouteInput, ctx: ServerCtx): Promise<Response> {
        const nombre = params["nombre"] ?? "";
        const vista = vistasDe(this).get(nombre);
        if (!vista) return paginaError(404, `No existe la vista ${nombre}`);
        const sesion = await sesionDe(this, ctx);
        const app = vista.app ?? query.get("app");
        if (vista.acceso === "protegido") {
          if (!sesion) return sinSesion(configDe(this), request);
          const permitido = vista.politica ? await vista.politica(sesion, app) : true;
          if (!permitido) return paginaError(403, "No tienes permiso para ver esta vista");
        }
        const vctx: VistaCtx = { sesion, app, request, query, nombre };
        try {
          const cuerpo = await renderizar.call(this, vista, vctx);
          return html(200, cuerpo);
        } catch (e) {
          if (esVariableFaltante(e)) return paginaError(500, `La vista ${nombre} no recibió la variable ${e.variables.join(", ")}`);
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
        renderizar,
      },
    },
  },
  /** Registra las vistas iniciales de `services.vistas`. */
  setup(this: ServerPlugin) {
    const mapa = vistasDe(this);
    for (const vista of serviciosDe(this).vistas ?? []) mapa.set(vista.nombre, vista);
  },
}) as ServerPluginDef;
