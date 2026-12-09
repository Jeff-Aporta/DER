/**
 * catalogo.ts (plugin de roles) — el catálogo del SERVER: la configuración validada del plugin y la validación del
 * nombre de un rol (si la app declaró catálogo, el rol tiene que estar en él). Sin estado: recibe el plugin armado.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/roles.md
 */
import { ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ZNombreRol, ZRolesConfig } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/schemas.ts";
import type { RolesConfig } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/schemas.ts";

/** La configuración validada del plugin. */
export function configDe(p: ServerPlugin): RolesConfig {
  return ZRolesConfig.parse(p.cfg ?? {});
}

/** Valida el nombre del rol y, si la app declaró catálogo, que esté en él. */
export function validarRol(p: ServerPlugin, ambito: "globales" | "app", rol: string): string {
  const nombre = ZNombreRol.safeParse(rol);
  if (!nombre.success) throw new ValidationError(`Rol inválido: ${rol}`);
  const catalogo = configDe(p).catalogo?.[ambito];
  if (catalogo && !catalogo.includes(rol)) throw new ValidationError(`El rol ${rol} no está en el catálogo (${ambito}) de la app`);
  return nombre.data;
}
