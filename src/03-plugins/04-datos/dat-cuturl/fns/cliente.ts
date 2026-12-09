/**
 * fns/cliente.ts (plugin `cuturl`) — las operaciones del cliente: la URL pública del enlace. Sin servidor: el plugin
 * armado las expone como métodos.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/cuturl.md
 */
import type { ClientPlugin } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { urlPublica } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/fns/logica.ts";

/** La URL pública del enlace (`basePublica#u-<tipo>-<codigo>`). */
export function publicaUrl(this: ClientPlugin, codigo: string, basePublica = "", tipo?: string | null): string {
  return urlPublica(basePublica, codigo, tipo);
}
