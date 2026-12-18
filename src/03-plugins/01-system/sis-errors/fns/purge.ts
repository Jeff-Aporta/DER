/**
 * fns/purge.ts (plugin `errores`) — la purga de lo RESUELTO: borra los errores resueltos (y sus archivos).
 *
 * Es lo que corre la tarea programada de medianoche. Devuelve cuántos se borraron.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { ControllerErrors } from "../schemas.ts";
import { STATE_RESOLVED } from "../schemas.ts";

/** Borra los errores `resuelto` (y sus archivos); es lo que corre la tarea programada de medianoche. Devuelve cuántos. */
export async function purgeResolved(p: ServerPlugin): Promise<number> {
  const table = p["tabla"] as ControllerErrors;
  const rows = await table.query({ where: { estado: STATE_RESOLVED }, select: ["ierror"] });
  const ids = rows.map((f) => f.ierror);
  if (ids.length) await table.deleteList(ids.map((ierror) => ({ ierror })));
  return ids.length;
}
/** @deprecated Renombrado a `purgeResolved` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const purgarResueltos = purgeResolved;

