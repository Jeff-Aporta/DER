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

import type { McpPluginDef, RefSlow, TableRename } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ZRefSlow } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ZRatingValue } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";
import type { RatingValue } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";

/** Fila de una calificación. */
export type Rating = RefSlow & { iusuario: string; valor: RatingValue };

/** Datos para calificar (o recalificar) una entidad. */
export type RateInput = RefSlow & { valor: number };
/** @deprecated Renombrado a `RateInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CalificarInput = RateInput;


/** Zod de la calificación de una entidad. */
export const ZRate = ZRefSlow.extend({ valor: ZRatingValue })
/** @deprecated Renombrado a `ZRate` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZCalificar = ZRate;
;

/** Resumen de una entidad: cuántos calificaron, el promedio y la de quien consulta (o null). */
export type RatingsSummary = { total: number; promedio: number | null; mia: number | null };

/** Página de quienes calificaron (no es anónimo). */
export type PageRaters = { filas: { iusuario: string; valor: number }[]; total: number; page: number; pageSize: number };
/** @deprecated Renombrado a `PageRaters` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PaginaCalificadores = PageRaters;


/** Petición de página de calificadores (la 1 y 20 por defecto). */
export type RaterOptions = { page?: number; pageSize?: number };

/** La paginación ya normalizada (page ≥ 1; pageSize entre 1 y 100). */
export type Pagination = { page: number; pageSize: number };

/** Verbos de servidor de calificaciones (sin HTTP). */
export type RatingsVerbs = { calificar(usuario: string, input: RateInput): Promise<Rating>; resumen(tdespacio: string, irefs: string[], usuario?: string | null): Promise<Record<string, RatingsSummary>>; calificadores(tdespacio: string, iref: string, options?: RaterOptions): Promise<PageRaters> };

/**
 * El controller de calificaciones que usa la lógica: sólo lo que necesita. El transversal no depende del servidor, así que
 * el contrato se declara aquí (el controller real lo cumple).
 */
export type RatingsController = { pojo(content?: unknown): unknown; get(pojo: unknown, ctx?: unknown): Promise<Rating | null>; put(pojo: unknown, ctx?: unknown): Promise<Rating>; post(pojo: unknown, ctx?: unknown): Promise<Rating>; query(q: Record<string, unknown>, ctx?: unknown): Promise<Rating[]>; entity: { maxPageSize: number } };

/** Contexto de lectura sin relaciones (las calificaciones no tienen ninguna). */
export const WITHOUT_INCLUDE_RATINGS: Record<string, unknown> = { include: {} }
/** @deprecated Renombrado a `WITHOUT_INCLUDE_RATINGS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const SIN_INCLUDE_CALIFICACIONES = WITHOUT_INCLUDE_RATINGS;
;

/** Tamaño máximo de página de los calificadores. */
export const MAX_PAGE_RATERS = 100
/** @deprecated Renombrado a `MAX_PAGE_RATERS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MAX_PAGINA_CALIFICADORES = MAX_PAGE_RATERS;
;

/** Tamaño de página por defecto de los calificadores. */
export const PAGE_RATERS_POR_DEFAULT = 20
/** @deprecated Renombrado a `PAGE_RATERS_POR_DEFAULT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const PAGINA_CALIFICADORES_POR_DEFECTO = PAGE_RATERS_POR_DEFAULT;
;

/** Cuántas referencias resume una llamada a `resumen` (el tope de la consulta). */
export const MAX_REFS_SUMMARY = 200
/** @deprecated Renombrado a `MAX_REFS_SUMMARY` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MAX_REFS_RESUMEN = MAX_REFS_SUMMARY;
;

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_RATINGS: McpPluginDef = {
  entidades: ["calificaciones"],
  acciones: ["listar", "ver", "crear", "editar", "borrar"],
  procedimientos: ["calificar"],
  descripciones: {
    calificar: "Califica (o recalifica) la entidad de la sesion.",
  },
}
/** @deprecated Renombrado a `MCP_RATINGS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_CALIFICACIONES = MCP_RATINGS;
;

/** Los renombres de las tablas de este plugin (los nombres viejos): los aplica el router al sembrar (idempotentes). */
export const RENAMES_RATINGS: readonly TableRename[] = [
  { de: "calificaciones_calificaciones", a: "com_calificaciones" },
]
/** @deprecated Renombrado a `RENAMES_RATINGS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const RENOMBRES_CALIFICACIONES = RENAMES_RATINGS;
;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `Rating` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Calificacion = Rating;
/** @deprecated Renombrado a `RatingsSummary` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type SummaryRatings = RatingsSummary;
/** @deprecated Renombrado a `SummaryRatings` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ResumenCalificaciones = SummaryRatings;

/** @deprecated Renombrado a `RaterOptions` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type OptionsRaters = RaterOptions;
/** @deprecated Renombrado a `OptionsRaters` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type OpcionesCalificadores = OptionsRaters;

/** @deprecated Renombrado a `Pagination` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Paginacion = Pagination;
/** @deprecated Renombrado a `RatingsVerbs` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VerbsRatings = RatingsVerbs;
/** @deprecated Renombrado a `VerbsRatings` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VerbosCalificaciones = VerbsRatings;

/** @deprecated Renombrado a `RatingsController` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CtrlRatings = RatingsController;
/** @deprecated Renombrado a `CtrlRatings` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CtrlCalificaciones = CtrlRatings;

