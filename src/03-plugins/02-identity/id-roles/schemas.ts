/**
 * schemas.ts (plugin de roles) — tipos (uno por línea) y contratos Zod de los roles GLOBALES (del usuario en todo el
 * sistema) y POR APP (usuario ↔ app ↔ rol). Los NOMBRES de los roles los define cada app; DER no quema ninguno. Sólo `zod`.
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/roles.md
 */
import { z } from "zod";
import type { McpPluginDef, SessionInfo, ZodOf } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Nombre de un rol (lo define la app): minúsculas, dígitos, `_`, `-`, `.` y `:`. */
export const ZNameRole = z.string().regex(/^[a-z0-9][a-z0-9_.:-]{0,79}$/, "El rol es un nombre en minúsculas (a-z, 0-9, _ . : -)")
/** @deprecated Renombrado a `ZNameRole` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZNombreRol = ZNameRole;
;
/** Los roles de un usuario: los globales y, por app, los de cada app. */
export type RolesUsuario = { globales: string[]; apps: Record<string, string[]> };
/** Zod de `RolesUsuario` (lo que viaja en la sesión: `sesion.roles` o `sesion.claims.roles`). */
export const ZRolesUsuario: z.ZodType<RolesUsuario> = z.object({ globales: z.array(z.string()), apps: z.record(z.string(), z.array(z.string())) });
/** Una sesión con sus roles (lo que devuelve `conRoles`). */
export type SessionWithRoles = SessionInfo & { roles: RolesUsuario };
/** Fila de un rol global. */
export type RowRoleGlobal = { iusuario: string; rol: string };
/** @deprecated Renombrado a `RowRoleGlobal` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type FilaRolGlobal = RowRoleGlobal;

/** Zod de la fila de un rol global (lee del pojo de la base). */
export const ZRowRoleGlobal: z.ZodType<RowRoleGlobal> = z.object({ iusuario: z.string(), rol: z.string() })
/** @deprecated Renombrado a `ZRowRoleGlobal` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZFilaRolGlobal = ZRowRoleGlobal;
;
/** Fila de un rol en una app. */
export type RowRoleApp = { iusuario: string; iapp: string; rol: string };
/** @deprecated Renombrado a `RowRoleApp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type FilaRolApp = RowRoleApp;

/** Zod de la fila de un rol en una app. */
export const ZRowRoleApp: z.ZodType<RowRoleApp> = z.object({ iusuario: z.string(), iapp: z.string(), rol: z.string() })
/** @deprecated Renombrado a `ZRowRoleApp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZFilaRolApp = ZRowRoleApp;
;
/** Catálogo opcional de roles válidos (si se declara, asignar uno que no está falla). */
export type CatalogRoles = z.infer<typeof ZCatalogRoles>;
/** @deprecated Renombrado a `CatalogRoles` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CatalogoRoles = CatalogRoles;

/** Asignaciones iniciales que siembra `seed()` (idempotente): p. ej. el `root` inicial de la app, desde su config. */
export type SemillaRoles = z.infer<typeof ZSemillaRoles>;
/**
 * Configuración del plugin de roles: catálogo opcional, semilla y `politicas` (acción → requisito de roles). Con
 * `politicas`, id-roles OFRECE la capacidad `permisos`: decide esas acciones (la app sale del ámbito de la capacidad
 * `contexto`) y no opina del resto (decide el siguiente proveedor, p. ej. id-permissions).
 */
export type RolesConfig = { catalogo?: CatalogRoles; semilla?: SemillaRoles; politicas?: Record<string, RequirementRoles>};
/** Requisito de roles de una política: entra quien tenga ALGUNO de los globales o ALGUNO de los de la app. */
export type RequirementRoles = z.infer<typeof ZRequirementRoles>;
/** @deprecated Renombrado a `RequirementRoles` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type RequisitoRoles = RequirementRoles;

/** Política de acceso por roles (misma firma que la política de una vista). */
export type PoliticaRoles = (session: SessionInfo, app: string | null) => boolean;

/** Zod del catálogo opcional de roles válidos (de ahí sale el tipo `CatalogoRoles`). */
const ZCatalogRoles = z.strictObject({ globales: z.array(ZNameRole).optional(), app: z.array(ZNameRole).optional() });
/** Zod de las asignaciones iniciales que siembra `seed()` (de ahí sale el tipo `SemillaRoles`). */
const ZSemillaRoles = z.strictObject({ globales: z.array(z.strictObject({ iusuario: z.string().min(1), rol: ZNameRole })).optional(), apps: z.array(z.strictObject({ iusuario: z.string().min(1), iapp: z.string().min(1), rol: ZNameRole })).optional() });
/** Zod del requisito de roles de una política (de ahí sale el tipo `RequisitoRoles`). */
const ZRequirementRoles = z.strictObject({ globales: z.array(ZNameRole).optional(), app: z.array(ZNameRole).optional() });
/** Zod de `RolesConfig`. */
export const ZRolesConfig: ZodOf<RolesConfig> = z.strictObject({ catalogo: ZCatalogRoles.optional(), semilla: ZSemillaRoles.optional(), politicas: z.record(z.string().min(1), ZRequirementRoles).optional() });

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_ROLES: McpPluginDef = {
  entidades: ["globales", "apps"],
  acciones: ["listar", "ver"],
  procedimientos: ["mios"],
  descripciones: {
    mios: "Los roles globales y por app del usuario de la sesion.",
  },
};

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `SessionWithRoles` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type SessionConRoles = SessionWithRoles;
/** @deprecated Renombrado a `SessionConRoles` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type SesionConRoles = SessionConRoles;

