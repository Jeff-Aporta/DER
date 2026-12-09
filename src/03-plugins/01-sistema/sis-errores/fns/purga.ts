/**
 * fns/purga.ts (plugin `errores`) — la purga de lo RESUELTO: borra los errores resueltos (y sus archivos).
 *
 * Es lo que corre la tarea programada de medianoche. Devuelve cuántos se borraron.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { ControladorErrores } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/schemas.ts";
import { ESTADO_RESUELTO } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-errores/schemas.ts";

/** Borra los errores `resuelto` (y sus archivos); es lo que corre la tarea programada de medianoche. Devuelve cuántos. */
export async function purgarResueltos(p: ServerPlugin): Promise<number> {
  const tabla = p["tabla"] as ControladorErrores;
  const filas = await tabla.query({ where: { estado: ESTADO_RESUELTO }, select: ["ierror"] });
  const ids = filas.map((f) => Number(f.ierror));
  if (ids.length) await tabla.deleteList(ids.map((ierror) => ({ ierror })));
  return ids.length;
}
