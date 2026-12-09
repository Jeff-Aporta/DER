/**
 * fns/logica.ts (plugin `cdn`) — la LÓGICA del plugin: el prefijo con el que se sirve cada carpeta, la validación de la ruta
 * relativa y el ETag. Sin base de datos ni red: el server cablea y estas funciones deciden.
 *
 * - El prefijo: el que declara la carpeta, o el que dice la regla del consumidor; por defecto, la unión de las DOS
 *   ÚLTIMAS carpetas de la ruta (`a/b/iswc` → `b-iswc`).
 * - La ruta: se valida ANTES de leer (no puede ser absoluta, ni llevar `..`, ni salir de la carpeta).
 * - El ETag: el hash del contenido (sha-256), que es lo que permite el 304 con `If-None-Match`.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/cdn.md
 */
import type { CarpetaCdn } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/schemas.ts";
import { MIME_CDN, TIPOS_MIME } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cdn/schemas.ts";

/**
 * El prefijo por defecto: la unión de las DOS ÚLTIMAS carpetas (`a/b/iswc` → `b-iswc`). El consumidor puede cambiar la
 * regla (`services.prefijo`) o fijar el prefijo de cada carpeta (`carpeta.prefijo`).
 */
export function prefijoPorDefecto(carpeta: CarpetaCdn): string {
  const partes = carpeta.ruta.replace(/\\/g, "/").split("/").filter(Boolean);
  const ultimas = partes.slice(-2);
  return (ultimas.length ? ultimas.join("-") : (carpeta.nombre ?? "cdn")).toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
}

/** El prefijo de una carpeta: el que declara, o el que dice la regla (si no, el de fábrica). */
export function prefijoDe(carpeta: CarpetaCdn, regla?: (carpeta: CarpetaCdn) => string): string {
  if (carpeta.prefijo) return carpeta.prefijo;
  const propio = regla ? regla(carpeta) : "";
  return (propio || prefijoPorDefecto(carpeta)).toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
}

/**
 * La ruta relativa SEGURA dentro de la carpeta: `null` si tries a salir (absoluta, `..`, vacía). Devuelve la ruta ya
 * normalizada (sin `./` ni `//`).
 */
export function rutaSegura(relativa: string): string | null {
  if (!relativa) return null;
  if (relativa.includes("\0")) return null;
  if (relativa.startsWith("/")) return null;
  const partes = relativa.split("/").filter((p) => p !== "" && p !== ".");
  if (!partes.length) return null;
  if (partes.some((p) => p === "..")) return null;
  return partes.join("/");
}

/** El tipo MIME de una ruta (por extensión), o el genérico si no se conoce. */
export function mimeDe(ruta: string): string {
  const punto = ruta.lastIndexOf(".");
  if (punto < 0) return MIME_CDN;
  return TIPOS_MIME[ruta.slice(punto).toLowerCase()] ?? MIME_CDN;
}

/** El hash del contenido (ETag): sha-256 en hexadecimal. */
export async function etagDe(bytes: Uint8Array): Promise<string> {
  const buffer = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** La clave del objeto en el almacén: la ruta de la carpeta (normalizada) más la ruta relativa. */
export function claveDeCdn(rutaCarpeta: string, relativa: string): string {
  return `${rutaCarpeta.replace(/\\/g, "/").replace(/\/+$/, "")}/${relativa}`;
}

/** El mapa de prefijos: prefijo → carpeta. Falla si dos carpetas dan el mismo prefijo. */
export function mapaDeCarpetas(carpetas: CarpetaCdn[], regla?: (carpeta: CarpetaCdn) => string): Map<string, CarpetaCdn> {
  const mapa = new Map<string, CarpetaCdn>();
  for (const carpeta of carpetas) {
    const prefijo = prefijoDe(carpeta, regla);
    if (!prefijo) throw new Error(`La carpeta "${carpeta.ruta}" no tiene prefijo`);
    if (mapa.has(prefijo)) throw new Error(`Dos carpetas con el mismo prefijo de CDN: "${prefijo}" (${mapa.get(prefijo)?.ruta} y ${carpeta.ruta})`);
    mapa.set(prefijo, carpeta);
  }
  return mapa;
}
