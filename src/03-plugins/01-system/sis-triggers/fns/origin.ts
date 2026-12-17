/**
 * fns/origin.ts (plugin `disparadores`) — la lectura de los registros NUEVOS de la entidad ORIGEN.
 *
 * La entidad se busca en el registro global de controllers: vale la de cualquier plugin (y la de otra base). El
 * disparador sólo nombra la entidad (su plural) y su filtro; de lo nuevo se encarga el CURSOR (el `ultimo_id`).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/disparadores.md
 */
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import { findController } from "@Jeff-Aporta/DER/src/02-controllers/server/database.ts";
import type { CursorDisparador, FiltroDisparador } from "../schemas.ts";
import { nuevosDesde } from "./index.ts";

/** El controller de la entidad origen (o `undefined` si no hay ninguna entidad con ese plural). */
export function controllerDe(entidad: string): ServerController<any> | undefined {
  return findController(entidad);
}

/** La columna de la llave primaria de la entidad (la que ordena lo nuevo). */
export function idColumnOf(c: ServerController<any>): string { return c.entity.meta.pks[0] ?? "id"; }

/** Los registros nuevos de la entidad: los que van después del cursor, en orden de llegada. */
export async function nuevosDe(c: ServerController<any>, filtro: FiltroDisparador, cursor: CursorDisparador | null, limite: number): Promise<Record<string, unknown>[]> {
  const col = idColumnOf(c);
  const where: Record<string, unknown> = { ...filtro };
  const ultimo = cursor?.ultimo_id;
  if (ultimo) where[col] = { gt: valorDe(c, col, ultimo) };
  const filas = await c.query({ where, orderBy: { field: col, dir: "asc" }, pageSize: limite });
  const planas = filas.map((f) => f.toJSON() as Record<string, unknown>);
  return nuevosDesde(planas, cursor, col, { b36: c.b36Field() === col });
}

/** El último id que hay en la entidad (el punto de partida cuando se arma un disparador). */
export async function ultimoIdDe(c: ServerController<any>, col: string): Promise<string | null> {
  const filas = await c.query({ orderBy: { field: col, dir: "desc" }, pageSize: 1 });
  const f = filas[0];
  if (!f) return null;
  const v = f.toJSON()[col];
  return v === undefined || v === null ? null : String(v);
}

/** El valor del cursor con el tipo de su columna (numérico si la columna es numérica). */
function valorDe(c: ServerController<any>, col: string, valor: string): string | number {
  const tipo = c.entity.meta.column(col).type;
  if (tipo === "int" || tipo === "bigint" || tipo === "float" || tipo === "decimal") return Number(valor);
  return valor;
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `idColumnOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const columnaIdDe = idColumnOf;
