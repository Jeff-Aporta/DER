/**
 * Plugin de roles: el JSON TRANSVERSAL. Dos sistemas separados:
 *
 *   id_roles_globales (iusuario, rol, fhcre)          ← roles del usuario en todo el sistema (p. ej. `root`)
 *   id_roles_app      (iusuario, iapp, rol, fhcre)    ← roles del usuario EN una app (p. ej. `admn_main` en la 7)
 *
 * Los nombres de los roles los define cada app (catálogo opcional en `cfg`); DER sólo da el modelo, la carga en la
 * sesión (`conRoles`) y los helpers `tieneRolGlobal` / `tieneRolEnApp`. Es hermético: no depende de identidad ni
 * de permisos (RBAC por empresa), que siguen funcionando igual.
 *
 * ```ts
 * const roles = createClient(rolesPlugin, { baseUrl: "/api", headers: auth.headers });
 * const mios = await roles.misRoles();                       // { globales: ["root"], apps: { "7": ["admn_main"] } },
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/roles.md
 */
import { list, pk, security } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ZRolesUsuario } from "./schemas.ts";
import type { RolesUsuario } from "./schemas.ts";

export * from "./schemas.ts";
export * from "./fns/index.ts";

/** JSON transversal de roles: las dos tablas (sin CRUD publicado) y `GET roles/s/mios`. */
export const rolesPlugin: PluginDef = {
  name: "roles",
  description: "Los roles de cada usuario en dos niveles: los globales de todo el sistema (por ejemplo `root`) y los que tiene dentro de una app concreta (por ejemplo administrador de la app 7).",
  singular: "roles",
  plural: "roles/s",
  entities: {
    globales: {
      name: "@name.global",
      singular: "@singular/global",
      plural: "@plural/globales",
      table: "id_roles_globales",
      description: "Un rol que un usuario tiene en todo el sistema, sin importar la app.",
      exposed: false,
      administrable: false,
      security,
      schema: {
        description: "Tabla `id_roles_globales`: un renglón por usuario y rol global.",
        columns: {
          iusuario: { type: "string", pk, length: 120, listar: list, description: "Usuario que tiene el rol." },
          rol: { type: "string", pk, length: 80, listar: list, description: "Nombre del rol global (por ejemplo `root`); cada app decide sus nombres." },
          fhcre: { type: "datetime", listar: list, description: "Fecha y hora en que se asignó el rol." },
        },
      },
    },
    apps: {
      name: "@name.app",
      singular: "@singular/app",
      plural: "@plural/apps",
      table: "id_roles_app",
      description: "Un rol que un usuario tiene dentro de una app concreta.",
      exposed: false,
      administrable: false,
      security,
      schema: {
        description: "Tabla `id_roles_app`: un renglón por usuario, app y rol.",
        columns: {
          iusuario: { type: "string", pk, length: 120, listar: list, description: "Usuario que tiene el rol." },
          iapp: { type: "string", pk, length: 120, listar: list, description: "Identificador de la app en la que vale el rol." },
          rol: { type: "string", pk, length: 80, listar: list, description: "Nombre del rol dentro de esa app (por ejemplo `admn_main`)." },
          fhcre: { type: "datetime", listar: list, description: "Fecha y hora en que se asignó el rol." },
        },
      },
    },
  },
  irregularPaths: {
    mios: {
      description: "Devuelve los roles globales y por app del usuario de la sesión.",
      method: "GET",
      path: "@plural/mios",
      security: "protected",
      action: {
        /** `GET roles/s/mios`: los roles globales y por app del usuario de la sesión. */
        fn: async function mios(this: ClientPlugin): Promise<RolesUsuario> { return ZRolesUsuario.parse(await this.call<unknown>("mios")); },
        nombre: "misRoles",
      },
    },
  },
};
