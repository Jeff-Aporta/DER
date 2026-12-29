/**
 * Utilidades pequeñas que se escriben UNA vez: las usan el núcleo, los plugins y las apps (así ningún plugin importa de otro).
 * Sin dependencias: corren en el navegador, en Deno y en Workers.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/objetos.md
 */

/** Compara dos textos en TIEMPO CONSTANTE (firmas, claves, códigos): el tiempo no dice en qué carácter difieren. */
export function sameSignature(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Un objeto JSON de un valor cualquiera (vacío si no es un objeto). */
export function objectOf(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

/** Quita las claves vacías (una query `?x=undefined` rompería el filtro) y vuelve texto el resto; `undefined` si no queda ninguna. */
export function cleanQuery(q: object | undefined): Record<string, string> | undefined {
  if (!q) return undefined;
  const e = Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== "");
  return e.length ? Object.fromEntries(e.map(([k, v]) => [k, String(v)])) : undefined;
}

/** Coseno de dos vectores, unitarios o no; 0 si alguno viene vacío, es el vector cero o no miden lo mismo. */
export function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}
