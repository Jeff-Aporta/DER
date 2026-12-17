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
import type { ControladorServidor } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { ControladorErrores, ErrorReporte } from "../schemas.ts";
import { ESTADO_RESUELTO } from "../schemas.ts";

/** La fila del motor como la ve la lógica (el POJO ya serializado). */
function deFila(f: Record<string, unknown>): ErrorReporte { return f as ErrorReporte; }

/** El controller de la tabla de errores a partir del del servidor: filas tipadas (la lógica no ve POJOs). */
export function errorsController(c: ControladorServidor): ControladorErrores {
  return {
    get: async (pk, ctx) => {
      const f = await c.get(c.pojo(pk), ctx);
      return f ? deFila(f.toJSON()) : null;
    },
    post: async (datos, ctx) => deFila((await c.post(c.pojo(datos), ctx)).toJSON()),
    put: async (datos, ctx) => deFila((await c.put(c.pojo(datos), ctx))?.toJSON() ?? {}),
    delete: async (pk, ctx) => { await c.delete(c.pojo(pk), ctx); },
    deleteList: async (lista, ctx) => { await c.deleteList(lista, ctx); },
    query: async (consulta, ctx) => (await c.query(consulta, ctx)).map((f) => deFila(f.toJSON())),
  };
}

/** La fila abierta con esta huella (si la hay): el fallo se repite y se cuenta, no se multiplica. */
export async function rowByFingerprint(tabla: ControladorErrores, huella: string, ctx?: unknown): Promise<ErrorReporte | null> {
  const filas = await tabla.query({ where: { huella, estado: { ne: ESTADO_RESUELTO } }, orderBy: "fhcre", pageSize: 1 }, ctx);
  return filas[0] ?? null;
}

/** La fila o 404. */
export async function exigeFila(tabla: ControladorErrores, ierror: string, ctx?: unknown): Promise<ErrorReporte> {
  const fila = await tabla.get({ ierror }, ctx);
  if (!fila) throw new NotFoundError(`El error ${ierror} no existe`);
  return fila;
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `errorsController` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const controladorErrores = errorsController;
/** @deprecated Renombrado a `rowByFingerprint` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const filaPorHuella = rowByFingerprint;
