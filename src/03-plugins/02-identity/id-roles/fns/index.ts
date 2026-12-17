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
import type { PoliticaRoles, RequisitoRoles, RolesUsuario } from "../schemas.ts";

/** Roles vacíos (sin sesión o sin roles cargados). */
export function sinRoles(): RolesUsuario { return { globales: [], apps: {} }; }

/** Los roles que trae la sesión (validados con Zod); sin sesión o sin roles, vacíos. */
export function rolesOfSession(sesion: SessionInfo | null | undefined): RolesUsuario {
  if (!sesion) return sinRoles();
  const directos = ZRolesUsuario.safeParse(sesion["roles"]);
  if (directos.success) return directos.data;
  const enClaims = ZRolesUsuario.safeParse(sesion.claims?.["roles"]);
  if (enClaims.success) return enClaims.data;
  return sinRoles();
}

/** ¿La sesión tiene el rol GLOBAL `rol`? */
export function tieneRolGlobal(sesion: SessionInfo | null | undefined, rol: string): boolean { return rolesOfSession(sesion).globales.includes(rol); }

/** ¿La sesión tiene el rol `rol` EN la app `app`? (un rol en otra app no cuenta) */
export function tieneRolEnApp(sesion: SessionInfo | null | undefined, app: string, rol: string): boolean { return rolesOfSession(sesion).apps[app]?.includes(rol) ?? false; }

/** Política por roles: entra quien tenga ALGUNO de los globales pedidos o ALGUNO de los de la app (si hay app). */
export function politicaPorRoles(requisito: RequisitoRoles): PoliticaRoles {
  const globales = requisito.globales ?? [];
  const deApp = requisito.app ?? [];
  return (sesion: SessionInfo, app: string | null): boolean => {
    if (globales.some((rol) => tieneRolGlobal(sesion, rol))) return true;
    if (app === null) return false;
    return deApp.some((rol) => tieneRolEnApp(sesion, app, rol));
  };
}

/** La sesión del request o 401. */
export function sessionOf(sesion: SessionInfo | null | undefined): SessionInfo {
  if (!sesion) throw new HttpError(401, "Requiere autenticación");
  return sesion;
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `rolesOfSession` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rolesDeSesion = rolesOfSession;
/** @deprecated Renombrado a `sessionOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const sesionDe = sessionOf;
