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
import type { AuthDecision, ContextPermission, Providers, SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { rolesPlugin } from "./client.ts";
import { MCP_ROLES, ZRowRoleApp, ZRolesConfig } from "./schemas.ts";
import type { RolesUsuario, SessionWithRoles } from "./schemas.ts";
import { politicaPorRoles, rolesOfSession, sessionOf } from "./fns/index.ts";
import { configOf } from "./fns/catalog.ts";
import { assignEnApp, assignGlobal, rolesOf } from "./fns/assignments.ts";

export * from "./client.ts";

/** JSON transversal + handler de `GET roles/s/mios`, acciones y semilla. */
export const rolesServer: ServerPluginDef = Obj.insert(rolesPlugin, {
  mcp: MCP_ROLES,
  cfg: ZRolesConfig,
  irregularPaths: {
    mios: {
      handler(this: ServerPlugin, _input: ExtraRouteInput, ctx: ServerCtx): Promise<RolesUsuario> { return rolesOf.call(this, sessionOf(ctx.session).id); },
      action: {
        fn: rolesOf,
        nombre: "rolesDe",
      },
    },
  },
  /** Las operaciones EN PROCESO del plugin (las que NO cuelgan de una url): quedan como métodos del plugin. */
  enProceso: {
    asignarGlobal: assignGlobal,
    asignarEnApp: assignEnApp,
    /** Quita un rol global (no falla si no lo tenía). */
    async quitarGlobal(this: ServerPlugin, iusuario: string, role: string): Promise<void> {
      await this.controllers["globales"]!.delete({ iusuario, rol: role });
    },
    /** Quita un rol en una app (no falla si no lo tenía). */
    async quitarEnApp(this: ServerPlugin, iusuario: string, iapp: string, role: string): Promise<void> {
      await this.controllers["apps"]!.delete({ iusuario, iapp, rol: role });
    },
    /** Los usuarios que tienen `rol` en la app `iapp` (p. ej. los admins de UNA app, nunca los de otras). */
    async usuariosConRolEnApp(this: ServerPlugin, iapp: string, role: string): Promise<string[]> {
      const rows = ZRowRoleApp.array().parse(await this.controllers["apps"]!.select({ fields: ["iusuario", "iapp", "rol"], where: { iapp, rol: role } }));
      return rows.map((f) => f.iusuario);
    },
    /** La sesión con sus roles (`sesion.roles`): lo que leen `tieneRolGlobal` / `tieneRolEnApp`. Es el `enriquecer` de las vistas. */
    async conRoles(this: ServerPlugin, session: SessionInfo): Promise<SessionWithRoles> {
      return { ...session, roles: await rolesOf.call(this, session.id) };
    },
  },
  /** Con `cfg.politicas`, ofrece la capacidad `permisos`: decide sus acciones por roles (global o en la app del ámbito). */
  ofrece(this: ServerPlugin): Partial<Providers> {
    const politicas = configOf(this).politicas;
    if (!politicas || !Object.keys(politicas).length) return {};
    return {
      permisos: {
        decidir: async (session: SessionInfo, action: string, ctx: ContextPermission): Promise<AuthDecision | null> => {
          const requirement = politicas[action];
          if (!requirement) return null;
          const directos = rolesOfSession(session);
          const withoutLoad = !directos.globales.length && !Object.keys(directos.apps).length;
          const roles = withoutLoad ? await rolesOf.call(this, session.id) : directos;
          const entra = politicaPorRoles(requirement)({ ...session, roles }, ctx.ambito.app);
          return entra ? { allowed: true, value: { roles } } : { allowed: false, reason: `Requiere rol global ${(requirement.globales ?? []).join("|") || "-"} o ${(requirement.app ?? []).join("|") || "-"} en la app ${ctx.ambito.app ?? "(sin app)"}: ${action}` };
        },
      },
    };
  },
  /** Siembra las asignaciones de `cfg.semilla` (idempotente). */
  async seed(this: ServerPlugin) {
    const semilla = configOf(this).semilla ?? {};
    for (const g of semilla.globales ?? []) await assignGlobal.call(this, g.iusuario, g.rol);
    for (const a of semilla.apps ?? []) await assignEnApp.call(this, a.iusuario, a.iapp, a.rol);
  },
}) as ServerPluginDef;
