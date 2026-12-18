/**
 * Plugin de permisos RBAC (server): resuelve usuario + empresa -> roles -> matriz, y ofrece las rutas de
 * administracion y los verbos reutilizables por cualquier API.
 *
 * La comprobacion que usan las rutas es `exigirPermiso(ctx, "usuarios.rol")` (ver `setup`), que lanza 403. El
 * consumidor puede pasar `services.contexto(req, sesion)` para resolver/validar la empresa activa (en el CRM es
 * `crm.contexto`, que revalida la cabecera X-Empresa contra crm_miembros); sin ese servicio se usa la cabecera.
 *
 * Este fichero es SOLO cableado: la lógica vive en el catálogo (`fns/`, cuya entrada es `fns/index.ts`).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/permisos.md
 */
import { HttpError, Obj, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { unique } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { permissionsPlugin } from "./client.ts";
import { RENAMES_PERMISSIONS } from "./schemas.ts";
import { MIGRACION_ASSIGNMENTS, MIGRACION_MATRIZ, MIGRACION_ROLES } from "./fns/migration.ts";
import { MCP_PERMISSIONS, ZActionInput, ZAssignRoles, ZCreateRole, ZEditarRole, ZPermissionsConfig, ZPutMatriz } from "./schemas.ts";
import type { ActionRow, ActionInput, AssignRolesInput, CreateRoleInput, EditarRoleInput, MatrizRole, MisPermissions, PutMatrizInput, RoleSummary, UsuarioRoleRow } from "./schemas.ts";
import { normalizeScope, rolePrincipal } from "./fns/index.ts";
import { searchRole, catalog, cfg, decidir, companyOf, matrizOf, effectivePermissionsOf, gate, rolesOfUsuario, rolesUsuarioOf, rolesVisible, userOf } from "./fns/queries.ts";
import { assignRoles, deleteRole, createAction, createRole, editarRole, putMatriz, putRoles, removeRole, sembrar } from "./fns/operations.ts";

export * from "./client.ts";
export * from "./fns/index.ts";

/** JSON del server de permisos: el transversal con handlers, verbos y semilla. */
export const permissionsServer: ServerPluginDef = Obj.insert(permissionsPlugin, {
  renombres: RENAMES_PERMISSIONS,
  mcp: MCP_PERMISSIONS,
  cfg: ZPermissionsConfig,
  security: { permissions: gate },
  entities: {
    roles: { indexes: [{ columns: ["iempresa", "clave"], unique }], migraciones: MIGRACION_ROLES },
    rolAccion: { migraciones: MIGRACION_MATRIZ },
    usuariosRoles: { migraciones: MIGRACION_ASSIGNMENTS },
  },
  irregularPaths: {
    mios: {
      async handler(this: ServerPlugin, _i: ExtraRouteInput, ctx: ServerCtx): Promise<MisPermissions> {
        const usuario = userOf(ctx);
        if (!usuario) throw new HttpError(401, "Requiere autenticacion");
        return this["misPermisos"](usuario, await companyOf(this, ctx));
      },
    },
    puede: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ permitido: boolean }> {
        const usuario = userOf(ctx);
        if (!usuario) throw new HttpError(401, "Requiere autenticacion");
        const key = String(i.query.get("clave") ?? "").trim();
        if (!key) throw new ValidationError("Falta la accion (clave)");
        return { permitido: await this["puede"](usuario, await companyOf(this, ctx), key) };
      },
    },
    roles: {
      async handler(this: ServerPlugin, _i: ExtraRouteInput, ctx: ServerCtx): Promise<RoleSummary[]> {
        const company = await companyOf(this, ctx);
        await this["exigir"](userOf(ctx), company, "permisos.ver");
        return this["roles"](company);
      },
    },
    createRole: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<RoleSummary> {
        const company = await companyOf(this, ctx);
        const actor = userOf(ctx);
        await this["exigir"](actor, company, "permisos.editar");
        return this["createRole"](actor, company, validado<CreateRoleInput>(ZCreateRole, i.body));
      },
    },
    editarRol: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<RoleSummary> {
        const company = await companyOf(this, ctx);
        const actor = userOf(ctx);
        await this["exigir"](actor, company, "permisos.editar");
        return this["editarRol"](actor, company, i.params["irol"] ?? "", validado<EditarRoleInput>(ZEditarRole, i.body));
      },
    },
    borrarRol: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ borrado: boolean }> {
        const company = await companyOf(this, ctx);
        const actor = userOf(ctx);
        await this["exigir"](actor, company, "permisos.editar");
        return this["borrarRol"](actor, company, i.params["irol"] ?? "");
      },
    },
    matriz: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<MatrizRole> {
        const company = await companyOf(this, ctx);
        await this["exigir"](userOf(ctx), company, "permisos.ver");
        return this["matriz"](i.params["irol"] ?? "");
      },
    },
    ponerMatriz: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<MatrizRole> {
        const company = await companyOf(this, ctx);
        const actor = userOf(ctx);
        await this["exigir"](actor, company, "permisos.editar");
        return this["ponerMatriz"](actor, company, i.params["irol"] ?? "", validado<PutMatrizInput>(ZPutMatriz, i.body));
      },
    },
    acciones: {
      async handler(this: ServerPlugin, _i: ExtraRouteInput, ctx: ServerCtx): Promise<ActionRow[]> {
        const company = await companyOf(this, ctx);
        await this["exigir"](userOf(ctx), company, "permisos.ver");
        return this["catalogo"]();
      },
    },
    createAction: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ActionRow> {
        const company = await companyOf(this, ctx);
        const actor = userOf(ctx);
        await this["exigir"](actor, company, "permisos.editar");
        return this["createAction"](actor, company, validado<ActionInput>(ZActionInput, i.body));
      },
    },
    rolesUsuario: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<UsuarioRoleRow[]> {
        const company = await companyOf(this, ctx);
        await this["exigir"](userOf(ctx), company, "permisos.ver");
        return this["rolesUsuario"](i.params["iusuario"] ?? "", company);
      },
    },
    asignarRoles: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ roles: string[] }> {
        const company = await companyOf(this, ctx);
        const actor = userOf(ctx);
        await this["exigir"](actor, company, "permisos.asignar");
        return this["asignarRoles"](actor, company, i.params["iusuario"] ?? "", validado<AssignRolesInput>(ZAssignRoles, i.body));
      },
    },
  },
  setup(this: ServerPlugin) {
    this["puede"] = (usuario: string | null | undefined, company: string | null | undefined, key: string) => decidir(this, usuario, company, key).then((d) => d.permitido);
    this["exigir"] = async (usuario: string | null | undefined, company: string | null | undefined, key: string) => {
      const d = await decidir(this, usuario, company, key);
      if (!d.permitido) throw new HttpError(403, d.motivo);
    };
    this["permisosDe"] = (usuario: string, company: string) => effectivePermissionsOf(this, usuario, normalizeScope(company, cfg(this).empresaGlobal));
    this["rolesDe"] = (usuario: string, company: string) => rolesOfUsuario(this, usuario, normalizeScope(company, cfg(this).empresaGlobal));
    this["misPermisos"] = async (usuario: string, company: string): Promise<MisPermissions> => {
      const scope = normalizeScope(company, cfg(this).empresaGlobal);
      const roles = await rolesOfUsuario(this, usuario, scope);
      const permissions = await effectivePermissionsOf(this, usuario, scope);
      const permitidas = Object.entries(permissions).filter(([, v]) => v).map(([k]) => k);
      return { iusuario: usuario, iempresa: scope, rol: rolePrincipal(roles), roles, permisos: permissions, permitidas };
    };
    this["catalogo"] = () => catalog(this);
    this["roles"] = (company?: string | null) => rolesVisible(this, normalizeScope(company, cfg(this).empresaGlobal));
    this["matriz"] = async (irolOCLave: string): Promise<MatrizRole> => {
      const role = await searchRole(this, cfg(this).empresaGlobal, irolOCLave);
      return matrizOf(this, role);
    };
    this["createRole"] = (actor: string, company: string, input: CreateRoleInput) => createRole(this, actor, company, input);
    this["editarRol"] = (actor: string, company: string, irol: string, input: EditarRoleInput) => editarRole(this, actor, company, irol, input);
    this["borrarRol"] = (actor: string, company: string, irol: string) => deleteRole(this, actor, company, irol);
    this["ponerMatriz"] = (actor: string, company: string, irol: string, input: PutMatrizInput) => putMatriz(this, actor, company, irol, input);
    this["createAction"] = (actor: string, company: string, input: ActionInput) => createAction(this, actor, company, input);
    this["rolesUsuario"] = (iusuario: string, company: string) => rolesUsuarioOf(this, iusuario, company);
    this["asignarRoles"] = (actor: string, company: string, iusuario: string, input: AssignRolesInput) => assignRoles(this, actor, company, iusuario, input);
    this["quitarRol"] = (actor: string, company: string, iusuario: string, irol: string) => removeRole(this, actor, company, iusuario, irol);
    this["ponerRoles"] = (iusuario: string, company: string, keys: string[]) => putRoles(this, iusuario, company, keys);
    /**
     * La comprobacion que usan las rutas del consumidor: `await permisos.exigirPermiso(ctx, "usuarios.rol")`.
     * Lanza 403 con el motivo si la sesion no tiene la accion en la empresa activa.
     */
    this["exigirPermiso"] = async (ctx: Partial<ServerCtx>, key: string, company?: string | null): Promise<void> => {
      const usuario = userOf(ctx);
      if (!usuario) throw new HttpError(401, "Requiere autenticacion");
      const scope = await companyOf(this, ctx, company);
      await this["exigir"](usuario, scope, key);
    };
    /** Igual que `exigirPermiso` pero devuelve true/false (para decidir contenido, no para negar la ruta). */
    this["tienePermiso"] = async (ctx: Partial<ServerCtx>, key: string, company?: string | null): Promise<boolean> => {
      const usuario = userOf(ctx);
      if (!usuario) return false;
      return this["puede"](usuario, await companyOf(this, ctx, company), key);
    };
  },
  /** Crea tablas (y columnas nuevas) y siembra catalogo, roles base y sus matrices. Idempotente. */
  async seed(this: ServerPlugin) {
    for (const c of this.list) {
      await c.seed();
      await c.syncSchema();
    }
    await sembrar(this);
  },
}) as ServerPluginDef;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `permissionsServer` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const permisosServer = permissionsServer;
