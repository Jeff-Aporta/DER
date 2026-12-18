/**
 * fns/logic.ts (plugin de calificaciones) — la LÓGICA: las operaciones de negocio (`calificar`, `resumen`, `calificadores`) y las
 * funciones puras (la paginación, el resumen por referencia y la media). Sin estado: cada función recibe lo que necesita
 * (el controller de calificaciones), así que el mismo código sirve en el servidor y en cualquier prueba.
 *
 * - Quien califica es el usuario que se le pasa: la fila guarda su `iusuario` (nadie califica en nombre de otro).
 * - No hay borrado: una calificación se cambia (hasta 0, que es neutro) pero nunca se elimina.
 *
 * ```ts
 * const calificada = await calificar(ctrl, "ana", { tdespacio: "tks", iref: "42", valor: 8 });
 * const resumen = await resumen(ctrl, "tks", ["42"], "ana");
 * ```
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/calificaciones.md
 */
import { ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { Rating, RateInput, RatingsController, RaterOptions, PageRaters, Pagination, RatingsSummary } from "../schemas.ts";
import { MAX_PAGE_RATERS, MAX_REFS_SUMMARY, PAGE_RATERS_POR_DEFAULT, WITHOUT_INCLUDE_RATINGS } from "../schemas.ts";

/** Normaliza la paginación: `page` desde 1 y `pageSize` entre 1 y 100 (20 por defecto). */
export function pageRaters(o: RaterOptions): Pagination {
  const page = Math.max(1, Math.trunc(Number(o.page ?? 1)) || 1);
  const pageSize = Math.min(MAX_PAGE_RATERS, Math.max(1, Math.trunc(Number(o.pageSize ?? PAGE_RATERS_POR_DEFAULT)) || PAGE_RATERS_POR_DEFAULT));
  return { page, pageSize };
}
/** @deprecated Renombrado a `pageRaters` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const paginaCalificadores = pageRaters;


/** La media de unos valores (a un decimal; `null` si no hay valores). */
export function ratingsAverage(values: number[]): number | null {
  if (!values.length) return null;
  const suma = values.reduce((a, b) => a + b, 0);
  return Math.round((suma / values.length) * 10) / 10;
}

/** El resumen de las calificaciones por referencia: cuántos calificaron, el promedio y la de quien consulta. */
export function ratingsSummaryOf(rows: Rating[], irefs: string[], usuario: string | null): Record<string, RatingsSummary> {
  const out: Record<string, RatingsSummary> = {};
  const values: Record<string, number[]> = {};
  for (const r of irefs) {
    out[r] = { total: 0, promedio: null, mia: null };
    values[r] = [];
  }
  for (const f of rows) {
    const r = out[f.iref] ??= { total: 0, promedio: null, mia: null };
    r.total++;
    (values[f.iref] ??= []).push(Number(f.valor));
    if (usuario && f.iusuario === usuario) r.mia = Number(f.valor);
  }
  for (const [k, r] of Object.entries(out)) r.promedio = ratingsAverage(values[k] ?? []);
  return out;
}

/** Califica (o recalifica) la entidad como `usuario` (la entrada ya viene validada). */
export async function rateRating(ctrl: RatingsController, usuario: string, input: RateInput, ctx?: unknown): Promise<Rating> {
  if (!usuario) throw new ValidationError("Calificar requiere iniciar sesión");
  const keys = { tdespacio: input.tdespacio, iref: input.iref, iusuario: usuario };
  const value = { ...keys, valor: input.valor };
  const context = ctx ?? WITHOUT_INCLUDE_RATINGS;
  const actual = await ctrl.get(ctrl.pojo(keys), context);
  const guardada = actual ? await ctrl.put(ctrl.pojo(value), context) : await ctrl.post(ctrl.pojo(value), context);
  return guardada;
}

/** Resumen de varias entidades: cuántos calificaron, el promedio y la de `usuario`. */
export async function ratingsSummary(ctrl: RatingsController, tdespacio: string, irefs: string[], usuario: string | null): Promise<Record<string, RatingsSummary>> {
  if (!irefs.length) return ratingsSummaryOf([], irefs, usuario);
  const rows = await ctrl.query({ where: { tdespacio, iref: irefs.slice(0, MAX_REFS_SUMMARY) }, select: ["iref", "iusuario", "valor"], pageSize: ctrl.entity.maxPageSize }, WITHOUT_INCLUDE_RATINGS);
  return ratingsSummaryOf(rows, irefs, usuario);
}

/** Quién calificó (paginado; no es anónimo). */
export async function raters(ctrl: RatingsController, tdespacio: string, iref: string, options: RaterOptions = {}): Promise<PageRaters> {
  const { page, pageSize } = pageRaters(options);
  const rows = await ctrl.query({ where: { tdespacio, iref }, select: ["iusuario", "valor"], orderBy: ["iusuario"], pageSize: ctrl.entity.maxPageSize }, WITHOUT_INCLUDE_RATINGS);
  const slice = rows.slice((page - 1) * pageSize, page * pageSize);
  return { filas: slice.map((f) => ({ iusuario: f.iusuario, valor: Number(f.valor) })), total: rows.length, page, pageSize };
}
/** @deprecated Renombrado a `raters` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const calificadores = raters;


/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `ratingsAverage` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const mediaRatings = ratingsAverage
/** @deprecated Renombrado a `mediaRatings` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const mediaCalificaciones = mediaRatings;
;
/** @deprecated Renombrado a `ratingsSummaryOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const summaryOfRatings = ratingsSummaryOf
/** @deprecated Renombrado a `summaryOfRatings` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const resumenDeCalificaciones = summaryOfRatings;
;
/** @deprecated Renombrado a `rateRating` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const calificarCalificacion = rateRating;
/** @deprecated Renombrado a `ratingsSummary` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const summaryRatings = ratingsSummary
/** @deprecated Renombrado a `summaryRatings` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const resumenCalificaciones = summaryRatings;
;
