/**
 * assignments.ts (plugin de roles) — el catálogo del SERVER: los roles de un usuario (globales y por app) y las
 * asignaciones (idempotentes). Sin estado: recibe el plugin armado y escribe en la base.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/roles.md
 */
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ZRowRoleApp, ZRowRoleGlobal } from "../schemas.ts";
import type { RolesUsuario } from "../schemas.ts";
import { validateRole } from "./catalog.ts";

/** Los roles de un usuario, leídos de la base (globales y por app). */
export async function rolesOf(this: ServerPlugin, iusuario: string): Promise<RolesUsuario> {
  const globales = ZRowRoleGlobal.array().parse(await this.controllers["globales"]!.select({ fields: ["iusuario", "rol"], where: { iusuario } }));
  const ofApps = ZRowRoleApp.array().parse(await this.controllers["apps"]!.select({ fields: ["iusuario", "iapp", "rol"], where: { iusuario } }));
  const apps: Record<string, string[]> = {};
  for (const row of ofApps) {
    const list = apps[row.iapp] ?? [];
    list.push(row.rol);
    apps[row.iapp] = list;
  }
  return { globales: globales.map((f) => f.rol), apps };
}

/** Asigna un rol global (idempotente). */
export async function assignGlobal(this: ServerPlugin, iusuario: string, role: string): Promise<void> {
  const valido = validateRole(this, "globales", role);
  const ctrl = this.controllers["globales"]!;
  if (await ctrl.get({ iusuario, rol: valido })) return;
  await ctrl.post({ iusuario, rol: valido, fhcre: new Date() });
}

/** Asigna un rol en una app (idempotente). */
export async function assignEnApp(this: ServerPlugin, iusuario: string, iapp: string, role: string): Promise<void> {
  const valido = validateRole(this, "app", role);
  const ctrl = this.controllers["apps"]!;
  if (await ctrl.get({ iusuario, iapp, rol: valido })) return;
  await ctrl.post({ iusuario, iapp, rol: valido, fhcre: new Date() });
}
