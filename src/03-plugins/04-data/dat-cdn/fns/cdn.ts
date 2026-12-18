/**
 * Catálogo de funciones (plugin `cdn`) — la LÓGICA del plugin: el prefijo con el que se sirve cada carpeta, la validación
 * de la ruta relativa y el ETag. Sin base de datos ni red: el server cablea y estas funciones deciden.
 *
 * - El prefijo: el que declara la carpeta, o el que dice la regla del consumidor; por defecto, la unión de las DOS
 *   ÚLTIMAS carpetas de la ruta (`a/b/iswc` → `b-iswc`).
 * - La ruta: se valida ANTES de leer (no puede ser absoluta, ni llevar `..`, ni salir de la carpeta).
 * - El ETag: el hash del contenido (sha-256), que es lo que permite el 304 con `If-None-Match`.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/cdn.md
 */
import type { FolderCdn } from "../schemas.ts";
import { TIPOS_MIME } from "../schemas.ts";

/**
 * El prefijo por defecto: la unión de las DOS ÚLTIMAS carpetas (`a/b/iswc` → `b-iswc`). El consumidor puede cambiar la
 * regla (`services.prefijo`) o fijar el prefijo de cada carpeta (`carpeta.prefijo`).
 */
export function prefixPorDefault(folder: FolderCdn): string {
  const parts = folder.ruta.replace(/\\/g, "/").split("/").filter(Boolean);
  const ultimas = parts.slice(-2);
  return (ultimas.length ? ultimas.join("-") : (folder.nombre ?? "cdn")).toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
}
/** @deprecated Renombrado a `prefixPorDefault` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const prefijoPorDefecto = prefixPorDefault;


/** El prefijo de una carpeta: el que declara, o el que dice la regla (si no, el de fábrica). */
export function prefixOf(carpeta: FolderCdn, rule?: (carpeta: FolderCdn) => string): string {
  if (carpeta.prefijo) return carpeta.prefijo;
  const own = rule ? rule(carpeta) : "";
  return (own || prefixPorDefault(carpeta)).toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
}
/** @deprecated Renombrado a `prefixOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const prefijoDe = prefixOf;


/**
 * La ruta relativa SEGURA dentro de la carpeta: `null` si tries a salir (absoluta, `..`, vacía). Devuelve la ruta ya
 * normalizada (sin `./` ni `//`).
 */
export function routeSecure(relativa: string): string | null {
  if (!relativa) return null;
  if (relativa.includes("\0")) return null;
  if (relativa.startsWith("/")) return null;
  const parts = relativa.split("/").filter((p) => p !== "" && p !== ".");
  if (!parts.length) return null;
  if (parts.some((p) => p === "..")) return null;
  return parts.join("/");
}
/** @deprecated Renombrado a `routeSecure` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rutaSegura = routeSecure;


/** El tipo MIME de una ruta (por extensión), o el genérico si no se conoce. */
export function mimeOf(route: string): string {
  const point = route.lastIndexOf(".");
  if (point < 0) return "application/octet-stream";
  return TIPOS_MIME[route.slice(point).toLowerCase()] ?? "application/octet-stream";
}
/** @deprecated Renombrado a `mimeOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const mimeDe = mimeOf;


/** El hash del contenido (ETag): sha-256 en hexadecimal. */
export async function etagOf(bytes: Uint8Array): Promise<string> {
  const buffer = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
/** @deprecated Renombrado a `etagOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const etagDe = etagOf;


/** El mapa de prefijos: prefijo → carpeta. Falla si dos carpetas dan el mismo prefijo. */
export function mapOfFolders(folders: FolderCdn[], rule?: (carpeta: FolderCdn) => string): Map<string, FolderCdn> {
  const map = new Map<string, FolderCdn>();
  for (const carpeta of folders) {
    const prefix = prefixOf(carpeta, rule);
    if (!prefix) throw new Error(`La carpeta "${carpeta.ruta}" no tiene prefijo`);
    if (map.has(prefix)) throw new Error(`Dos carpetas con el mismo prefijo de CDN: "${prefix}" (${map.get(prefix)?.ruta} y ${carpeta.ruta})`);
    map.set(prefix, carpeta);
  }
  return map;
}
/** @deprecated Renombrado a `mapOfFolders` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const mapaDeCarpetas = mapOfFolders;

