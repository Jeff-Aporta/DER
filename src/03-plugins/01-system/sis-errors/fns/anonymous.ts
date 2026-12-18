/**
 * fns/anonymous.ts (plugin `errores`) — la puerta de los reportes ANÓNIMOS: la que evita el ruido de los bots tontos.
 *
 * - La llave del día la firma el secreto del plugin (HMAC): rota cada día UTC y se acepta la del día anterior (la gracia
 *   pasada la medianoche). La comparación es en tiempo constante (no filtra el largo).
 * - El límite es de 5 por minuto por IP y por huella de equipo (`x-huella`).
 * - Tres excesos en 24 h bloquean 24 h; un bloqueo nuevo dentro de la semana siguiente dura 48 h.
 * - El estado vive en memoria del proceso (un isolate de Workers lo pierde al reciclarse): para una barrera que sobreviva,
 *   combina con `penalizaciones` (tabla) en el consumidor.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import { firmarHmac, timingSafeEqual } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { ErrorsConfig, StateAbuse, StatesAbuse, LlaveOfDay, RejectionAnonymous } from "../schemas.ts";
import { LONG_LLAVE, MAX_ACTOR, MS_DAY, MS_HOUR, MS_MINUTE, MS_SEGUNDO, MS_SEMANA, SECONDS_POR_MINUTE } from "../schemas.ts";

/** El día (UTC) de un momento: `yyyy-mm-dd`. */
function dayUtc(ms: number): string { return new Date(ms).toISOString().slice(0, 10); }

/** La llave pública de un día (`yyyy-mm-dd` UTC): HMAC del día con el secreto del plugin, recortada. */
export async function llaveOf(secret: string, day: string): Promise<string> { return (await firmarHmac(secret, `llave-publica:${day}`)).slice(0, LONG_LLAVE); }
/** @deprecated Renombrado a `llaveOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const llaveDe = llaveOf;


/** Las llaves válidas en un momento: la de hoy y la de ayer (la gracia pasada la medianoche). */
export async function llavesDe(secret: string, ahora: number): Promise<string[]> { return [await llaveOf(secret, dayUtc(ahora)), await llaveOf(secret, dayUtc(ahora - MS_DAY))]; }

/** La llave de hoy con su día y cuándo vence (medianoche UTC). */
export async function llaveOfDayOf(secret: string, ahora: number): Promise<LlaveOfDay> {
  const day = dayUtc(ahora);
  return { llave: await llaveOf(secret, day), dia: day, expira: new Date(Date.parse(`${day}T00:00:00Z`) + MS_DAY).toISOString() };
}
/** @deprecated Renombrado a `llaveOfDayOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const llaveDelDiaDe = llaveOfDayOf;


/** ¿La llave es una de las válidas? Comparación en tiempo constante. */
export function llaveValida(llave: string | undefined, keys: string[]): boolean {
  if (!llave) return false;
  const dado = new TextEncoder().encode(llave);
  for (const candidata of keys) {
    const esperada = new TextEncoder().encode(candidata);
    if (esperada.length === dado.length && timingSafeEqual(esperada, dado)) return true;
  }
  return false;
}

/** Un estado de abuso nuevo (marcas, infracciones y bloqueos vacíos). */
function stateNew(): StateAbuse { return { marcas: [], infracciones: [], bloqueos: [], hasta: 0 }; }

/** Las claves que cuentan: la IP y la huella del equipo (`x-huella`). */
export function keysOf(ip: string | null, huella: string | null): string[] {
  const keys = [`ip:${ip ?? "?"}`];
  if (huella) keys.push(`huella:${huella.slice(0, MAX_ACTOR)}`);
  return keys;
}

/**
 * La puerta de un reporte anónimo: bloqueo vigente (429) y 5 por minuto por IP y por huella.
 * Devuelve el rechazo (motivo y segundos que hay que esperar) o `null` si pasa.
 */
export function gateAnonymous(states: StatesAbuse, keys: string[], cfg: ErrorsConfig, ahora: number): RejectionAnonymous | null {
  const ofKey = keys.map((k) => {
    const e = states.get(k) ?? stateNew();
    states.set(k, e);
    return e;
  });
  const bloqueado = ofKey.find((e) => e.hasta > ahora);
  if (bloqueado) return { motivo: "Los reportes anónimos están bloqueados por abuso; inicia sesión para reportar", segundos: (bloqueado.hasta - ahora) / MS_SEGUNDO };
  for (const e of ofKey) {
    e.marcas = e.marcas.filter((t) => t > ahora - MS_MINUTE);
    e.infracciones = e.infracciones.filter((t) => t > ahora - MS_DAY);
    e.bloqueos = e.bloqueos.filter((t) => t > ahora - MS_SEMANA);
  }
  if (ofKey.some((e) => e.marcas.length >= cfg.anonimoPorMin)) {
    for (const e of ofKey) {
      e.infracciones.push(ahora);
      if (e.infracciones.length >= cfg.infraccionesParaBloqueo) {
        const hours = e.bloqueos.length ? cfg.bloqueoPersistenteHoras : cfg.bloqueoHoras;
        e.hasta = ahora + hours * MS_HOUR;
        e.bloqueos.push(ahora);
        e.infracciones = [];
      }
    }
    const hasta = Math.max(...ofKey.map((e) => e.hasta));
    if (hasta > ahora) return { motivo: "Abuso de reportes anónimos: bloqueado", segundos: (hasta - ahora) / MS_SEGUNDO };
    return { motivo: `Máximo ${cfg.anonimoPorMin} reportes por minuto`, segundos: SECONDS_POR_MINUTE };
  }
  for (const e of ofKey) e.marcas.push(ahora);
  return null;
}
/** @deprecated Renombrado a `gateAnonymous` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const puertaAnonima = gateAnonymous;


/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `keysOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const clavesDe = keysOf;
