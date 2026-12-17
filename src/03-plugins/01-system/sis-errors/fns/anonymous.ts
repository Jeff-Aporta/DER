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
import type { ErroresConfig, EstadoAbuso, EstadosAbuso, LlaveDelDia, RechazoAnonimo } from "../schemas.ts";
import { LARGO_LLAVE, MAX_ACTOR, MS_DIA, MS_HORA, MS_MINUTO, MS_SEGUNDO, MS_SEMANA, SEGUNDOS_POR_MINUTO } from "../schemas.ts";

/** El día (UTC) de un momento: `yyyy-mm-dd`. */
function diaUtc(ms: number): string { return new Date(ms).toISOString().slice(0, 10); }

/** La llave pública de un día (`yyyy-mm-dd` UTC): HMAC del día con el secreto del plugin, recortada. */
export async function llaveDe(secret: string, dia: string): Promise<string> { return (await firmarHmac(secret, `llave-publica:${dia}`)).slice(0, LARGO_LLAVE); }

/** Las llaves válidas en un momento: la de hoy y la de ayer (la gracia pasada la medianoche). */
export async function llavesDe(secret: string, ahora: number): Promise<string[]> { return [await llaveDe(secret, diaUtc(ahora)), await llaveDe(secret, diaUtc(ahora - MS_DIA))]; }

/** La llave de hoy con su día y cuándo vence (medianoche UTC). */
export async function llaveDelDiaDe(secret: string, ahora: number): Promise<LlaveDelDia> {
  const dia = diaUtc(ahora);
  return { llave: await llaveDe(secret, dia), dia, expira: new Date(Date.parse(`${dia}T00:00:00Z`) + MS_DIA).toISOString() };
}

/** ¿La llave es una de las válidas? Comparación en tiempo constante. */
export function llaveValida(llave: string | undefined, llaves: string[]): boolean {
  if (!llave) return false;
  const dado = new TextEncoder().encode(llave);
  for (const candidata of llaves) {
    const esperada = new TextEncoder().encode(candidata);
    if (esperada.length === dado.length && timingSafeEqual(esperada, dado)) return true;
  }
  return false;
}

/** Un estado de abuso nuevo (marcas, infracciones y bloqueos vacíos). */
function estadoNuevo(): EstadoAbuso { return { marcas: [], infracciones: [], bloqueos: [], hasta: 0 }; }

/** Las claves que cuentan: la IP y la huella del equipo (`x-huella`). */
export function keysOf(ip: string | null, huella: string | null): string[] {
  const claves = [`ip:${ip ?? "?"}`];
  if (huella) claves.push(`huella:${huella.slice(0, MAX_ACTOR)}`);
  return claves;
}

/**
 * La puerta de un reporte anónimo: bloqueo vigente (429) y 5 por minuto por IP y por huella.
 * Devuelve el rechazo (motivo y segundos que hay que esperar) o `null` si pasa.
 */
export function puertaAnonima(estados: EstadosAbuso, claves: string[], cfg: ErroresConfig, ahora: number): RechazoAnonimo | null {
  const deClave = claves.map((k) => {
    const e = estados.get(k) ?? estadoNuevo();
    estados.set(k, e);
    return e;
  });
  const bloqueado = deClave.find((e) => e.hasta > ahora);
  if (bloqueado) return { motivo: "Los reportes anónimos están bloqueados por abuso; inicia sesión para reportar", segundos: (bloqueado.hasta - ahora) / MS_SEGUNDO };
  for (const e of deClave) {
    e.marcas = e.marcas.filter((t) => t > ahora - MS_MINUTO);
    e.infracciones = e.infracciones.filter((t) => t > ahora - MS_DIA);
    e.bloqueos = e.bloqueos.filter((t) => t > ahora - MS_SEMANA);
  }
  if (deClave.some((e) => e.marcas.length >= cfg.anonimoPorMin)) {
    for (const e of deClave) {
      e.infracciones.push(ahora);
      if (e.infracciones.length >= cfg.infraccionesParaBloqueo) {
        const horas = e.bloqueos.length ? cfg.bloqueoPersistenteHoras : cfg.bloqueoHoras;
        e.hasta = ahora + horas * MS_HORA;
        e.bloqueos.push(ahora);
        e.infracciones = [];
      }
    }
    const hasta = Math.max(...deClave.map((e) => e.hasta));
    if (hasta > ahora) return { motivo: "Abuso de reportes anónimos: bloqueado", segundos: (hasta - ahora) / MS_SEGUNDO };
    return { motivo: `Máximo ${cfg.anonimoPorMin} reportes por minuto`, segundos: SEGUNDOS_POR_MINUTO };
  }
  for (const e of deClave) e.marcas.push(ahora);
  return null;
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `keysOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const clavesDe = keysOf;
