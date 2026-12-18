/**
 * catalog.ts (plugin de roles) — el catálogo del SERVER: la configuración validada del plugin y la validación del
 * nombre de un rol (si la app declaró catálogo, el rol tiene que estar en él). Sin estado: recibe el plugin armado.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/roles.md
 */
import { ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { ZNameRole, ZRolesConfig } from "../schemas.ts";
import type { RolesConfig } from "../schemas.ts";

/** La configuración validada del plugin. */
export function configOf(p: ServerPlugin): RolesConfig { return validado<RolesConfig>(ZRolesConfig, p.cfg ?? {}); }

/** Valida el nombre del rol y, si la app declaró catálogo, que esté en él. */
export function validateRole(p: ServerPlugin, scope: "globales" | "app", role: string): string {
  const name = ZNameRole.safeParse(role);
  if (!name.success) throw new ValidationError(`Rol inválido: ${role}`);
  const catalog = configOf(p).catalogo?.[scope];
  if (catalog && !catalog.includes(role)) throw new ValidationError(`El rol ${role} no está en el catálogo (${scope}) de la app`);
  return name.data;
}
