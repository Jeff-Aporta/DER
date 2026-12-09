/**
 * Catálogo del lado servidor (plugin `cdn`): la configuración con sus defaults y los servicios opcionales del
 * consumidor (el almacén y la regla de prefijo). El server cablea y aquí queda la lógica.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/cdn.md
 */
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { ConfigCdn, ServiciosCdn } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/schemas.ts";

/** Configuración con los defaults aplicados. */
export function cfg(p: ServerPlugin): ConfigCdn { return (p.cfg ?? {}) as ConfigCdn; }

/** Los servicios opcionales del consumidor. */
export function servicios(p: ServerPlugin): ServiciosCdn { return (p.services ?? {}) as ServiciosCdn; }
