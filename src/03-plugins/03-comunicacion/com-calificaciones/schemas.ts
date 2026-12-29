/**
 * Tipos, contratos Zod y constantes del plugin de calificaciones: toda entidad puede ser calificada (tiquetes, mensajes,
 * productos…). Un entero de -10 (lo peor) a 10 (lo mejor); 0 es neutro. Con -10 y 10 se cubren el dislike y el like.
 * La PK es (tdespacio, iref, iusuario): un usuario califica una entidad una sola vez.
 *
 * Aquí NO hay lógica: sólo los contratos (los tipos, los Zod y las constantes). La lógica vive en `fns/` y el cableado
 * del servidor en `server.ts`.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/calificaciones.md
 */

import type { McpPluginDef, RefDespacio, RenombreTabla } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ZRefDespacio } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ZValorCalificacion } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";
import type { ValorCalificacion } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";

/** Fila de una calificación. */
export type Calificacion = RefDespacio & { iusuario: string; valor: ValorCalificacion };

/** Datos para calificar (o recalificar) una entidad. */
export type CalificarInput = RefDespacio & { valor: number };

/** Zod de la calificación de una entidad. */
export const ZCalificar = ZRefDespacio.extend({ valor: ZValorCalificacion });

/** Resumen de una entidad: cuántos calificaron, el promedio y la de quien consulta (o null). */
export type ResumenCalificaciones = { total: number; promedio: number | null; mia: number | null };

/** Página de quienes calificaron (no es anónimo). */
export type PaginaCalificadores = { filas: { iusuario: string; valor: number }[]; total: number; page: number; pageSize: number };

/** Petición de página de calificadores (la 1 y 20 por defecto). */
export type OpcionesCalificadores = { page?: number; pageSize?: number };

/** La paginación ya normalizada (page ≥ 1; pageSize entre 1 y 100). */
export type Paginacion = { page: number; pageSize: number };

/** Verbos de servidor de calificaciones (sin HTTP). */
export type VerbosCalificaciones = { calificar(usuario: string, input: CalificarInput): Promise<Calificacion>; resumen(tdespacio: string, irefs: string[], usuario?: string | null): Promise<Record<string, ResumenCalificaciones>>; calificadores(tdespacio: string, iref: string, opciones?: OpcionesCalificadores): Promise<PaginaCalificadores> };

/**
 * El controller de calificaciones que usa la lógica: sólo lo que necesita. El transversal no depende del servidor, así que
 * el contrato se declara aquí (el controller real lo cumple).
 */
export type CtrlCalificaciones = { pojo(content?: unknown): unknown; get(pojo: unknown, ctx?: unknown): Promise<Calificacion | null>; put(pojo: unknown, ctx?: unknown): Promise<Calificacion>; post(pojo: unknown, ctx?: unknown): Promise<Calificacion>; query(q: Record<string, unknown>, ctx?: unknown): Promise<Calificacion[]>; entity: { maxPageSize: number } };

/** Contexto de lectura sin relaciones (las calificaciones no tienen ninguna). */
export const SIN_INCLUDE_CALIFICACIONES: Record<string, unknown> = { include: {} };

/** Tamaño máximo de página de los calificadores. */
export const MAX_PAGINA_CALIFICADORES = 100;

/** Tamaño de página por defecto de los calificadores. */
export const PAGINA_CALIFICADORES_POR_DEFECTO = 20;

/** Cuántas referencias resume una llamada a `resumen` (el tope de la consulta). */
export const MAX_REFS_RESUMEN = 200;

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_CALIFICACIONES: McpPluginDef = {
  entidades: ["calificaciones"],
  acciones: ["listar", "ver", "crear", "editar", "borrar"],
  procedimientos: ["calificar"],
  descripciones: {
    calificar: "Califica (o recalifica) la entidad de la sesion.",
  },
  fichas: {
    calificaciones_crear: { resumen: "Calificar {tdespacio} {iref} con {valor}" },
    calificaciones_editar: { resumen: "Cambiar a {valor} la calificación de {tdespacio} {iref}" },
    calificaciones_borrar: { resumen: "Borrar la calificación de {tdespacio} {iref}", delicada: true },
    calificar: { resumen: "Calificar {tdespacio} {iref} con {valor}" },
  },
};

/** Los renombres de las tablas de este plugin (los nombres viejos): los aplica el router al sembrar (idempotentes). */
export const RENOMBRES_CALIFICACIONES: readonly RenombreTabla[] = [
  { de: "calificaciones_calificaciones", a: "com_calificaciones" },
];
