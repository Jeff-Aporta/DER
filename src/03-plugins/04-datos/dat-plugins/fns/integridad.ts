/**
 * Catálogo (plugin `plugins`) — la INTEGRIDAD: el hash del contenido de un plugin (sha-256, en hexadecimal) y la
 * comprobación de que el contenido que llega es EXACTAMENTE el que dice el manifiesto.
 *
 * El hash se verifica ANTES de cargar nada: si el contenido no coincide, el plugin no se admite (y no se registra).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */

/** El hash del contenido (sha-256, en hexadecimal): el mismo que el manifiesto declara. */
export async function hashDe(contenido: string): Promise<string> {
  const bytes = new TextEncoder().encode(contenido);
  const buffer = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** ¿El contenido coincide con el hash que declara el manifiesto? */
export async function coincideHash(contenido: string, hash: string): Promise<boolean> {
  const calculado = await hashDe(contenido);
  return calculado === hash.trim().toLowerCase();
}
