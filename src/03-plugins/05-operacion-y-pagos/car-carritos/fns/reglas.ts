/**
 * fns/reglas.ts (plugin `carritos`) — las REGLAS puras del plugin: la fecha de ahora, el texto aleatorio de los ids, el
 * precio de una linea, el descuento de una promocion, la transicion valida de un estado y la consulta limpia (sin
 * claves vacias, que romperian el filtro del motor).
 *
 * Aqui no hay SQL ni controllers: solo reglas que se pueden probar solas.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import type { PromocionCarrito } from "../schemas.ts";
import { TRANSICIONES_CARRITO } from "../schemas.ts";

/** La fecha de ahora en ISO (las columnas `datetime` se guardan asi en todos los motores). */
export function ahora(): string { return new Date().toISOString(); }

/**
 * El descuento que aplica una promocion al total de una linea.
 *
 * - `porcentaje`: se aplica al total de la linea (un 10 % sobre 10.000 son 1.000).
 * - `monto`: es una cantidad fija que se resta del total de la linea.
 *
 * El descuento nunca deja la linea en negativo: se corta en el total de la linea.
 */
export function descuentoDePromocion(promociones: PromocionCarrito[], totalLinea: number): number {
  let descuento = 0;
  for (const p of promociones) {
    if (p.porcentaje !== undefined) descuento += Math.floor((totalLinea * p.porcentaje) / 100);
    if (p.monto !== undefined) descuento += p.monto;
  }
  if (descuento < 0) descuento = 0;
  if (descuento > totalLinea) descuento = totalLinea;
  return descuento;
}

/** Si el carrito puede pasar de un estado a otro (un carrito cobrado no vuelve a abrirse). */
export function transicionValida(desde: string, hasta: string): boolean {
  return (TRANSICIONES_CARRITO[desde] ?? []).includes(hasta);
}

/** Quita las claves vacias de una query (`?x=undefined` romperia el filtro) y vuelve texto el resto. */
export function consultaLimpia(q: Record<string, string | number | undefined> | undefined): Record<string, string> | undefined {
  if (!q) return undefined;
  const e = Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== "");
  if (!e.length) return undefined;
  return Object.fromEntries(e.map(([k, v]) => [k, String(v)]));
}
