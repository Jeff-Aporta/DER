/**
 * fns/index.ts (plugin de roles) — la ENTRADA del catálogo de funciones: la LÓGICA pura de los roles (cliente y
 * servidor): leen los roles de la sesión (`sesion.roles`, que pone `conRoles`, o `sesion.claims.roles`, p. ej. de un
 * JWT de bot) y responden `tieneRolGlobal` / `tieneRolEnApp`. Sin base ni red: el server cablea, esta función decide.
 * (Las funciones que leen y escriben la base viven en `fns/catalog.ts` y `fns/assignments.ts`.)
 *
 * ```ts
 * const politica = politicaPorRoles({ globales: ["root"], app: ["admn_main"] });   // los nombres los pone la app
 * politica(sesion, "7");                                                              // root, o admn_main en la app 7
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/roles.md
 */
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ZRolesUsuario } from "../schemas.ts";
import type { PoliticaRoles, RequirementRoles, RolesUsuario } from "../schemas.ts";

/** Roles vacíos (sin sesión o sin roles cargados). */
export function withoutRoles(): RolesUsuario { return { globales: [], apps: {} }; }
/** @deprecated Renombrado a `withoutRoles` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const sinRoles = withoutRoles;


/** Los roles que trae la sesión (validados con Zod); sin sesión o sin roles, vacíos. */
export function rolesOfSession(session: SessionInfo | null | undefined): RolesUsuario {
  if (!session) return withoutRoles();
  const directos = ZRolesUsuario.safeParse(session["roles"]);
  if (directos.success) return directos.data;
  const enClaims = ZRolesUsuario.safeParse(session.claims?.["roles"]);
  if (enClaims.success) return enClaims.data;
  return withoutRoles();
}

/** ¿La sesión tiene el rol GLOBAL `rol`? */
export function tieneRoleGlobal(session: SessionInfo | null | undefined, role: string): boolean { return rolesOfSession(session).globales.includes(role); }
/** @deprecated Renombrado a `tieneRoleGlobal` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const tieneRolGlobal = tieneRoleGlobal;


/** ¿La sesión tiene el rol `rol` EN la app `app`? (un rol en otra app no cuenta) */
export function tieneRoleEnApp(session: SessionInfo | null | undefined, app: string, role: string): boolean { return rolesOfSession(session).apps[app]?.includes(role) ?? false; }
/** @deprecated Renombrado a `tieneRoleEnApp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const tieneRolEnApp = tieneRoleEnApp;


/** Política por roles: entra quien tenga ALGUNO de los globales pedidos o ALGUNO de los de la app (si hay app). */
export function politicaPorRoles(requirement: RequirementRoles): PoliticaRoles {
  const globales = requirement.globales ?? [];
  const ofApp = requirement.app ?? [];
  return (session: SessionInfo, app: string | null): boolean => {
    if (globales.some((role) => tieneRoleGlobal(session, role))) return true;
    if (app === null) return false;
    return ofApp.some((role) => tieneRoleEnApp(session, app, role));
  };
}

/** La sesión del request o 401. */
export function sessionOf(session: SessionInfo | null | undefined): SessionInfo {
  if (!session) throw new HttpError(401, "Requiere autenticación");
  return session;
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `rolesOfSession` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rolesDeSesion = rolesOfSession;
/** @deprecated Renombrado a `sessionOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const sesionDe = sessionOf;
