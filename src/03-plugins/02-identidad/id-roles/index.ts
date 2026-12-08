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
 * const mios = await roles.misRoles();                       // { globales: ["root"], apps: { "7": ["admn_main"] } }
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/roles.md
 */
import { listar, pk, security } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ZRolesUsuario } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/schemas.ts";
import type { RolesUsuario } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/schemas.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/lu.ts";

/** JSON transversal de roles: las dos tablas (sin CRUD publicado) y `GET roles/mios`. */
export const rolesPlugin: PluginDef = {
  name: "roles",
  singular: "roles",
  plural: "roles",
  mcp: { entidades: ["globales", "apps"], acciones: ["listar", "ver"], procedimientos: ["mios"] },
  entities: {
    globales: {
      name: "@name.global",
      singular: "@singular/global",
      plural: "@plural/globales",
      table: "id_roles_globales",
      exposed: false,
      administrable: false,
      security,
      schema: {
        columns: {
          iusuario: { type: "string", pk, length: 120, listar },
          rol: { type: "string", pk, length: 80, listar },
          fhcre: { type: "datetime", listar },
        },
      },
    },
    apps: {
      name: "@name.app",
      singular: "@singular/app",
      plural: "@plural/apps",
      table: "id_roles_app",
      exposed: false,
      administrable: false,
      security,
      schema: {
        columns: {
          iusuario: { type: "string", pk, length: 120, listar },
          iapp: { type: "string", pk, length: 120, listar },
          rol: { type: "string", pk, length: 80, listar },
          fhcre: { type: "datetime", listar },
        },
      },
    },
  },
  irregularPaths: {
    mios: {
      method: "GET",
      path: "roles/mios",
      security: "protected",
      ops: {
        /** `GET roles/mios`: los roles globales y por app del usuario de la sesión. */
        async misRoles(this: ClientPlugin): Promise<RolesUsuario> {
          return ZRolesUsuario.parse(await this.call<unknown>("mios"));
        },
      },
    },
  },
};
