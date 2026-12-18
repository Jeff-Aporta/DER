/**
 * fns/query.ts (plugin `errores`) — la CONSULTA de la cola: qué está abierto, qué está asignado y qué se resolvió.
 *
 * Es lo que mira el vigilante (y los agentes): una consulta con filtros y un resumen con los contadores.
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import type { ErrorReport, FiltersQueue, SummaryErrors } from "../schemas.ts";
import { CATEGORIES_CLIENT, STATE_ASSIGNED, STATE_RESOLVED, STATES_ERROR, MAX_ROWS_QUEUE, SEVERITIES_ERROR, SEVERITY_MEDIA, TIPOS_ERROR, TIPO_MANUAL } from "../schemas.ts";

/** ¿Es este valor uno de la lista cerrada? (narrowing del valor, sin `as`: el filtro acepta el valor ya estrecho). */
function esOf<T extends string>(value: string, list: readonly T[]): value is T {
  return (list as readonly string[]).includes(value);
}

/** Los filtros de la cola que salen de la query (`?estado=abierto&tipo=sistema…`). Lo que no vale, se ignora. */
export function filtersQueueOf(query: URLSearchParams): FiltersQueue {
  const state = query.get("estado");
  const tipo = query.get("tipo");
  const category = query.get("categoria");
  const severity = query.get("severidad");
  const assigned = query.get("asignado_a");
  const limit = Number(query.get("limite") ?? "");
  const filters: FiltersQueue = {};
  if (state && esOf(state, STATES_ERROR)) filters.estado = state;
  if (tipo && esOf(tipo, TIPOS_ERROR)) filters.tipo = tipo;
  if (category && esOf(category, CATEGORIES_CLIENT)) filters.categoria = category;
  if (severity && esOf(severity, SEVERITIES_ERROR)) filters.severidad = severity;
  if (assigned) filters.asignado_a = assigned;
  if (Number.isFinite(limit) && limit > 0) filters.limite = Math.min(Math.floor(limit), MAX_ROWS_QUEUE);
  return filters;
}
/** @deprecated Renombrado a `filtersQueueOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const filtrosColaDe = filtersQueueOf;


/** La cláusula `where` de la cola con los filtros dados. */
export function whereQueueOf(filters: FiltersQueue): Record<string, unknown> {
  const where: Record<string, unknown> = {};
  if (filters.estado) where["estado"] = filters.estado;
  if (filters.tipo) where["tipo"] = filters.tipo;
  if (filters.categoria) where["categoria"] = filters.categoria;
  if (filters.severidad) where["severidad"] = filters.severidad;
  if (filters.asignado_a) where["asignado_a"] = filters.asignado_a;
  return where;
}
/** @deprecated Renombrado a `whereQueueOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const whereColaDe = whereQueueOf;


/** El resumen con los contadores (lo que mira el vigilante de un vistazo). */
export function summaryErrorsOf(rows: ErrorReport[]): SummaryErrors {
  const summary: SummaryErrors = { total: rows.length, abiertos: 0, asignados: 0, resueltos: 0, repeticiones: 0, por_tipo: {}, por_severidad: {} };
  for (const f of rows) {
    if (f.estado === STATE_ASSIGNED) summary.asignados++;
    else if (f.estado === STATE_RESOLVED) summary.resueltos++;
    else summary.abiertos++;
    summary.repeticiones += Math.max(0, Number(f.repeticiones ?? 0));
    const tipo = f.tipo ?? TIPO_MANUAL;
    summary.por_tipo[tipo] = (summary.por_tipo[tipo] ?? 0) + 1;
    const severity = f.severidad ?? SEVERITY_MEDIA;
    summary.por_severidad[severity] = (summary.por_severidad[severity] ?? 0) + 1;
  }
  return summary;
}
/** @deprecated Renombrado a `summaryErrorsOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const resumenErroresDe = summaryErrorsOf;

