/**
 * memoria.ts (plugin de permisos RBAC) — la memoria de «quién puede qué» y los sucesos que la invalidan.
 *
 * - La memoria es POR PLUGIN (no global): dos APIs en el mismo proceso no se pisan.
 * - Se invalida entera con cada cambio de rol, de matriz o de asignación: un permiso que se quita surte efecto
 *   en la siguiente pregunta, sin esperar a que expire nada.
 * - Cada cambio EMITE un suceso `permisos` (lo consume el canal en vivo: quien tiene el socket abierto repide lo
 *   que puede hacer, sin sondeos).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/permisos.md
 */
import type { EntradaMemoria, EscuchaPermisos, SucesoPermisos } from "../schemas.ts";

/** La memoria de cada plugin (la clave es `accion|empresa`). */
const memorias = new WeakMap<object, Map<string, EntradaMemoria>>();

/** Los que escuchan los sucesos de permisos de cada plugin. */
const escuchas = new WeakMap<object, Set<EscuchaPermisos>>();

/** La memoria del plugin (la crea la primera vez). */
export function memoriaDe(p: object): Map<string, EntradaMemoria> {
  const actual = memorias.get(p);
  if (actual) return actual;
  const nueva = new Map<string, EntradaMemoria>();
  memorias.set(p, nueva);
  return nueva;
}

/** Invalida la memoria del plugin (entera: un cambio de rol o de matriz afecta a muchas acciones). */
export function invalidaMemoria(p: object): void { memoriaDe(p).clear(); }

/** Suscribe una escucha a los sucesos de permisos del plugin (devuelve la función que la quita). */
export function suscribirSucesos(p: object, fn: EscuchaPermisos): () => void {
  let conjunto = escuchas.get(p);
  if (!conjunto) {
    conjunto = new Set<EscuchaPermisos>();
    escuchas.set(p, conjunto);
  }
  conjunto.add(fn);
  return () => conjunto.delete(fn);
}

/** Emite un suceso de permisos (a los que escuchan). */
export function emitirSuceso(p: object, suceso: SucesoPermisos): void {
  const conjunto = escuchas.get(p);
  if (!conjunto || !conjunto.size) return;
  for (const fn of [...conjunto]) fn(suceso);
}
