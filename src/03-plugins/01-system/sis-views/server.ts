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
 * Este fichero es CABLEADO: las rutas, las operaciones y el MCP. La lógica vive en `fns/`.
 *
 * ```ts
 * const vistas = createServer(viewsServer, { db, cfg: { login: "/login", errorHtml: "https://cdn.miapp.com/error.html" }, services: { vistas: [{ nombre: "panel", template: { url, sha }, acceso: "protegido", vars, politica }], enriquecer: roles.conRoles } });
 * const router = createRouter(ctrls, { basePath: "/api", plugins: [auth, roles, vistas] });
 * vistas.registrar({ nombre: "doc", template: { url, sha }, acceso: "publico" });   // también en caliente
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/vistas.md
 */
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { viewsPlugin } from "./client.ts";
import { nombresDeVistas, registrarVista, registrarVistasIniciales, renderizarEnProceso, servirVista } from "./fns/context.ts";
import type { VistaCtx, VistaDef } from "./schemas.ts";
import { MCP_VISTAS, ZVistasConfig } from "./schemas.ts";

export * from "./client.ts";

/** JSON transversal + el handler de `GET /views/{nombre}` y las operaciones en proceso (`registrar`, `vistas`, `renderizar`). */
export const viewsServer: ServerPluginDef = Obj.insert(viewsPlugin, {
  mcp: MCP_VISTAS,
  cfg: ZVistasConfig,
  rootPaths: {
    vista: {
      handler(this: ServerPlugin, entrada: ExtraRouteInput, ctx: ServerCtx): Promise<Response> {
        return servirVista(this, entrada, ctx);
      },
    },
  },
  /** Las operaciones EN PROCESO del plugin (las que NO cuelgan de una url): quedan como métodos del plugin. */
  enProceso: {
    /** Registra (o reemplaza) una vista; valida su forma con Zod. */
    registrar(this: ServerPlugin, vista: VistaDef): void { registrarVista(this, vista); },
    /** Los nombres de las vistas registradas. */
    vistas(this: ServerPlugin): string[] { return nombresDeVistas(this); },
    /** Renderiza una vista en proceso (sin política): plantilla por CDN + variables de la app. */
    renderizar(this: ServerPlugin, vista: VistaDef, vctx: VistaCtx): Promise<string> { return renderizarEnProceso(this, vista, vctx); },
  },
  /** Registra las vistas iniciales de `services.vistas`. */
  setup(this: ServerPlugin) { registrarVistasIniciales(this); },
}) as ServerPluginDef;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `viewsServer` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const vistasServer = viewsServer;
