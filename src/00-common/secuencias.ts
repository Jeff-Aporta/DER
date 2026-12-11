/**
 * SECUENCIAS: la definición normalizada de la secuencia de una columna y el formato del número quemado
 * (base 2..36, `pattern`, `mayus`).
 *
 * Es el MÓDULO COMÚN: lo usan el server (los motores SQL, con `CREATE SEQUENCE` o la tabla `_sequences`) y el motor
 * del navegador (IndexedDB). Así el formato base 36 tiene UNA sola implementación: el navegador y el servidor queman
 * el mismo número.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/objetos.md
 */
import type { ColumnDef, SequenceDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Los tipos de columna que guardan un número (una secuencia numérica exige uno de estos). */
const NUMERIC = new Set(["int", "bigint", "float", "decimal"]);
/** Los tipos de columna que guardan texto (una secuencia quemada en texto exige uno de estos). */
const TEXT = new Set(["string", "text"]);

/** Definición normalizada de la secuencia de una columna (`null` si no tiene): base 2..36 (default 10) y `as` resuelto según el tipo. */
export function sequenceOf(name: string, c: ColumnDef): (SequenceDef & { base: number; as: "number" | "string" }) | null {
  if (c.b36) return { base: 36, as: "string" };
  if (c.sequence === undefined) return null;
  const def = c.sequence === true ? {} : c.sequence;
  const base = def.base ?? 10;
  if (!Number.isInteger(base) || base < 2 || base > 36) throw new Error(`"${name}": la base de la secuencia debe ser un entero entre 2 y 36`);
  const as = def.as ?? (NUMERIC.has(c.type) ? "number" : "string");
  if (as === "number" && !NUMERIC.has(c.type)) throw new Error(`"${name}": una secuencia numérica exige una columna numérica`);
  if (as === "string" && !TEXT.has(c.type)) throw new Error(`"${name}": una secuencia en texto exige una columna string/text`);
  if (base !== 10 && as !== "string") throw new Error(`"${name}": una secuencia en base ${base} debe quemarse como texto (as: "string" en columna string)`);
  return { ...def, base, as };
}

/** `"FAC-{n:5}"` → `FAC-00042`; `"{n}"` → `42`. `n` ya viene quemado en la base de la secuencia. */
export function formatSequence(pattern: string, n: string): string {
  return pattern.replace(/\{n(?::(\d+))?\}/g, (_m, w: string | undefined) => (w ? n.padStart(Number(w), "0") : n));
}

/** Quema el número de una secuencia: en su base (`as: "number"` lo deja numérico), en mayúsculas si `mayus` y con el `pattern` si lo tiene. */
export function burnSequence(def: SequenceDef & { base: number; as: "number" | "string" }, n: number): number | string {
  if (def.as === "number") return n;
  const text = n.toString(def.base);
  const quemado = def.mayus ? text.toUpperCase() : text;
  return def.pattern ? formatSequence(def.pattern, quemado) : quemado;
}

/** El número de un valor quemado: el último tramo alfanumérico (el que deja el patrón al final), leído en la base de la secuencia. */
export function lastNumberOf(value: string, base: number): number {
  return parseInt(/([0-9a-z]+)$/i.exec(value)?.[1] ?? "", base);
}
