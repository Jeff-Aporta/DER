/**
 * metrics.ts (plugin de mensajes) — la COLUMNA VIRTUAL del hilo: cuántas respuestas anidadas tiene cada mensaje.
 *
 * Se arma con KYSELY (no con SQL quemado): la tabla y las columnas van citadas y con el caso del motor, y el
 * sufijo del índice se concatena en el dialecto de este motor.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mensajes.md
 */
import { sql } from "kysely";
import type { ComputedHelpers, Raw } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";

/** Métrica: cuántas respuestas anidadas tiene un mensaje (las que cuelgan de su índice). */
export function respuestasOfMessage(h: ComputedHelpers): Raw {
  const sub = h.sub(h.table)
    .select(h.kysely.fn.countAll().as("n"))
    .where(h.ref(h.table, "tdespacio"), "=", h.ref(h.alias, "tdespacio"))
    .where(h.ref(h.table, "iref"), "=", h.ref(h.alias, "iref"))
    .where(h.ref(h.table, "imensaje"), "like", h.concatTexto(h.ref(h.alias, "imensaje"), ".%"));
  return sql`${sub}`;
}
/** @deprecated Renombrado a `respuestasOfMessage` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const respuestasDeMensaje = respuestasOfMessage;

