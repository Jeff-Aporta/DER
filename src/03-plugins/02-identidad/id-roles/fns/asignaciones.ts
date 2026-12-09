/**
 * asignaciones.ts (plugin de roles) — el catálogo del SERVER: los roles de un usuario (globales y por app) y las
 * asignaciones (idempotentes). Sin estado: recibe el plugin armado y escribe en la base.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/roles.md
 */
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ZFilaRolApp, ZFilaRolGlobal } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/schemas.ts";
import type { RolesUsuario } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/schemas.ts";
import { validarRol } from "@Jeff-Aporta/DER/src/03-plugins/02-identidad/id-roles/fns/catalogo.ts";

/** Los roles de un usuario, leídos de la base (globales y por app). */
export async function rolesDe(this: ServerPlugin, iusuario: string): Promise<RolesUsuario> {
  const globales = ZFilaRolGlobal.array().parse(await this.controllers["globales"]!.select({ fields: ["iusuario", "rol"], where: { iusuario } }));
  const deApps = ZFilaRolApp.array().parse(await this.controllers["apps"]!.select({ fields: ["iusuario", "iapp", "rol"], where: { iusuario } }));
  const apps: Record<string, string[]> = {};
  for (const fila of deApps) {
    const lista = apps[fila.iapp] ?? [];
    lista.push(fila.rol);
    apps[fila.iapp] = lista;
  }
  return { globales: globales.map((f) => f.rol), apps };
}

/** Asigna un rol global (idempotente). */
export async function asignarGlobal(this: ServerPlugin, iusuario: string, rol: string): Promise<void> {
  const valido = validarRol(this, "globales", rol);
  const ctrl = this.controllers["globales"]!;
  if (await ctrl.get({ iusuario, rol: valido })) return;
  await ctrl.post({ iusuario, rol: valido, fhcre: new Date() });
}

/** Asigna un rol en una app (idempotente). */
export async function asignarEnApp(this: ServerPlugin, iusuario: string, iapp: string, rol: string): Promise<void> {
  const valido = validarRol(this, "app", rol);
  const ctrl = this.controllers["apps"]!;
  if (await ctrl.get({ iusuario, iapp, rol: valido })) return;
  await ctrl.post({ iusuario, iapp, rol: valido, fhcre: new Date() });
}
