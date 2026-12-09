/**
 * fns/logica.ts (plugin de calificaciones) — la LÓGICA: las operaciones de negocio (`calificar`, `resumen`, `calificadores`) y las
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
import type { Calificacion, CalificarInput, CtrlCalificaciones, OpcionesCalificadores, PaginaCalificadores, Paginacion, ResumenCalificaciones } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-calificaciones/schemas.ts";
import { MAX_PAGINA_CALIFICADORES, MAX_REFS_RESUMEN, PAGINA_CALIFICADORES_POR_DEFECTO, SIN_INCLUDE_CALIFICACIONES } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-calificaciones/schemas.ts";

/** Normaliza la paginación: `page` desde 1 y `pageSize` entre 1 y 100 (20 por defecto). */
export function paginaCalificadores(o: OpcionesCalificadores): Paginacion {
  const page = Math.max(1, Math.trunc(Number(o.page ?? 1)) || 1);
  const pageSize = Math.min(MAX_PAGINA_CALIFICADORES, Math.max(1, Math.trunc(Number(o.pageSize ?? PAGINA_CALIFICADORES_POR_DEFECTO)) || PAGINA_CALIFICADORES_POR_DEFECTO));
  return { page, pageSize };
}

/** La media de unos valores (a un decimal; `null` si no hay valores). */
export function mediaCalificaciones(valores: number[]): number | null {
  if (!valores.length) return null;
  const suma = valores.reduce((a, b) => a + b, 0);
  return Math.round((suma / valores.length) * 10) / 10;
}

/** El resumen de las calificaciones por referencia: cuántos calificaron, el promedio y la de quien consulta. */
export function resumenDeCalificaciones(filas: Calificacion[], irefs: string[], usuario: string | null): Record<string, ResumenCalificaciones> {
  const out: Record<string, ResumenCalificaciones> = {};
  const valores: Record<string, number[]> = {};
  for (const r of irefs) {
    out[r] = { total: 0, promedio: null, mia: null };
    valores[r] = [];
  }
  for (const f of filas) {
    const r = out[f.iref] ??= { total: 0, promedio: null, mia: null };
    r.total++;
    (valores[f.iref] ??= []).push(Number(f.valor));
    if (usuario && f.iusuario === usuario) r.mia = Number(f.valor);
  }
  for (const [k, r] of Object.entries(out)) r.promedio = mediaCalificaciones(valores[k] ?? []);
  return out;
}

/** Califica (o recalifica) la entidad como `usuario` (la entrada ya viene validada). */
export async function calificarCalificacion(ctrl: CtrlCalificaciones, usuario: string, input: CalificarInput, ctx?: unknown): Promise<Calificacion> {
  if (!usuario) throw new ValidationError("Calificar requiere iniciar sesión");
  const claves = { tdespacio: input.tdespacio, iref: input.iref, iusuario: usuario };
  const valor = { ...claves, valor: input.valor };
  const contexto = ctx ?? SIN_INCLUDE_CALIFICACIONES;
  const actual = await ctrl.get(ctrl.pojo(claves), contexto);
  const guardada = actual ? await ctrl.put(ctrl.pojo(valor), contexto) : await ctrl.post(ctrl.pojo(valor), contexto);
  return guardada;
}

/** Resumen de varias entidades: cuántos calificaron, el promedio y la de `usuario`. */
export async function resumenCalificaciones(ctrl: CtrlCalificaciones, tdespacio: string, irefs: string[], usuario: string | null): Promise<Record<string, ResumenCalificaciones>> {
  if (!irefs.length) return resumenDeCalificaciones([], irefs, usuario);
  const filas = await ctrl.query({ where: { tdespacio, iref: irefs.slice(0, MAX_REFS_RESUMEN) }, select: ["iref", "iusuario", "valor"], pageSize: ctrl.entity.maxPageSize }, SIN_INCLUDE_CALIFICACIONES);
  return resumenDeCalificaciones(filas, irefs, usuario);
}

/** Quién calificó (paginado; no es anónimo). */
export async function calificadores(ctrl: CtrlCalificaciones, tdespacio: string, iref: string, opciones: OpcionesCalificadores = {}): Promise<PaginaCalificadores> {
  const { page, pageSize } = paginaCalificadores(opciones);
  const filas = await ctrl.query({ where: { tdespacio, iref }, select: ["iusuario", "valor"], orderBy: ["iusuario"], pageSize: ctrl.entity.maxPageSize }, SIN_INCLUDE_CALIFICACIONES);
  const slice = filas.slice((page - 1) * pageSize, page * pageSize);
  return { filas: slice.map((f) => ({ iusuario: f.iusuario, valor: Number(f.valor) })), total: filas.length, page, pageSize };
}
