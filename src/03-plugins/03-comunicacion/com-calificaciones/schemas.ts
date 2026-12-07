/**
 * Tipos y Zod del plugin de calificaciones: toda entidad puede ser calificada (tiquetes, mensajes, productos…).
 * Un entero de -10 (lo peor) a 10 (lo mejor); 0 es neutro. Con -10 y 10 se cubren el dislike y el like.
 * La PK es (tdespacio, iref, iusuario): un usuario califica una entidad una sola vez.
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/calificaciones.md
 */
import type { RefDespacio } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ZRefDespacio } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { type ValorCalificacion, ZValorCalificacion } from "@Jeff-Aporta/DER/src/03-plugins/00-common/schemas.ts";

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

/** Verbos de servidor de calificaciones (sin HTTP). */
export type VerbosCalificaciones = { calificar(usuario: string, input: CalificarInput): Promise<Calificacion>; resumen(tdespacio: string, irefs: string[], usuario?: string | null): Promise<Record<string, ResumenCalificaciones>>; calificadores(tdespacio: string, iref: string, opciones?: { page?: number; pageSize?: number }): Promise<PaginaCalificadores> };
