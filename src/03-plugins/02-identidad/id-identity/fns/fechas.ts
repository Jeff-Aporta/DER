/**
 * fns/fechas.ts (plugin de identidad) — el TIEMPO: la marca de un datetime del motor (Date, ISO o epoch) y su ISO.
 * Sin base ni red: sólo formato.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/identity.md
 */

/** Marca de tiempo de un valor datetime del motor (Date, ISO o epoch). */
export function marcaDeTiempo(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  if (typeof value === "string") return new Date(value).getTime();
  return 0;
}

/** ISO de un datetime del motor, o `null`. */
export function isoDe(value: unknown): string | null {
  const t = marcaDeTiempo(value);
  return t > 0 ? new Date(t).toISOString() : null;
}
