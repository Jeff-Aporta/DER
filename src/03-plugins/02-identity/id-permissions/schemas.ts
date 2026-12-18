/**
 * schemas.ts (plugin de permisos RBAC) — tipos (uno por linea) y contratos Zod compartidos por client y server.
 *
 * El modelo vive EN LA BASE: `id_roles`, `id_acciones` (el catalogo), `id_matriz` (la matriz rol x accion) e
 * `id_asignaciones` (quien tiene que rol, en que empresa y hasta cuando). El codigo no conoce claves de rol:
 * solo comprueba ACCIONES (`usuarios.rol`, `tiquetes.ver`…). Un rol nuevo se crea por API/base y funciona sin desplegar.
 *
 * Este es EL plugin de permisos de DER: tambien es la PUERTA del registro (`security.permissions`), asi que
 * el servidor decide con la misma matriz que la que ven los front (nada de dos sistemas de permisos).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/permisos.md
 */
import { z } from "zod";

import type { RowAuthor, RowCreada, RowCompany, McpPluginDef, TableRename, ZodOf } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Sentinela de empresa para roles y asignaciones GLOBALES (aplican en cualquier empresa). */
export const COMPANY_GLOBAL = "*"
/** @deprecated Renombrado a `COMPANY_GLOBAL` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const EMPRESA_GLOBAL = COMPANY_GLOBAL;
;

/** Comodin de la matriz: permiso para TODAS las acciones del catalogo (la celda explicita gana). */
export const WILDCARD = "*"
/** @deprecated Renombrado a `WILDCARD` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const COMODIN = WILDCARD;
;

/** Motivo de la decisión cuando la petición no trae sesión. */
export const REASON_WITHOUT_SESSION = "Sin sesion"
/** @deprecated Renombrado a `REASON_WITHOUT_SESSION` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MOTIVO_SIN_SESION = REASON_WITHOUT_SESSION;
;
/** Motivo del rechazo cuando el rol es de otra empresa. */
export const REASON_ROLE_OF_OTHER_COMPANY = "Ese rol es de otra empresa"
/** @deprecated Renombrado a `REASON_ROLE_OF_OTHER_COMPANY` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MOTIVO_ROL_DE_OTRA_EMPRESA = REASON_ROLE_OF_OTHER_COMPANY;
;

/** Cabecera por defecto con la empresa activa. */
export const HEADER_COMPANY_PERMISSIONS = "x-empresa"
/** @deprecated Renombrado a `HEADER_COMPANY_PERMISSIONS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CABECERA_EMPRESA_PERMISOS = HEADER_COMPANY_PERMISSIONS;
;

/** Una accion del catalogo: la clave es lo que el codigo comprueba (`usuarios.rol`). */
export type ActionRow = { clave: string; grupo: string; descripcion: string | null; orden: number; sistema: boolean };

