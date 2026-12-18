/**
 * SECUENCIAS del motor de navegador: el contador persistente (por secuencia y por ámbito) y el quemado del número.
 *
 * El FORMATO es el del servidor (el módulo común `src/00-common/sequences.ts`): misma base, mismo `pattern`, mismo
 * `mayus`, mismo `start` e `increment`. Lo que cambia es dónde vive el contador: aquí es una fila del almacén, así
 * que sobrevive a una recarga y no se repite un consecutivo aunque la fila se purgue por caducidad.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/navegador.md
 */
import { burnSequence, lastNumberOf } from "@Jeff-Aporta/DER/src/00-common/sequences.ts";
import type { SequenceDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { CtxStorage, Row } from "@Jeff-Aporta/DER/src/02-controllers/browser/schemas.ts";
import { TABLE_SEQUENCES } from "@Jeff-Aporta/DER/src/02-controllers/browser/schemas.ts";

/** El nombre de la secuencia de una columna (el del servidor: `<tabla>_<campo>_seq` si no se nombra). */
function nameSecuencia(table: string, field: string, name?: string): string {
  return name ?? `${table}_${field}_seq`;
}

/** La clave del contador: la de la secuencia global o la de su ámbito (con los valores del ámbito). */
function keyCounter(name: string, scope: string[] | undefined, values: unknown[]): string {
  return scope?.length ? `${name}|${values.map((v) => String(v)).join("|")}` : name;
}

/** El mayor número ya quemado en el ámbito de la fila (leído en la base de la secuencia). */
function maxScope(rows: Row[], scope: string[], field: string, row: Row, base: number): number | null {
  let max: number | null = null;
  for (const f of rows) {
    if (!scope.every((k) => f[k] === row[k])) continue;
    const value = f[field];
    if (value === null || value === undefined) continue;
    const n = typeof value === "number" ? value : lastNumberOf(String(value), base);
    if (!Number.isFinite(n)) continue;
    if (max === null || n > max) max = n;
  }
  return max;
}

/**
 * El siguiente valor de la secuencia de `campo` para `fila`: lo quemado con el formato del servidor y el contador
 * (por secuencia y por ámbito) queda actualizado en el almacén, dentro de la transacción de la operación.
 */
export async function nextSequence(
  ctx: CtxStorage,
  table: string,
  field: string,
  def: SequenceDef & { base: number; as: "number" | "string" },
  row: Row,
): Promise<number | string> {
  const name = nameSecuencia(table, field, def.name);
  const values = (def.scope ?? []).map((k) => row[k]);
  const key = keyCounter(name, def.scope, values);
  const start = def.start ?? 1;
  const increment = def.increment ?? 1;
  const save = await ctx.get(TABLE_SEQUENCES, key);
  const previo = save && typeof save["n"] === "number" ? save["n"] : null;
  let n: number;
  if (def.scope?.length) {
    const rows = await ctx.getAll(table);
    const max = maxScope(rows, def.scope, field, row, def.base);
    n = max === null ? start : max + increment;
    // el contador persistente manda: un consecutivo nunca se repite aunque el ámbito se vacíe
    if (previo !== null && previo + increment > n) n = previo + increment;
  } else {
    n = previo === null ? start : previo + increment;
  }
  await ctx.put(TABLE_SEQUENCES, key, { clave: key, n });
  return burnSequence(def, n);
}
