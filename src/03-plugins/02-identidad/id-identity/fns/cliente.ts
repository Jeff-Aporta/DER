/**
 * fns/cliente.ts (plugin de identidad) — el PUENTE con el cliente: olvida el token y la sesión singleton del registro
 * al cerrar la sesión (logout y logout/all). El `index.ts` sólo cablea: llama a aquí.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/identity.md
 */
import type { ClientPlugin } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";

/** Olvida el token del cliente y la sesión singleton del registro. */
export function cerrarSesion(plugin: ClientPlugin): void {
  plugin.setToken(null);
  registry.session = null;
}