/** Un rol guardado: de sistema (semilla, no se borra) o de empresa (editable/borrable). */
export type RoleRow = RowCreada & { irol: string; iempresa: string | null; grupo: string | null; clave: string; nombre: string; descripcion: string | null; etiqueta: string | null; nivel: number; sistema: boolean; bactivo: boolean };
/** @deprecated Renombrado a `RoleRow` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type RolFila = RoleRow;


/** Una celda de la matriz: (rol, accion) -> permitido. */
export type PermissionRoleRow = { irol: string; clave: string; permitido: boolean };
/** @deprecated Renombrado a `PermissionRoleRow` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PermisoRolFila = PermissionRoleRow;


/** Asignacion de un rol a un usuario en una empresa (sentinela global = `*`). */
export type UsuarioRoleRow = RowCreada & RowCompany & RowAuthor & { irol: string; fhasigno: string | null; finicial: string | null; ffinal: string | null; bprincipal: boolean };
/** @deprecated Renombrado a `UsuarioRoleRow` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type UsuarioRolFila = UsuarioRoleRow;


/** Rol tal como lo ve el front (sin columnas internas). */
export type RoleSummary = { irol: string; iempresa: string | null; grupo: string | null; clave: string; nombre: string; descripcion: string | null; etiqueta: string | null; nivel: number; sistema: boolean };
/** @deprecated Renombrado a `RoleSummary` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type RolResumen = RoleSummary;


/** Una celda de la matriz ya unida con el catalogo (para pintar la pantalla de roles). */
export type CellMatriz = { clave: string; grupo: string; descripcion: string | null; orden: number; permitido: boolean };
/** @deprecated Renombrado a `CellMatriz` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CeldaMatriz = CellMatriz;


/** La matriz de un rol: el rol y todas las acciones del catalogo con su valor. */
export type MatrizRole = { rol: RoleSummary; acciones: CellMatriz[] };
/** @deprecated Renombrado a `MatrizRole` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type MatrizRol = MatrizRole;


/** Lo que devuelve `GET permisos/s/mios`: el rol de la sesion y el mapa COMPLETO accion -> permitido. */
export type MisPermissions = RowCompany & RowAuthor & { rol: RoleSummary | null; roles: RoleSummary[]; permisos: Record<string, boolean>; permitidas: string[] };
/** @deprecated Renombrado a `MisPermissions` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type MisPermisos = MisPermissions;


/** Cuerpo de `POST permisos/s/roles`. `permisos` siembra la matriz del rol nuevo. */
export type CreateRoleInput = { clave: string; nombre: string; iempresa?: string | null; descripcion?: string | null; etiqueta?: string | null; nivel?: number; permisos?: string[]};
/** @deprecated Renombrado a `CreateRoleInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CrearRolInput = CreateRoleInput;


/** Cuerpo de `PUT permisos/s/roles/{irol}` (todo opcional). `sistema` no se puede cambiar. */
export type EditarRoleInput = { nombre?: string; descripcion?: string | null; etiqueta?: string | null; nivel?: number; bactivo?: boolean};
/** @deprecated Renombrado a `EditarRoleInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EditarRolInput = EditarRoleInput;


/** Cuerpo de `PUT permisos/s/roles/{irol}/matriz`. `reemplazar` = deja en false las acciones que no vengan. */
export type PutMatrizInput = { acciones: { clave: string; permitido: boolean }[]; reemplazar?: boolean};
/** @deprecated Renombrado a `PutMatrizInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PonerMatrizInput = PutMatrizInput;


/** Cuerpo de `PUT permisos/s/usuarios/{iusuario}/roles`: los roles del usuario EN ESA empresa. */
export type AssignRolesInput = { iempresa?: string | null; roles: string[] };
/** @deprecated Renombrado a `AssignRolesInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AsignarRolesInput = AssignRolesInput;


/** Cuerpo de `PUT permisos/s/acciones`: alta/edicion de una accion del catalogo. */
export type ActionInput = { clave: string; grupo: string; descripcion?: string | null; orden?: number};

/** Resultado de una decision de permiso con su motivo (para logs y pruebas). */
export type PermissionDecision = { permitido: boolean; motivo: string };

/**
 * Configuracion del plugin. `acciones` y `roles` son la SIEMBRA que declara el CONSUMIDOR: DER no trae ningun
 * rol ni ninguna accion quemados (el catalogo y los roles son dato de la app, no de la libreria).
 */
export type PermissionsConfig = { cabeceraEmpresa?: string; empresaGlobal?: string; acciones?: readonly SeedAction[]; roles?: readonly RoleSemilla[]; accionesExtra?: ActionInput[]; asignaciones?: SeedAssignment[]; aliases?: Record<string, string>; denyByDefault?: boolean; admins?: string[]; rolAdmin?: string};
/** @deprecated Renombrado a `PermissionsConfig` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PermisosConfig = PermissionsConfig;


/** Configuracion con los defaults aplicados. */
export type PermissionsResolved = { cabeceraEmpresa: string; empresaGlobal: string; acciones: readonly SeedAction[]; roles: readonly RoleSemilla[]; accionesExtra: ActionInput[]; aliases: Record<string, string>; denyByDefault: boolean; admins: string[]; rolAdmin?: string };
/** @deprecated Renombrado a `PermissionsResolved` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PermisosResolved = PermissionsResolved;


/** Asignacion de roles sembrada por el consumidor (para arrancar con usuarios ya repartidos). */
export type SeedAssignment = RowAuthor & { iempresa?: string | null; roles: string[] };

