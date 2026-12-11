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
import type { ControladorTabla } from "@Jeff-Aporta/DER/src/03-plugins/00-common/schemas.ts";
import type { Intento, PenalizacionesConfig, VectorActivo, Veredicto } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/schemas.ts";
import { MINUTO_MS } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/schemas.ts";

/** La llave del vector de la IP (`<ambito>:ip:<ip>`). */
export function idVectorIp(i: Intento): string { return `${i.ambito}:ip:${i.ip}`; }

/** La llave del vector global (`<ambito>:global`). */
export function idVectorGlobal(i: Intento): string { return `${i.ambito}:global`; }

/** Minutos de penalización tras el intento fallido número `n` (1 = el primero); desde el último de la escala, se repite. */
export function minutosDe(n: number, escala: number[]): number {
  if (n <= 0) return 0;
  return escala[Math.min(n, escala.length) - 1] ?? 0;
}

/** Intentos dentro de una ventana. */
function enVentana(intentos: number[], ventanaMin: number, ahora: number): number[] {
  return intentos.filter((t) => ahora - t < ventanaMin * MINUTO_MS);
}

/** Vector que decide: el global si no hay IP o si en la ventana global se llegó al umbral (señal de fuerza bruta); si no, el de la IP. */
export function vectorActivo(ip: string | null | undefined, global: number[], cfg: PenalizacionesConfig, ahora: number): VectorActivo {
  if (!ip) return "global";
  return enVentana(global, cfg.ventanaGlobalMin, ahora).length >= cfg.umbralGlobal ? "global" : "ip";
}

/** Veredicto de un vector: penalizado mientras no pasen los minutos que tocan desde su último fallo. */
export function veredicto(vector: VectorActivo, intentos: number[], cfg: PenalizacionesConfig, ahora: number): Veredicto {
  const vivos = enVentana(intentos, cfg.ventanaMin, ahora);
  const ultimo = vivos.at(-1) ?? 0;
  const restanteMs = Math.max(0, ultimo + minutosDe(vivos.length, cfg.escalaMin) * MINUTO_MS - ahora);
  return { penalizado: restanteMs > 0, restanteMs, vector, fallidos: vivos.length };
}

/** Intentos guardados de un vector (la columna json puede llegar como texto). */
export async function intentosDe(ctrl: ControladorTabla, id: string): Promise<number[]> {
  const fila = await ctrl.get({ id });
  const v = typeof fila?.["intentos"] === "string" ? JSON.parse(String(fila["intentos"])) : fila?.["intentos"];
  return Array.isArray(v) ? v.map(Number) : [];
}

/** Agrega un fallo a un vector y recorta a los últimos `maxIntentos`. */
export async function anotaFallo(ctrl: ControladorTabla, id: string, ahora: number, maxIntentos: number): Promise<void> {
  const previos = await intentosDe(ctrl, id);
  const datos = { id, intentos: [...previos, ahora].slice(-maxIntentos), fhmod: new Date(ahora) };
  if (previos.length) await ctrl.put(datos);
  else await ctrl.post(datos);
}
