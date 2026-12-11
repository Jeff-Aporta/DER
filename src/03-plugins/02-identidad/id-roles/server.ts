/**
 * Plugin de roles (server): el JSON transversal con sus particularidades (`Obj.insert`): `GET roles/s/mios`, las acciones en
 * proceso (asignar/quitar roles globales y por app, `rolesDe`, `conRoles`, `usuariosConRolEnApp`) y la semilla de la
 * config (p. ej. el `root` inicial de la app: viene de SU config, nunca del código de DER).
 *
 * ```ts
 * const roles = createServer(rolesServer, { db, cfg: { catalogo: { globales: ["root"], app: ["admn_main", "usr_cli"] }, semilla: { globales: [{ iusuario: "env:ROOT_INICIAL", rol: "root" }] } } });
 * const router = createRouter(ctrls, { basePath: "/api", plugins: [auth, roles] });
 * await roles["asignarEnApp"]("ana", "7", "admn_main");
 * const sesion = await roles["conRoles"](ctx.session);           // la sesión con `roles` → tieneRolEnApp(sesion, "7", "admn_main")
 * ```
 *
 * Este fichero es SOLO cableado: la lógica vive en el catálogo (`fns/`, cuya entrada es `fns/index.ts`).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/roles.md
 */
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { AuthDecision, ContextoPermiso, Proveedores, SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { rolesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/index.ts";
import { MCP_ROLES, ZFilaRolApp, ZRolesConfig } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/schemas.ts";
import type { RolesUsuario, SesionConRoles } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/schemas.ts";
import { politicaPorRoles, rolesDeSesion, sesionDe } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/fns/index.ts";
import { configDe } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/fns/catalogo.ts";
import { asignarEnApp, asignarGlobal, rolesDe } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/fns/asignaciones.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/index.ts";

/** JSON transversal + handler de `GET roles/s/mios`, acciones y semilla. */
export const rolesServer: ServerPluginDef = Obj.insert(rolesPlugin, {
  mcp: MCP_ROLES,
  cfg: ZRolesConfig,
  irregularPaths: {
    mios: {
      handler(this: ServerPlugin, _input: ExtraRouteInput, ctx: ServerCtx): Promise<RolesUsuario> { return rolesDe.call(this, sesionDe(ctx.session).id); },
      action: {
        fn: rolesDe,
        nombre: "rolesDe",
      },
    },
  },
  /** Las operaciones EN PROCESO del plugin (las que NO cuelgan de una url): quedan como métodos del plugin. */
  enProceso: {
    asignarGlobal,
    asignarEnApp,
    /** Quita un rol global (no falla si no lo tenía). */
    async quitarGlobal(this: ServerPlugin, iusuario: string, rol: string): Promise<void> {
      await this.controllers["globales"]!.delete({ iusuario, rol });
    },
    /** Quita un rol en una app (no falla si no lo tenía). */
    async quitarEnApp(this: ServerPlugin, iusuario: string, iapp: string, rol: string): Promise<void> {
      await this.controllers["apps"]!.delete({ iusuario, iapp, rol });
    },
    /** Los usuarios que tienen `rol` en la app `iapp` (p. ej. los admins de UNA app, nunca los de otras). */
    async usuariosConRolEnApp(this: ServerPlugin, iapp: string, rol: string): Promise<string[]> {
      const filas = ZFilaRolApp.array().parse(await this.controllers["apps"]!.select({ fields: ["iusuario", "iapp", "rol"], where: { iapp, rol } }));
      return filas.map((f) => f.iusuario);
    },
    /** La sesión con sus roles (`sesion.roles`): lo que leen `tieneRolGlobal` / `tieneRolEnApp`. Es el `enriquecer` de las vistas. */
    async conRoles(this: ServerPlugin, sesion: SessionInfo): Promise<SesionConRoles> {
      return { ...sesion, roles: await rolesDe.call(this, sesion.id) };
    },
  },
  /** Con `cfg.politicas`, ofrece la capacidad `permisos`: decide sus acciones por roles (global o en la app del ámbito). */
  ofrece(this: ServerPlugin): Partial<Proveedores> {
    const politicas = configDe(this).politicas;
    if (!politicas || !Object.keys(politicas).length) return {};
    return {
      permisos: {
        decidir: async (sesion: SessionInfo, accion: string, ctx: ContextoPermiso): Promise<AuthDecision | null> => {
          const requisito = politicas[accion];
          if (!requisito) return null;
          const directos = rolesDeSesion(sesion);
          const sinCargar = !directos.globales.length && !Object.keys(directos.apps).length;
          const roles = sinCargar ? await rolesDe.call(this, sesion.id) : directos;
          const entra = politicaPorRoles(requisito)({ ...sesion, roles }, ctx.ambito.app);
          return entra ? { allowed: true, value: { roles } } : { allowed: false, reason: `Requiere rol global ${(requisito.globales ?? []).join("|") || "-"} o ${(requisito.app ?? []).join("|") || "-"} en la app ${ctx.ambito.app ?? "(sin app)"}: ${accion}` };
        },
      },
    };
  },
  /** Siembra las asignaciones de `cfg.semilla` (idempotente). */
  async seed(this: ServerPlugin) {
    const semilla = configDe(this).semilla ?? {};
    for (const g of semilla.globales ?? []) await asignarGlobal.call(this, g.iusuario, g.rol);
    for (const a of semilla.apps ?? []) await asignarEnApp.call(this, a.iusuario, a.iapp, a.rol);
  },
}) as ServerPluginDef;