/** Verbos del plugin armado (server): lo que usan los consumidores desde codigo y los handlers. */
export type VerbsPermissions = { puede(usuario: string | null | undefined, empresa: string | null | undefined, clave: string): Promise<boolean>; exigir(usuario: string | null | undefined, empresa: string | null | undefined, clave: string): Promise<void>; permisosDe(usuario: string, empresa: string): Promise<Record<string, boolean>>; rolesDe(usuario: string, empresa: string): Promise<RoleSummary[]>; misPermisos(usuario: string, empresa: string): Promise<MisPermissions>; catalogo(): Promise<ActionRow[]>; roles(empresa?: string | null): Promise<RoleSummary[]>; matriz(irol: string): Promise<MatrizRole>; createRole(actor: string, empresa: string, input: CreateRoleInput): Promise<RoleSummary>; editarRol(actor: string, empresa: string, irol: string, input: EditarRoleInput): Promise<RoleSummary>; borrarRol(actor: string, empresa: string, irol: string): Promise<{ borrado: boolean }>; ponerMatriz(actor: string, empresa: string, irol: string, input: PutMatrizInput): Promise<MatrizRole>; createAction(actor: string, empresa: string, input: ActionInput): Promise<ActionRow>; rolesUsuario(iusuario: string, empresa: string): Promise<UsuarioRoleRow[]>; asignarRoles(actor: string, empresa: string, iusuario: string, input: AssignRolesInput): Promise<{ roles: string[] }>; quitarRol(actor: string, empresa: string, iusuario: string, irol: string): Promise<{ roles: string[] }>; ponerRoles(iusuario: string, empresa: string, keys: string[]): Promise<void>; exigirPermiso(ctx: unknown, clave: string, empresa?: string | null): Promise<void>; tienePermiso(ctx: unknown, clave: string, empresa?: string | null): Promise<boolean> };
/** @deprecated Renombrado a `VerbsPermissions` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VerbosPermisos = VerbsPermissions;


/** Celdas de la matriz de un rol: el mapa accion -> permitido (admite la fila comodin `*`). */
export type CellsRole = { irol: string; celdas: ReadonlyMap<string, boolean> };
/** @deprecated Renombrado a `CellsRole` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CeldasRol = CellsRole;


/** Lo que puede hacer el actor sobre los roles: su nivel, si tiene el comodin y si edita permisos. */
export type NivelActor = { nivel: number; comodin: boolean; editaPermisos: boolean };

/** Una accion de la semilla del catalogo. */
export type SeedAction = { clave: string; grupo: string; descripcion: string };

