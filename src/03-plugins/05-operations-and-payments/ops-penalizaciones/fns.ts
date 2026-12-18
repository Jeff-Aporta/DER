/**
 * fns.ts (plugin `penalizaciones`) — la LÓGICA del plugin: qué vector decide (el de la IP o el global), cuántos minutos
 * tocan y cómo se anotan los intentos. Sin base de datos propia: trabaja sobre el controller que le pasa el server.
 *
 * - El vector decide: el global si no hay IP o si en la ventana global se llegó al umbral (fuerza bruta); si no, el de la IP.
 * - La escala: los minutos que penaliza el intento fallido número `n` (desde el último de la escala se repite).
 * - Un intento rechazado por estar penalizado no cuenta: el que anota el fallo es el server, no la lógica.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/penalizaciones.md
 */
import type { ControllerTable } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";
import type { Intento, PenaltiesConfig, VectorActivo, Verdict } from "./schemas.ts";
import { MINUTE_MS } from "./schemas.ts";

/** La llave del vector de la IP (`<ambito>:ip:<ip>`). */
export function idVectorIp(i: Intento): string { return `${i.ambito}:ip:${i.ip}`; }

/** La llave del vector global (`<ambito>:global`). */
export function idVectorGlobal(i: Intento): string { return `${i.ambito}:global`; }

/** Minutos de penalización tras el intento fallido número `n` (1 = el primero); desde el último de la escala, se repite. */
export function minutesOf(n: number, scale: number[]): number {
  if (n <= 0) return 0;
  return scale[Math.min(n, scale.length) - 1] ?? 0;
}
/** @deprecated Renombrado a `minutesOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const minutosDe = minutesOf;


/** Intentos dentro de una ventana. */
function enWindow(intentos: number[], windowMin: number, ahora: number): number[] {
  return intentos.filter((t) => ahora - t < windowMin * MINUTE_MS);
}

/** Vector que decide: el global si no hay IP o si en la ventana global se llegó al umbral (señal de fuerza bruta); si no, el de la IP. */
export function vectorActivo(ip: string | null | undefined, global: number[], cfg: PenaltiesConfig, ahora: number): VectorActivo {
  if (!ip) return "global";
  return enWindow(global, cfg.ventanaGlobalMin, ahora).length >= cfg.umbralGlobal ? "global" : "ip";
}

/** Veredicto de un vector: penalizado mientras no pasen los minutos que tocan desde su último fallo. */
export function verdict(vector: VectorActivo, intentos: number[], cfg: PenaltiesConfig, ahora: number): Verdict {
  const vivos = enWindow(intentos, cfg.ventanaMin, ahora);
  const last = vivos.at(-1) ?? 0;
  const restanteMs = Math.max(0, last + minutesOf(vivos.length, cfg.escalaMin) * MINUTE_MS - ahora);
  return { penalizado: restanteMs > 0, restanteMs, vector, fallidos: vivos.length };
}
/** @deprecated Renombrado a `verdict` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const veredicto = verdict;


/** Intentos guardados de un vector (la columna json puede llegar como texto). */
export async function intentosOf(ctrl: ControllerTable, id: string): Promise<number[]> {
  const row = await ctrl.get({ id });
  const v = typeof row?.["intentos"] === "string" ? JSON.parse(String(row["intentos"])) : row?.["intentos"];
  return Array.isArray(v) ? v.map(Number) : [];
}
/** @deprecated Renombrado a `intentosOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const intentosDe = intentosOf;


/** Agrega un fallo a un vector y recorta a los últimos `maxIntentos`. */
export async function anotaFailure(ctrl: ControllerTable, id: string, ahora: number, maxIntentos: number): Promise<void> {
  const previos = await intentosOf(ctrl, id);
  const data = { id, intentos: [...previos, ahora].slice(-maxIntentos), fhmod: new Date(ahora) };
  if (previos.length) await ctrl.put(data);
  else await ctrl.post(data);
}
/** @deprecated Renombrado a `anotaFailure` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const anotaFallo = anotaFailure;

