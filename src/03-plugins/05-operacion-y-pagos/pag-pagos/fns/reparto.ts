/**
 * fns/reparto.ts (plugin `pagos`) — el REPARTO entre las pasarelas de una empresa, en funciones PURAS (sin base de datos y
 * sin plugins): se pueden probar solas.
 *
 * - Los PESOS van en puntos basicos (`10000` = 100 %). Dentro de cada METODO los pesos suman exactamente `10000`: el
 *   efectivo no lleva peso (no es una cuenta a la que se reparta).
 * - Una sola cuenta en el metodo vale el 100 % sin preguntar.
 * - El ELECTOR: al cobrar se elige la cuenta que mas lejos esta de lo que le toca, la de mayor
 *   `peso x (total + este cobro) - recibido`. Empate: el id menor.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md
 */
import type { CandidatoCuenta, DescuadreReparto, FaltasCuenta, GrupoReparto, MetodoPasarela } from "../schemas.ts";
import { PESO_TOTAL_BP } from "../schemas.ts";

/** El peso en tanto por uno (0.5 = la mitad). */
function tantoPorUno(peso_bp: number): number { return peso_bp / PESO_TOTAL_BP; }

/**
 * Los pesos ya normalizados: el efectivo no lleva peso y un metodo con una sola pasarela vale el 100 % (no hay nada que
 * repartir). Los pesos de los demas metodos se quedan como vienen.
 */
export function pesosNormales(grupos: GrupoReparto[]): GrupoReparto[] {
  const porMetodo = new Map<MetodoPasarela, GrupoReparto[]>();
  for (const g of grupos) {
    const lista = porMetodo.get(g.metodo) ?? [];
    lista.push(g);
    porMetodo.set(g.metodo, lista);
  }
  const salida: GrupoReparto[] = [];
  for (const g of grupos) {
    const lista = porMetodo.get(g.metodo) ?? [];
    if (g.metodo === "efectivo") {
      salida.push({ ...g, peso_bp: 0 });
      continue;
    }
    if (lista.length === 1) {
      salida.push({ ...g, peso_bp: PESO_TOTAL_BP });
      continue;
    }
    salida.push({ ...g });
  }
  return salida;
}

/**
 * El descuadre del reparto (o `null` si esta bien): dentro de cada metodo los pesos suman `10000`. Dice lo que falta o
 * lo que sobra, en puntos basicos.
 */
export function validaReparto(grupos: GrupoReparto[]): DescuadreReparto | null {
  const porMetodo = new Map<MetodoPasarela, number>();
  for (const g of pesosNormales(grupos)) {
    if (g.metodo === "efectivo") continue;
    porMetodo.set(g.metodo, (porMetodo.get(g.metodo) ?? 0) + g.peso_bp);
  }
  for (const [metodo, suma] of porMetodo) {
    if (suma === PESO_TOTAL_BP) continue;
    return { metodo, faltan: Math.max(0, PESO_TOTAL_BP - suma), sobran: Math.max(0, suma - PESO_TOTAL_BP) };
  }
  return null;
}

/** El puntaje de una cuenta: cuanto se aleja de lo que le toca (`peso x (total + cobro) - recibido`). */
function puntajeDe(candidato: CandidatoCuenta, total: number, cobro: number): number {
  return tantoPorUno(candidato.peso_bp) * (total + cobro) - candidato.recibido;
}

/**
 * La cuenta que recibe el cobro: la de mayor puntaje (la que mas lejos esta de lo que le toca). Empate: el id menor.
 * Solo cuentan las cuentas habilitadas con peso.
 */
export function elegiCuenta(candidatos: CandidatoCuenta[], total: number, cobro: number): CandidatoCuenta | null {
  const validas = candidatos.filter((c) => c.habilitada && c.peso_bp > 0 && c.con_datos !== false);
  const primero = validas[0];
  if (!primero) return null;
  let mejor = primero;
  for (const c of validas.slice(1)) {
    const p = puntajeDe(c, total, cobro);
    const pm = puntajeDe(mejor, total, cobro);
    if (p > pm || (p === pm && c.id < mejor.id)) mejor = c;
  }
  return mejor;
}

/** Por que no se puede elegir una cuenta (o `null` si hay alguna habilitada): es lo que dice el fallo del cobro. */
export function faltaDeCuenta(candidatos: CandidatoCuenta[]): FaltasCuenta | null {
  if (!candidatos.length) return { motivo: "sin_cuentras", detalle: "No hay ninguna cuenta de cobro" };
  const conPeso = candidatos.filter((c) => c.peso_bp > 0);
  if (!conPeso.length) return { motivo: "sin_cuentras", detalle: "Ninguna cuenta tiene peso en el reparto" };
  if (!conPeso.some((c) => c.habilitada)) return { motivo: "todas_inactivas", detalle: "Todas las cuentas con peso estan inactivas" };
  if (!conPeso.some((c) => c.habilitada && c.con_datos !== false)) return { motivo: "sin_llaves", detalle: "Ninguna cuenta habilitada tiene los datos para cobrar" };
  return null;
}
