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
import type { FilaId, McpPluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Un minuto en milisegundos (la escala de penalizaciones va en minutos). */
export const MINUTO_MS = 60_000;

/** El vector de la IP (los fallos de una dirección concreta). */
export const VECTOR_IP = "ip";

/** El vector global (los fallos de todas las IP del ámbito). */
export const VECTOR_GLOBAL = "global";

/** Los vectores de penalización (el que decide). */
export const VECTORES_PENALIZACION = [VECTOR_IP, VECTOR_GLOBAL] as const;

/** La escala por defecto: los minutos que penaliza cada intento fallido (el último se repite). */
const ESCALA_MIN_POR_DEFECTO = [0, 0, 5, 10, 15, 20, 25, 30];

/** Configuración: minutos por intento fallido (el último se repite), umbral de ataque y ventanas. */
export const ZPenalizacionesConfig = z.strictObject({ escalaMin: z.array(z.number().nonnegative()).min(1).default(ESCALA_MIN_POR_DEFECTO), umbralGlobal: z.number().int().positive().default(10), ventanaGlobalMin: z.number().positive().default(60), ventanaMin: z.number().positive().default(1440), maxIntentos: z.number().int().positive().default(50) });

/** Configuración ya validada. */
export type PenalizacionesConfig = z.infer<typeof ZPenalizacionesConfig>;

/** Fila: un vector de intentos fallidos (`<ambito>:ip:<ip>` o `<ambito>:global`). */
export type Penalizacion = FilaId & { intentos: number[]; fhmod: Date };

/** Vector que decide: el de la IP o el global. */
export type VectorActivo = (typeof VECTORES_PENALIZACION)[number];

/** Quién intenta: el ámbito (qué se protege) y la IP si se conoce. */
export type Intento = { ambito: string; ip?: string | null };

/** Veredicto: si está penalizado, cuánto falta y qué vector decidió. */
export type Veredicto = { penalizado: boolean; restanteMs: number; vector: VectorActivo; fallidos: number };

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_PENALIZACIONES: McpPluginDef = {
  entidades: ["penalizaciones"],
  acciones: ["listar", "ver"],
  procedimientos: [],
};
