/**
 * _load.ts — LA CARGA DEL EQUIPO, para las pruebas que miden tiempo.
 *
 * Con el procesador muy ocupado por otros programas, una medida no dice nada del código. Ese límite queda PENDIENTE: la
 * prueba lo avisa en su nombre (`PENDIENTE`) y el corredor no la pausa como verde, así que se vuelve a medir la próxima
 * vez. Con carga normal se mide y, si no cumple, es un rojo de verdad.
 */
import { cpus } from "node:os";

/** Desde esta parte del procesador ocupada, una medida de tiempo no es fiable. */
export const HIGH_LOAD = 0.7;

/** Qué parte del procesador está ocupada (0 a 1), mirada durante `ms`. */
export async function cpuLoad(ms = 500): Promise<number> {
  const read = (): { idle: number; total: number } =>
    cpus().reduce((sum, { times }) => ({ idle: sum.idle + times.idle, total: sum.total + Object.values(times).reduce((a, b) => a + b, 0) }), { idle: 0, total: 0 });
  const before = read();
  await new Promise((done) => setTimeout(done, ms));
  const after = read();
  const total = after.total - before.total;
  return total > 0 ? 1 - (after.idle - before.idle) / total : 0;
}

/** Lo que se añade al nombre de la prueba que no puede medir; vacío si la carga es normal. */
export const pendingByLoad = (load: number): string => (load >= HIGH_LOAD ? ` — PENDIENTE: equipo cargado al ${Math.round(load * 100)} %` : "");
