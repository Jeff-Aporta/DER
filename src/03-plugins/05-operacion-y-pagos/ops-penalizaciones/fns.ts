/**
 * fns.ts (plugin `penalizaciones`) — el CATÁLOGO DE FUNCIONES del plugin: qué vector decide (el de la IP o el global),
 * cuántos minutos tocan y cómo se anotan los intentos. Sin base de datos propia: trabaja sobre el controller que le
 * pasa el server.
 *
 * - El vector decide: el global si no hay IP o si en la ventana global se llegó al umbral (fuerza bruta); si no, el de la IP.
 * - La escala: los minutos que penaliza el intento fallido número `n` (desde el último de la escala se repite).
 * - Un intento rechazado por estar penalizado no cuenta: el que anota el fallo es el server, no la lógica.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/penalizaciones.md
 */
import type { ControladorTabla } from "@Jeff-Aporta/DER/src/03-plugins/00-common/schemas.ts";
import { type Intento, type PenalizacionesConfig, type VectorActivo, type Veredicto, MINUTO_MS, VECTOR_GLOBAL, VECTOR_IP } from "@Jeff-Aporta/DER/src/03-plugins/05-operacion-y-pagos/ops-penalizaciones/schemas.ts";

/** La llave del vector de la IP (`<ambito>:ip:<ip>`). */
export function idVectorIp(i: Intento): string { return `${i.ambito}:${VECTOR_IP}:${i.ip}`; }

/** La llave del vector global (`<ambito>:global`). */
export function idVectorGlobal(i: Intento): string { return `${i.ambito}:${VECTOR_GLOBAL}`; }

/** Minutos de penalización tras el intento fallido número `n` (1 = el primero); desde el último de la escala, se repite. */
export function minutosDe(n: number, escala: number[]): number {
  if (n <= 0) return 0;
  return escala[Math.min(n, escala.length) - 1] ?? 0;
}

/** Intentos dentro de una ventana. */
function enVentana(intentos: number[], ventanaMin: number, ahora: number): number[] { return intentos.filter((t) => ahora - t < ventanaMin * MINUTO_MS); }

/** Vector que decide: el global si no hay IP o si en la ventana global se llegó al umbral (señal de fuerza bruta); si no, el de la IP. */
export function vectorActivo(ip: string | null | undefined, global: number[], cfg: PenalizacionesConfig, ahora: number): VectorActivo {
  if (!ip) return VECTOR_GLOBAL;
  return enVentana(global, cfg.ventanaGlobalMin, ahora).length >= cfg.umbralGlobal ? VECTOR_GLOBAL : VECTOR_IP;
}

/** Veredicto de un vector: penalizado mientras no pasen los minutos que tocan desde su último fallo. */
export function veredicto(vector: VectorActivo, intentos: number[], cfg: PenalizacionesConfig, ahora: number): Veredicto {
  const vivos = enVentana(intentos, cfg.ventanaMin, ahora);
  const ultimo = vivos.at(-1) ?? 0;
  const restanteMs = Math.max(0, ultimo + minutosDe(vivos.length, cfg.escalaMin) * MINUTO_MS - ahora);
  return { penalizado: restanteMs > 0, restanteMs, vector, fallidos: vivos.length };
}

/** Intentos guardados de un vector (la columna json puede llegar como texto). */
export async function intentosDe(tabla: ControladorTabla, id: string): Promise<number[]> {
  const fila = await tabla.get({ id });
  const v = typeof fila?.["intentos"] === "string" ? JSON.parse(String(fila["intentos"])) : fila?.["intentos"];
  return Array.isArray(v) ? v.map(Number) : [];
}

/** Agrega un fallo a un vector y recorta a los últimos `maxIntentos`. */
export async function anotaFallo(tabla: ControladorTabla, id: string, ahora: number, maxIntentos: number): Promise<void> {
  const previos = await intentosDe(tabla, id);
  const datos = { id, intentos: [...previos, ahora].slice(-maxIntentos), fhmod: new Date(ahora) };
  if (previos.length) await tabla.put(datos);
  else await tabla.post(datos);
}

/** Veredicto del intento: si está penalizado ahora, cuánto falta y qué vector decidió. */
export async function verificarPenalizacion(tabla: ControladorTabla, i: Intento, cfg: PenalizacionesConfig): Promise<Veredicto> {
  const ahora = Date.now();
  const global = await intentosDe(tabla, idVectorGlobal(i));
  const vector = vectorActivo(i.ip, global, cfg, ahora);
  return veredicto(vector, vector === VECTOR_GLOBAL ? global : await intentosDe(tabla, idVectorIp(i)), cfg, ahora);
}

/** Registra un intento fallido en el vector de la IP (si la hay) y en el global. */
export async function anotaFalloEnVectores(tabla: ControladorTabla, i: Intento, cfg: PenalizacionesConfig): Promise<void> {
  const ahora = Date.now();
  await anotaFallo(tabla, idVectorGlobal(i), ahora, cfg.maxIntentos);
  if (i.ip) await anotaFallo(tabla, idVectorIp(i), ahora, cfg.maxIntentos);
}

/** Un acierto limpia el vector de esa IP (el global se vacía solo con su ventana). */
export async function limpiaVectorIp(tabla: ControladorTabla, i: Intento): Promise<void> {
  if (!i.ip) return;
  await tabla.delete({ id: idVectorIp(i) }).catch(() => null);
}
