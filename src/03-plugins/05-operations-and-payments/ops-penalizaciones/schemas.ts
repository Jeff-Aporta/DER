/**
 * schemas.ts (plugin `penalizaciones`) — tipos, contratos Zod y constantes: los vectores de intentos fallidos (el de la
 * IP y el global) que usa quien protege algo (un login, un API, un pago).
 *
 * - El vector de la IP: los fallos de una dirección concreta.
 * - El vector global: los fallos de todas las IP de un ámbito; si en su ventana llegan al umbral, decide el global
 *   (señal de fuerza bruta).
 * - La fila guarda los intentos (milisegundos) en una columna JSON; la escala dice cuántos minutos penaliza cada uno.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/penalizaciones.md
 */
import { z } from "zod";

import type { RowId, McpPluginDef, TableRename } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Un minuto en milisegundos (la escala de penalizaciones va en minutos). */
export const MINUTE_MS = 60_000
/** @deprecated Renombrado a `MINUTE_MS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MINUTO_MS = MINUTE_MS;
;

/** La escala por defecto: los minutos que penaliza cada intento fallido (el último se repite). */
const SCALE_MIN_POR_DEFAULT = [0, 0, 5, 10, 15, 20, 25, 30];

/** Configuración: minutos por intento fallido (el último se repite), umbral de ataque y ventanas. */
export const ZPenaltiesConfig = z.strictObject({ escalaMin: z.array(z.number().nonnegative()).min(1).default(SCALE_MIN_POR_DEFAULT), umbralGlobal: z.number().int().positive().default(10), ventanaGlobalMin: z.number().positive().default(60), ventanaMin: z.number().positive().default(1440), maxIntentos: z.number().int().positive().default(50) });

/** Configuración ya validada. */
export type PenaltiesConfig = z.infer<typeof ZPenaltiesConfig>;

/** Fila: un vector de intentos fallidos (`<ambito>:ip:<ip>` o `<ambito>:global`). */
export type Penalty = RowId & { intentos: number[]; fhmod: Date };

/** Vector que decide: el de la IP o el global. */
export type VectorActivo = "ip" | "global";

/** Quién intenta: el ámbito (qué se protege) y la IP si se conoce. */
export type Intento = { ambito: string; ip?: string | null };

/** Veredicto: si está penalizado, cuánto falta y qué vector decidió. */
export type Verdict = { penalizado: boolean; restanteMs: number; vector: VectorActivo; fallidos: number };
/** @deprecated Renombrado a `Verdict` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Veredicto = Verdict;


/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_PENALTIES: McpPluginDef = {
  entidades: ["penalizaciones"],
  acciones: ["listar", "ver"],
  procedimientos: [],
}
/** @deprecated Renombrado a `MCP_PENALTIES` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_PENALIZACIONES = MCP_PENALTIES;
;

/** Los renombres de las tablas de este plugin (los nombres viejos): los aplica el router al sembrar (idempotentes). */
export const RENAMES_PENALTIES: readonly TableRename[] = [
  { de: "penalizaciones", a: "ops_penalizaciones" },
]
/** @deprecated Renombrado a `RENAMES_PENALTIES` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const RENOMBRES_PENALIZACIONES = RENAMES_PENALTIES;
;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `ZPenaltiesConfig` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZPenalizacionesConfig = ZPenaltiesConfig;
/** @deprecated Renombrado a `PenaltiesConfig` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PenalizacionesConfig = PenaltiesConfig;
/** @deprecated Renombrado a `Penalty` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Penalizacion = Penalty;
