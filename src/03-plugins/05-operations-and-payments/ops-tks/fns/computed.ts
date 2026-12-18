/**
 * Las columnas VIRTUALES del tiquete: la cuenta de mensajes y la calificación promedio.
 *
 * Se arman con KYSELY (no con SQL quemado): la tabla y las columnas ajanas viajan como identificadores citados y
 * con el caso del motor (`IdentifierCase`), y el espacio del tiquete es el NOMBRE del plugin (el que declara su def), no un literal.
 * La subconsulta se correlaciona con la fila que se está listando (`h.ref(h.alias, "id")`).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md
 */
import { sql } from "kysely";
import type { Raw } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { ComputedHelpers } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { tksPlugin } from "../client.ts";

/** Métrica: cuántos mensajes tiene el tiquete (la tabla de mensajes, con su alias `m`). */
export function ticketMessages(h: ComputedHelpers, table: string): Raw {
  const sub = h.sub(table)
    .select(h.kysely.fn.countAll().as("n"))
    .where(h.ref(table, "tdespacio"), "=", tksPlugin.name)
    .where(h.ref(table, "iref"), "=", h.ref(h.alias, "id"));
  return sql`${sub}`;
}

/** Métrica: la calificación promedio del tiquete (nulo si nadie lo ha calificado). */
export function ticketRating(h: ComputedHelpers, table: string): Raw {
  const sub = h.sub(table)
    .select(h.kysely.fn.avg("valor").as("v"))
    .where(h.ref(table, "tdespacio"), "=", tksPlugin.name)
    .where(h.ref(table, "iref"), "=", h.ref(h.alias, "id"));
  return sql`${sub}`;
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `ticketMessages` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const messagesOfTk = ticketMessages
/** @deprecated Renombrado a `messagesOfTk` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const mensajesDeTk = messagesOfTk;
;
/** @deprecated Renombrado a `ticketRating` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ratingOfTk = ticketRating
/** @deprecated Renombrado a `ratingOfTk` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const calificacionDeTk = ratingOfTk;
;
