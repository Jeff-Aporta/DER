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
import { unique } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { servicios, validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { permisosPlugin } from "./client.ts";
import { NOMBRE_CAPACIDAD_PERMISOS, RENOMBRES_PERMISOS } from "./schemas.ts";
import { MIGRACION_ASIGNACIONES, MIGRACION_MATRIZ, MIGRACION_ROLES } from "./fns/migracion.ts";
import { MCP_PERMISOS, ZAccionInput, ZAsignarRoles, ZCrearRol, ZEditarRol, ZPermisosConfig, ZPonerMatriz } from "./schemas.ts";
import type { AccionFila, AccionInput, AsignarRolesInput, CrearRolInput, EditarRolInput, MatrizRol, MisPermisos, PonerMatrizInput, QuienesPuedenOpts, RolResumen, UsuarioRolFila } from "./schemas.ts";
import { normalizarAmbito, rolPrincipal } from "./fns/index.ts";
import { buscarRol, catalogo, cfg, decidir, empresaDe, invalidaPermisos, matrizDe, permisosEfectivosDe, proveedorPermisos, puerta, quienesPueden, rolesDeUsuario, rolesUsuarioDe, rolesVisibles, usuarioDe } from "./fns/consultas.ts";
import { asignarRoles, borrarRol, crearAccion, crearRol, editarRol, ponerMatriz, ponerRoles, quitarRol, sembrar } from "./fns/operaciones.ts";

export * from "./client.ts";
export * from "./fns/index.ts";

/** JSON del server de permisos: el transversal con handlers, verbos y semilla. */
export const permisosServer: ServerPluginDef = Obj.insert(permisosPlugin, {
  renombres: RENOMBRES_PERMISOS,
  mcp: MCP_PERMISOS,
  cfg: ZPermisosConfig,
  security: { permissions: puerta },
  entities: {
    roles: { indexes: [{ columns: ["iempresa", "clave"], unique }], migraciones: MIGRACION_ROLES },
    rolAccion: { migraciones: MIGRACION_MATRIZ },
    usuariosRoles: { indexes: [{ columns: ["irol", "iempresa"] }], migraciones: MIGRACION_ASIGNACIONES },
  },
  irregularPaths: {
    mios: {
      async handler(this: ServerPlugin, _i: ExtraRouteInput, ctx: ServerCtx): Promise<MisPermisos> {
        const usuario = usuarioDe(ctx);
        if (!usuario) throw new HttpError(401, "Requiere autenticacion");
        return this["misPermisos"](usuario, await empresaDe(this, ctx));
      },
    },
    puede: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ permitido: boolean }> {
        const usuario = usuarioDe(ctx);
        if (!usuario) throw new HttpError(401, "Requiere autenticacion");
        const clave = String(i.query.get("clave") ?? "").trim();
        if (!clave) throw new ValidationError("Falta la accion (clave)");
        return { permitido: await this["puede"](usuario, await empresaDe(this, ctx), clave) };
      },
    },
    roles: {
      async handler(this: ServerPlugin, _i: ExtraRouteInput, ctx: ServerCtx): Promise<RolResumen[]> {
        const empresa = await empresaDe(this, ctx);
        await this["exigir"](usuarioDe(ctx), empresa, "permisos.ver");
        return this["roles"](empresa);
      },
    },
    crearRol: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<RolResumen> {
        const empresa = await empresaDe(this, ctx);
        const actor = usuarioDe(ctx);
        await this["exigir"](actor, empresa, "permisos.editar");
        return this["crearRol"](actor, empresa, validado<CrearRolInput>(ZCrearRol, i.body));
      },
    },
    editarRol: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<RolResumen> {
        const empresa = await empresaDe(this, ctx);
        const actor = usuarioDe(ctx);
        await this["exigir"](actor, empresa, "permisos.editar");
        return this["editarRol"](actor, empresa, i.params["irol"] ?? "", validado<EditarRolInput>(ZEditarRol, i.body));
      },
    },
    borrarRol: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ borrado: boolean }> {
        const empresa = await empresaDe(this, ctx);
        const actor = usuarioDe(ctx);
        await this["exigir"](actor, empresa, "permisos.editar");
        return this["borrarRol"](actor, empresa, i.params["irol"] ?? "");
      },
    },
    matriz: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<MatrizRol> {
        const empresa = await empresaDe(this, ctx);
        await this["exigir"](usuarioDe(ctx), empresa, "permisos.ver");
        return this["matriz"](i.params["irol"] ?? "");
      },
    },
    ponerMatriz: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<MatrizRol> {
        const empresa = await empresaDe(this, ctx);
        const actor = usuarioDe(ctx);
        await this["exigir"](actor, empresa, "permisos.editar");
        return this["ponerMatriz"](actor, empresa, i.params["irol"] ?? "", validado<PonerMatrizInput>(ZPonerMatriz, i.body));
      },
    },
    acciones: {
      async handler(this: ServerPlugin, _i: ExtraRouteInput, ctx: ServerCtx): Promise<AccionFila[]> {
        const empresa = await empresaDe(this, ctx);
        await this["exigir"](usuarioDe(ctx), empresa, "permisos.ver");
        return this["catalogo"]();
      },
    },
    crearAccion: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<AccionFila> {
        const empresa = await empresaDe(this, ctx);
        const actor = usuarioDe(ctx);
        await this["exigir"](actor, empresa, "permisos.editar");
        return this["crearAccion"](actor, empresa, validado<AccionInput>(ZAccionInput, i.body));
      },
    },
    rolesUsuario: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<UsuarioRolFila[]> {
        const empresa = await empresaDe(this, ctx);
        await this["exigir"](usuarioDe(ctx), empresa, "permisos.ver");
        return this["rolesUsuario"](i.params["iusuario"] ?? "", empresa);
      },
    },
    asignarRoles: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ roles: string[] }> {
        const empresa = await empresaDe(this, ctx);
        const actor = usuarioDe(ctx);
        await this["exigir"](actor, empresa, "permisos.asignar");
        return this["asignarRoles"](actor, empresa, i.params["iusuario"] ?? "", validado<AsignarRolesInput>(ZAsignarRoles, i.body));
      },
    },
  },
  setup(this: ServerPlugin) {
    this["puede"] = (usuario: string | null | undefined, empresa: string | null | undefined, clave: string) => decidir(this, usuario, empresa, clave).then((d) => d.permitido);
    this["exigir"] = async (usuario: string | null | undefined, empresa: string | null | undefined, clave: string) => {
      const d = await decidir(this, usuario, empresa, clave);
      if (!d.permitido) throw new HttpError(403, d.motivo);
    };
    this["permisosDe"] = (usuario: string, empresa: string) => permisosEfectivosDe(this, usuario, normalizarAmbito(empresa, cfg(this).empresaGlobal));
    this["rolesDe"] = (usuario: string, empresa: string) => rolesDeUsuario(this, usuario, normalizarAmbito(empresa, cfg(this).empresaGlobal));
    this["misPermisos"] = async (usuario: string, empresa: string): Promise<MisPermisos> => {
      const ambito = normalizarAmbito(empresa, cfg(this).empresaGlobal);
      const roles = await rolesDeUsuario(this, usuario, ambito);
      const permisos = await permisosEfectivosDe(this, usuario, ambito);
      const permitidas = Object.entries(permisos).filter(([, v]) => v).map(([k]) => k);
      return { iusuario: usuario, iempresa: ambito, rol: rolPrincipal(roles), roles, permisos, permitidas };
    };
    this["catalogo"] = () => catalogo(this);
    this["roles"] = (empresa?: string | null) => rolesVisibles(this, normalizarAmbito(empresa, cfg(this).empresaGlobal));
    this["matriz"] = async (irolOCLave: string): Promise<MatrizRol> => {
      const rol = await buscarRol(this, cfg(this).empresaGlobal, irolOCLave);
      return matrizDe(this, rol);
    };
    this["crearRol"] = (actor: string, empresa: string, input: CrearRolInput) => crearRol(this, actor, empresa, input);
    this["editarRol"] = (actor: string, empresa: string, irol: string, input: EditarRolInput) => editarRol(this, actor, empresa, irol, input);
    this["borrarRol"] = (actor: string, empresa: string, irol: string) => borrarRol(this, actor, empresa, irol);
    this["ponerMatriz"] = (actor: string, empresa: string, irol: string, input: PonerMatrizInput) => ponerMatriz(this, actor, empresa, irol, input);
    this["crearAccion"] = (actor: string, empresa: string, input: AccionInput) => crearAccion(this, actor, empresa, input);
    this["rolesUsuario"] = (iusuario: string, empresa: string) => rolesUsuarioDe(this, iusuario, empresa);
    this["asignarRoles"] = (actor: string, empresa: string, iusuario: string, input: AsignarRolesInput) => asignarRoles(this, actor, empresa, iusuario, input);
    this["quitarRol"] = (actor: string, empresa: string, iusuario: string, irol: string) => quitarRol(this, actor, empresa, iusuario, irol);
    this["ponerRoles"] = (iusuario: string, empresa: string, claves: string[]) => ponerRoles(this, iusuario, empresa, claves);
    this["quienesPueden"] = (accion: string, opts?: QuienesPuedenOpts) => quienesPueden(this, accion, opts);
    this["invalidarPermisos"] = () => invalidaPermisos(this);
    // la capacidad `permisos.quienes` (en el plugin y en el singleton: otro plugin la pide por el nombre)
    const proveedor = proveedorPermisos(this);
    this.services = { ...(this.services ?? {}), [NOMBRE_CAPACIDAD_PERMISOS]: proveedor };
    servicios.vincular(NOMBRE_CAPACIDAD_PERMISOS, proveedor);
    /**
     * La comprobacion que usan las rutas del consumidor: `await permisos.exigirPermiso(ctx, "usuarios.rol")`.
     * Lanza 403 con el motivo si la sesion no tiene la accion en la empresa activa.
     */
    this["exigirPermiso"] = async (ctx: Partial<ServerCtx>, clave: string, empresa?: string | null): Promise<void> => {
      const usuario = usuarioDe(ctx);
      if (!usuario) throw new HttpError(401, "Requiere autenticacion");
      const ambito = await empresaDe(this, ctx, empresa);
      await this["exigir"](usuario, ambito, clave);
    };
    /** Igual que `exigirPermiso` pero devuelve true/false (para decidir contenido, no para negar la ruta). */
    this["tienePermiso"] = async (ctx: Partial<ServerCtx>, clave: string, empresa?: string | null): Promise<boolean> => {
      const usuario = usuarioDe(ctx);
      if (!usuario) return false;
      return this["puede"](usuario, await empresaDe(this, ctx, empresa), clave);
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
