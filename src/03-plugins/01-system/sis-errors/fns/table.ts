/**
 * fns/table.ts (plugin `errores`) — el controller de la tabla de errores como lo ve la lógica.
 *
 * Es un contrato propio (no el del servidor): así la lógica no ve POJOs ni relaciones y el mismo cálculo sirve para
 * cualquier motor. El server se lo pasa ya armado.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import { NotFoundError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ControllerServer } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { ControllerErrors, ErrorReport } from "../schemas.ts";
import { STATE_RESOLVED } from "../schemas.ts";

/** La fila del motor como la ve la lógica (el POJO ya serializado). */
function ofRow(f: Record<string, unknown>): ErrorReport { return f as ErrorReport; }

/** El controller de la tabla de errores a partir del del servidor: filas tipadas (la lógica no ve POJOs). */
export function errorsController(c: ControllerServer): ControllerErrors {
  return {
    get: async (pk, ctx) => {
      const f = await c.get(c.pojo(pk), ctx);
      return f ? ofRow(f.toJSON()) : null;
    },
    post: async (data, ctx) => ofRow((await c.post(c.pojo(data), ctx)).toJSON()),
    put: async (data, ctx) => ofRow((await c.put(c.pojo(data), ctx))?.toJSON() ?? {}),
    delete: async (pk, ctx) => { await c.delete(c.pojo(pk), ctx); },
    deleteList: async (list, ctx) => { await c.deleteList(list, ctx); },
    query: async (query, ctx) => (await c.query(query, ctx)).map((f) => ofRow(f.toJSON())),
  };
}

/** La fila abierta con esta huella (si la hay): el fallo se repite y se cuenta, no se multiplica. */
export async function rowByFingerprint(table: ControllerErrors, huella: string, ctx?: unknown): Promise<ErrorReport | null> {
  const rows = await table.query({ where: { huella, estado: { ne: STATE_RESOLVED } }, orderBy: "fhcre", pageSize: 1 }, ctx);
  return rows[0] ?? null;
}

/** La fila o 404. */
export async function requiresRow(table: ControllerErrors, ierror: string, ctx?: unknown): Promise<ErrorReport> {
  const row = await table.get({ ierror }, ctx);
  if (!row) throw new NotFoundError(`El error ${ierror} no existe`);
  return row;
}
/** @deprecated Renombrado a `requiresRow` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const exigeFila = requiresRow;


/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `errorsController` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const controllerErrors = errorsController
/** @deprecated Renombrado a `controllerErrors` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const controladorErrores = controllerErrors;
;
/** @deprecated Renombrado a `rowByFingerprint` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rowPorHuella = rowByFingerprint
/** @deprecated Renombrado a `rowPorHuella` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const filaPorHuella = rowPorHuella;
;