/** Un rol de la semilla, con la lista de acciones permitidas ("*" = todo el catalogo). */
export type RoleSemilla = { clave: string; nombre: string; descripcion: string; etiqueta: string; nivel: number; grupo?: string; permisos: "*" | string[] };
/** @deprecated Renombrado a `RoleSemilla` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type RolSemilla = RoleSemilla;


const text = (max: number) => z.string().trim().min(1).max(max);
/** Clave de accion: `grupo.accion` en minusculas, con puntos y guiones. */
export const ZActionKey = z.string().trim().regex(/^[a-z][a-z0-9_-]*(\.[a-z0-9_-]+)+$/, "La accion debe ser grupo.accion (minusculas, puntos y guiones)");
/** Clave de rol: minusculas, digitos, guiones y guion bajo. */
export const ZKeyRole = z.string().trim().regex(/^[a-z0-9][a-z0-9_-]{1,59}$/, "La clave del rol va en minusculas (letras, digitos, - y _)")
/** @deprecated Renombrado a `ZKeyRole` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZClaveRol = ZKeyRole;
;

/** Zod del alta de un rol. */
export const ZCreateRole: ZodOf<CreateRoleInput> = z.strictObject({ clave: ZKeyRole, nombre: text(120), iempresa: z.string().trim().max(40).nullish(), descripcion: z.string().max(1000).nullish(), etiqueta: z.string().trim().max(30).nullish(), nivel: z.number().int().min(0).max(1000).optional(), permisos: z.array(ZActionKey).max(1000).optional() })
/** @deprecated Renombrado a `ZCreateRole` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZCrearRol = ZCreateRole;
;

/** Zod de la edicion de un rol. */
export const ZEditarRole: ZodOf<EditarRoleInput> = z.strictObject({ nombre: text(120).optional(), descripcion: z.string().max(1000).nullish(), etiqueta: z.string().trim().max(30).nullish(), nivel: z.number().int().min(0).max(1000).optional(), bactivo: z.boolean().optional() })
/** @deprecated Renombrado a `ZEditarRole` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZEditarRol = ZEditarRole;
;

/** Zod de la matriz de un rol. */
export const ZPutMatriz: ZodOf<PutMatrizInput> = z.strictObject({ acciones: z.array(z.strictObject({ clave: ZActionKey, permitido: z.boolean() })).max(2000), reemplazar: z.boolean().optional() })
/** @deprecated Renombrado a `ZPutMatriz` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZPonerMatriz = ZPutMatriz;
;

/** Zod de la asignacion de roles. */
export const ZAssignRoles: ZodOf<AssignRolesInput> = z.strictObject({ iempresa: z.string().trim().max(40).nullish(), roles: z.array(z.union([ZKeyRole, z.string().trim().min(1).max(120)])).max(50) })
/** @deprecated Renombrado a `ZAssignRoles` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZAsignarRoles = ZAssignRoles;
;

/** Zod del alta/edicion de una accion del catalogo. */
export const ZActionInput: ZodOf<ActionInput> = z.strictObject({ clave: ZActionKey, grupo: z.string().trim().regex(/^[a-z][a-z0-9_-]*$/, "El grupo va en minusculas").max(60), descripcion: z.string().max(300).nullish(), orden: z.number().int().min(0).max(10000).optional() });

/** Zod de una accion de la semilla que declara el consumidor. */
export const ZSeedAction: ZodOf<SeedAction> = z.strictObject({ clave: ZActionKey, grupo: z.string().trim().regex(/^[a-z][a-z0-9_-]*$/, "El grupo va en minusculas").max(60), descripcion: z.string().trim().min(1).max(300) });

/** Zod de un rol de la semilla que declara el consumidor (`"*"` = todo el catalogo). */
export const ZRoleSemilla: ZodOf<RoleSemilla> = z.strictObject({ clave: ZKeyRole, nombre: text(120), descripcion: z.string().trim().min(1).max(1000), etiqueta: text(30), nivel: z.number().int().min(0).max(1000), grupo: z.string().trim().min(1).max(60).optional(), permisos: z.union([z.literal("*"), z.array(ZActionKey).max(1000)]) })
/** @deprecated Renombrado a `ZRoleSemilla` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZRolSemilla = ZRoleSemilla;
;

/** Zod de la configuracion del plugin. */
export const ZSeedAssignment: ZodOf<SeedAssignment> = z.strictObject({ iusuario: z.string().trim().min(1).max(120), iempresa: z.string().trim().max(40).nullish(), roles: z.array(z.string().trim().min(1).max(160)).max(50) });
/** Zod de la configuracion del plugin. */
/**
 * Zod de la configuracion del plugin.
 *
 * Sin anotacion `ZodOf<PermisosConfig>`: esa config anida schemas (acciones, roles, accionesExtra, asignaciones) y
 * `ZodOf` solo ensancha el primer nivel; para que casara habria que reescribir los tipos anidados (y el detector
 * `undefined-opcional` prohibe el `| undefined` que lleva la salida de Zod). El tipo sale del Zod, que ya lo declara.
 */
