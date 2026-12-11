/**
 * fns/tanda.ts (plugin `disparadores`) — la lógica PURA de la TANDA: qué se entrega, cuándo y qué son «los nuevos».
 *
 * Aquí no hay base de datos ni reloj: son funciones que reciben el estado y la hora, y devuelven la decisión. Por eso
 * se prueban solas (dos llegadas dentro de la ventana NO son dos entregas; sin nuevos no se entrega nada).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/disparadores.md
 */
import type { CursorDisparador } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/schemas.ts";
import { MS_MINUTO_TANDA } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/schemas.ts";

/**
 * ¿Toca entregar la tanda? Sólo si hay registros nuevos y la ventana se ha cumplido:
 * - con una entrega anterior, la ventana se mide desde ella;
 * - sin entregas anteriores, la primera tanda es inmediata (si el consumidor lo permite) o se mide desde que se armó.
 */
export function tocaEntregar(opts: { hayNuevos: boolean; ultimaEntrega: string | null; armado: string | null; ventanaMin: number; ahora: Date; primeraInmediata: boolean }): boolean {
  if (!opts.hayNuevos) return false;
  if (!opts.ultimaEntrega) {
    if (opts.primeraInmediata) return true;
    return ventanaCumplida(opts.armado, opts.ventanaMin, opts.ahora);
  }
  return ventanaCumplida(opts.ultimaEntrega, opts.ventanaMin, opts.ahora);
}

/** ¿Ha pasado la ventana desde `desde`? (sin fecha conocida, la ventana se da por cumplida). */
export function ventanaCumplida(desde: string | null, ventanaMin: number, ahora: Date): boolean {
  if (!desde) return true;
  const ms = Date.parse(desde);
  if (Number.isNaN(ms)) return true;
  return ahora.getTime() - ms >= ventanaMin * MS_MINUTO_TANDA;
}

/** Los registros nuevos: los que van después del cursor (por id; los numéricos, por número). */
export function nuevosDesde<T extends Record<string, unknown>>(registros: T[], cursor: CursorDisparador | null, columnaId: string): T[] {
  const ultimo = cursor?.ultimo_id;
  if (!ultimo) return registros;
  const numero = Number(ultimo);
  const esNumero = Number.isFinite(numero);
  return registros.filter((r) => {
    const v = r[columnaId];
    if (v === undefined || v === null) return false;
    const n = Number(v);
    if (esNumero && Number.isFinite(n)) return n > numero;
    return String(v) > ultimo;
  });
}
