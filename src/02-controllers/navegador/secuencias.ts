/**
 * SECUENCIAS del motor de navegador: el contador persistente (por secuencia y por ámbito) y el quemado del número.
 *
 * El FORMATO es el del servidor (el módulo común `src/00-common/secuencias.ts`): misma base, mismo `pattern`, mismo
 * `mayus`, mismo `start` e `increment`. Lo que cambia es dónde vive el contador: aquí es una fila del almacén, así
 * que sobrevive a una recarga y no se repite un consecutivo aunque la fila se purgue por caducidad.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/navegador.md
 */
import { burnSequence, lastNumberOf } from "@Jeff-Aporta/DER/src/00-common/secuencias.ts";
import type { SequenceDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { CtxAlmacen, Fila } from "@Jeff-Aporta/DER/src/02-controllers/navegador/schemas.ts";
import { TABLA_SECUENCIAS } from "@Jeff-Aporta/DER/src/02-controllers/navegador/schemas.ts";

/** El nombre de la secuencia de una columna (el del servidor: `<tabla>_<campo>_seq` si no se nombra). */
export function nombreSecuencia(tabla: string, campo: string, nombre?: string): string {
  return nombre ?? `${tabla}_${campo}_seq`;
}

/** La clave del contador: la de la secuencia global o la de su ámbito (con los valores del ámbito). */
export function claveContador(nombre: string, scope: string[] | undefined, valores: unknown[]): string {
  return scope?.length ? `${nombre}|${valores.map((v) => String(v)).join("|")}` : nombre;
}

/** El mayor número ya quemado en el ámbito de la fila (leído en la base de la secuencia). */
export function maximoAmbito(filas: Fila[], scope: string[], campo: string, fila: Fila, base: number): number | null {
  let max: number | null = null;
  for (const f of filas) {
    if (!scope.every((k) => f[k] === fila[k])) continue;
    const valor = f[campo];
    if (valor === null || valor === undefined) continue;
    const n = typeof valor === "number" ? valor : lastNumberOf(String(valor), base);
    if (!Number.isFinite(n)) continue;
    if (max === null || n > max) max = n;
  }
  return max;
}

/**
 * El siguiente valor de la secuencia de `campo` para `fila`: lo quemado con el formato del servidor y el contador
 * (por secuencia y por ámbito) queda actualizado en el almacén, dentro de la transacción de la operación.
 */
export async function siguienteSecuencia(
  ctx: CtxAlmacen,
  tabla: string,
  campo: string,
  def: SequenceDef & { base: number; as: "number" | "string" },
  fila: Fila,
): Promise<number | string> {
  const nombre = nombreSecuencia(tabla, campo, def.name);
  const valores = (def.scope ?? []).map((k) => fila[k]);
  const clave = claveContador(nombre, def.scope, valores);
  const start = def.start ?? 1;
  const increment = def.increment ?? 1;
  const guardado = await ctx.get(TABLA_SECUENCIAS, clave);
  const previo = guardado && typeof guardado["n"] === "number" ? guardado["n"] : null;
  let n: number;
  if (def.scope?.length) {
    const filas = await ctx.getAll(tabla);
    const max = maximoAmbito(filas, def.scope, campo, fila, def.base);
    n = max === null ? start : max + increment;
    // el contador persistente manda: un consecutivo nunca se repite aunque el ámbito se vacíe
    if (previo !== null && previo + increment > n) n = previo + increment;
  } else {
    n = previo === null ? start : previo + increment;
  }
  await ctx.put(TABLA_SECUENCIAS, clave, { clave, n });
  return burnSequence(def, n);
}
