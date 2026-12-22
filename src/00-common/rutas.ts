/**
 * RUTAS SEGURAS (lo transversal): comprobar que una ruta RELATIVA no sale de la carpeta que la sirve.
 *
 * Es UNA sola regla para todo el ecosistema: si algo expone una carpeta (el CDN, los plugins privados), la ruta que
 * se pide dentro de ella no puede ser absoluta, ni llevar `..`, ni llevar un `\0` (el "path traversal"). Aquí vive la
 * regla UNA vez, para que el CDN y el registro de plugins no puedan divergir.
 *
 * ```ts
 * rutaSegura("js/app.js");   // "js/app.js"
 * rutaSegura("../secreto");  // null (intenta salir)
 * rutaSegura("/etc/passwd"); // null (es absoluta)
 * ```
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/objetos.md
 */

/**
 * La ruta relativa SEGURA dentro de la carpeta: `null` si intenta salir (absoluta, `..`, vacía). Devuelve la ruta ya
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
