/**
 * Plugin de vistas: el JSON TRANSVERSAL. Sirve como HTML las vistas que REGISTRA LA APP (`GET /views/<nombre>`, en la
 * raíz del origen): cada vista es una plantilla `<vista>.template.html` de otro repo (por CDN, fijada a SHA) con sus
 * variables `{{nombre}}`. DER no trae vistas ni política: la app declara si la vista es pública o protegida y, si es
 * protegida, la función que decide quién entra.
 *
 * ```ts
 * // cliente (contra el ORIGEN): el HTML de una vista con la sesión de identidad
 * const vistas = createClient(viewsPlugin, { baseUrl: "https://api.miapp.com", headers: auth.headers });
 * const html = await vistas.vista("admin-agentes", { app: "7" });
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/vistas.md
 */
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

export * from "./schemas.ts";
export * from "./fns/logic.ts";

/** JSON transversal de vistas: la ruta de raíz `GET /views/{nombre}` (pública en el router: la política la aplica el plugin por vista). */
export const viewsPlugin: PluginDef = {
  name: "vistas",
  description: "Sirve como HTML las vistas que registra la app (`GET /views/<nombre>`), a partir de plantillas con variables `{{nombre}}`. La app decide si cada vista es pública o protegida.",
  singular: "vista",
  plural: "vistas",
  rootPaths: {
    vista: {
      method: "GET",
      path: "views/{nombre}",
      description: "Devuelve el HTML de la vista `nombre`, con sus variables resueltas (`app` opcional en la query). Responde 401, 403 o 404 según la política de la vista.",
      security: "public",
      action: {
        /** El HTML de una vista (con `app` opcional en la query). Un 401/403/404 se lanza como `HttpError`. */
        fn: async function vista(this: ClientPlugin, nombre: string, query: Record<string, string> = {}): Promise<string> {
          const qs = new URLSearchParams(query).toString();
          const res = await this.request("GET", `views/${encodeURIComponent(nombre)}${qs ? `?${qs}` : ""}`);
          const html = await res.text();
          if (!res.ok) throw new HttpError(res.status, `Vista ${nombre}: HTTP ${res.status}`);
          return html;
        },
      },
    },
  },
};

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `viewsPlugin` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const vistasPlugin = viewsPlugin;
