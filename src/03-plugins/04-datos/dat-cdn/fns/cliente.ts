/**
 * fns/cliente.ts (plugin `cdn`) — las operaciones del cliente: la URL pública de un archivo del CDN y la importación de un
 * módulo por esa URL. Sin servidor: el plugin armado las expone como métodos.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/cdn.md
 */
import type { ClientPlugin } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** La URL pública de un archivo del CDN (lo que se importa por URL desde otra app). */
export function urlCdn(this: ClientPlugin, prefijo: string, ruta: string): string {
  const base = String(this.config?.baseUrl ?? "").replace(/\/+$/, "");
  return `${base}/cdn/${encodeURIComponent(prefijo)}/${ruta.split("/").map(encodeURIComponent).join("/")}`;
}

/** Importa dinámicamente un módulo del CDN por URL (Deno): `await cdn.importar("mi-app", "mod.ts")`. */
export function importarCdn(this: ClientPlugin, prefijo: string, ruta: string): Promise<unknown> {
  return import(this["url"](prefijo, ruta));
}
