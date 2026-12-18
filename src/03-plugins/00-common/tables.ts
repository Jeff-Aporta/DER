/**
 * Utilidades de tablas para plugins (CRM, atención…): filas planas, lectura/escritura por llave, ids ordenables por llegada y la
 * resolución de la empresa activa de una petición. Sin estado: todo recibe el plugin armado.
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ZodOf } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { zodMessage } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { randomId } from "./crypto.ts";

/**
 * Valida con un Zod y lanza 400 con el detalle.
 *
 * El schema se declara como `ZodOf<T>`: la SALIDA de Zod lleva `undefined` en las props opcionales (así las produce
 * `.optional()`) y, con `exactOptionalPropertyTypes`, hay que decirlo. El tipo que sale es `T` (el del repo).
 */
export function validado<T>(zod: ZodOf<T>, v: unknown): T {
  const r = zod.safeParse(v);
  if (!r.success) throw new ValidationError(zodMessage(r.error));
  return r.data as T;
}

/** Fila plana de un pojo (o lo que ya sea plano). */
export const row = (p: unknown): Record<string, unknown> => (p && typeof p === "object" && "toJSON" in p && typeof (p as { toJSON: unknown }).toJSON === "function" ? (p as { toJSON(): Record<string, unknown> }).toJSON() : (p as Record<string, unknown>))
/** @deprecated Renombrado a `row` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const fila = row;
;

/** Controller de una entidad del plugin. */
export const ctrl = (plugin: ServerPlugin, name: string) => plugin.controllers[name]!;

/** Milisegundos de una fecha (texto ISO o Date, según el motor). */
export function ms(v: unknown): number {
  if (v instanceof Date) return v.getTime();
  return Date.parse(String(v));
}

/** Fecha de ahora en ISO (las columnas `datetime` se guardan así en todos los motores). */
export const ahora = (): string => new Date().toISOString();

/** Fecha en ISO desde lo que devuelva el motor (texto o Date). */
export const isoOf = (v: unknown): string => (v == null ? "" : new Date(ms(v)).toISOString())
/** @deprecated Renombrado a `isoOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const isoDe = isoOf;
;

/** Id ordenable por llegada (base 36 del reloj + azar): el historial se ordena por id sin empates. */
export const idNew = (): string => `${Date.now().toString(36).padStart(9, "0")}${randomId(6)}`
/** @deprecated Renombrado a `idNew` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const idNuevo = idNew;
;

/** Un registro por llave primaria, como fila plana (o null). */
export async function porPk<T>(plugin: ServerPlugin, entity: string, pk: Record<string, unknown>): Promise<T | null> {
  const c = ctrl(plugin, entity);
  const p = await c.get(c.pojo(pk), { include: {} } as never);
  return p ? (row(p) as T) : null;
}

/** Inserta o cambia por llave (mezcla con lo que había) y devuelve la fila final. */
export async function save<T>(plugin: ServerPlugin, entity: string, pk: Record<string, unknown>, data: Record<string, unknown>): Promise<T> {
  const c = ctrl(plugin, entity);
  const previa = await porPk<Record<string, unknown>>(plugin, entity, pk);
  const final = { ...(previa ?? {}), ...data, ...pk };
  if (previa) await c.put(c.pojo(final));
  else await c.post(c.pojo(final));
  return final as T;
}
/** @deprecated Renombrado a `save` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const guardar = save;


/** Filas de una entidad que cumplen `where`, como filas planas. */
export async function rows<T>(plugin: ServerPlugin, entity: string, query: Record<string, unknown>): Promise<T[]> {
  return (await ctrl(plugin, entity).query(query as never)).map(row) as T[];
}
/** @deprecated Renombrado a `rows` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const filas = rows;


/** Texto acotado y sin espacios en los bordes (null si queda vacío). */
export function bounded(v: unknown, max: number): string | null {
  const t = typeof v === "string" ? v.trim().slice(0, max) : "";
  return t || null;
}
/** @deprecated Renombrado a `bounded` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const acotado = bounded;


/** Copia de `obj` sin las claves `undefined` (para mezclar cambios parciales). */
export function withoutUndefined(obj: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
}
/** @deprecated Renombrado a `withoutUndefined` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const sinIndefinidos = withoutUndefined;