export const ZPermissionsConfig = z.strictObject({ cabeceraEmpresa: z.string().trim().min(1).max(60).optional(), empresaGlobal: z.string().trim().min(1).max(10).optional(), acciones: z.array(ZSeedAction).max(2000).optional(), roles: z.array(ZRoleSemilla).max(500).optional(), accionesExtra: z.array(ZActionInput).max(500).optional(), asignaciones: z.array(ZSeedAssignment).max(5000).optional(), aliases: z.record(z.string(), z.string().trim().min(1).max(120)).optional(), denyByDefault: z.boolean().optional(), admins: z.array(z.string().trim().min(1).max(120)).max(500).optional(), rolAdmin: z.string().trim().min(1).max(60).optional() })
/** @deprecated Renombrado a `ZPermissionsConfig` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZPermisosConfig = ZPermissionsConfig;
;

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_PERMISSIONS: McpPluginDef = {
  entidades: ["roles", "acciones", "rolAccion", "usuariosRoles"],
  acciones: ["listar", "ver"],
  procedimientos: ["mios", "puede", "roles", "createRole", "editarRol", "borrarRol", "matriz", "ponerMatriz", "acciones", "createAction", "rolesUsuario", "asignarRoles"],
  descripciones: {
    mios: "El rol de la sesion y el mapa completo accion -> permitido.",
    puede: "Si la sesion puede una accion concreta.",
    roles: "Los roles del ambito (con su etiqueta y su nivel).",
    createRole: "Crea un rol (de empresa o global) y, si se pide, su matriz.",
    editarRol: "Cambia el nombre, la descripcion, la etiqueta, el nivel o la baja de un rol.",
    borrarRol: "Borra un rol de empresa (los de sistema no se borran).",
    matriz: "La matriz del rol contra todo el catalogo de acciones.",
    ponerMatriz: "Cambia celdas de la matriz de un rol y devuelve la matriz final.",
    acciones: "El catalogo de acciones del sistema.",
    createAction: "Da de alta o edita una accion del catalogo.",
    rolesUsuario: "Los roles asignados a un usuario en la empresa activa.",
    asignarRoles: "Reemplaza los roles de un usuario en la empresa activa.",
  },
}
/** @deprecated Renombrado a `MCP_PERMISSIONS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_PERMISOS = MCP_PERMISSIONS;
;

/** Los renombres de las tablas de este plugin (los nombres viejos): los aplica el router al sembrar (idempotentes). */
export const RENAMES_PERMISSIONS: readonly TableRename[] = [
  { de: "rbac_roles", a: "id_roles" },
  { de: "rbac_acciones", a: "id_acciones" },
  { de: "rbac_matriz", a: "id_matriz" },
  { de: "rbac_usuarios_roles", a: "id_asignaciones" },
]
/** @deprecated Renombrado a `RENAMES_PERMISSIONS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const RENOMBRES_PERMISOS = RENAMES_PERMISSIONS;
;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `ActionRow` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AccionFila = ActionRow;
/** @deprecated Renombrado a `ActionInput` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AccionInput = ActionInput;
/** @deprecated Renombrado a `PermissionDecision` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type DecisionPermission = PermissionDecision;
/** @deprecated Renombrado a `DecisionPermission` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type DecisionPermiso = DecisionPermission;

/** @deprecated Renombrado a `SeedAssignment` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AssignmentSemilla = SeedAssignment;
/** @deprecated Renombrado a `AssignmentSemilla` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AsignacionSemilla = AssignmentSemilla;

/** @deprecated Renombrado a `SeedAction` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ActionSemilla = SeedAction;
/** @deprecated Renombrado a `ActionSemilla` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AccionSemilla = ActionSemilla;

/** @deprecated Renombrado a `ZActionKey` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZKeyAction = ZActionKey
/** @deprecated Renombrado a `ZKeyAction` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZClaveAccion = ZKeyAction;
;
/** @deprecated Renombrado a `ZActionInput` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZAccionInput = ZActionInput;
/** @deprecated Renombrado a `ZSeedAction` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZActionSemilla = ZSeedAction
/** @deprecated Renombrado a `ZActionSemilla` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZAccionSemilla = ZActionSemilla;
;
/** @deprecated Renombrado a `ZSeedAssignment` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZAssignmentSemilla = ZSeedAssignment
/** @deprecated Renombrado a `ZAssignmentSemilla` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZAsignacionSemilla = ZAssignmentSemilla;
;
