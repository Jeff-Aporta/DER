/**
 * fns/index.ts (plugin `disparadores`) — la ENTRADA del catálogo de funciones: la LÓGICA PURA de los disparadores.
 *
 * Aquí no hay base de datos ni reloj: son funciones que reciben el estado y la hora y devuelven la decisión. Por eso se
 * prueban solas (dos llegadas dentro de la ventana NO son dos entregas; sin nuevos no se entrega nada).
 *
 * - La TANDA: qué se entrega, cuándo y qué son «los nuevos» (la ventana y el cursor).
 * - La TOOL «lanzar-agente»: el contrato de lo que se le pide a un agente. DER no lanza procesos ni llama a modelos:
 *   el ADAPTADOR lo inyecta el consumidor (en `services.agente`), con sus tiempos, sus instrucciones y su modelo.
 *
 * (Lo que habla con la base y con HTTP vive en `fns/origin.ts`, `fns/state.ts`, `fns/execute.ts`, `fns/routes.ts` y
 * `fns/server.ts`.)
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/disparadores.md
 */
import type { LaunchAgentAction, AdaptadorLanzarAgente, CursorDisparador, LaunchAgentRequest, LanzarAgenteResultado, LoteDisparador } from "../schemas.ts";
import { MS_MINUTO_TANDA } from "../schemas.ts";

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

/** El número de un id: decimal si el id es un número, en base 36 si la pk es `b36` (el texto no ordena: «10» va después de «9»). */
function numeroDeId(v: unknown, b36: boolean): number | null {
  const s = String(v ?? "").trim();
  if (!s) return null;
  if (b36) return /^[0-9a-z]+$/i.test(s) ? parseInt(s, 36) : null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/**
 * Los registros nuevos: los que van después del cursor (por id; los numéricos, por número).
 * Con una pk `b36` la comparación es por el NÚMERO del id (el texto base 36 no ordena: «10» va después de «9»).
 */
export function nuevosDesde<T extends Record<string, unknown>>(registros: T[], cursor: CursorDisparador | null, columnaId: string, opciones: { b36?: boolean } = {}): T[] {
  const ultimo = cursor?.ultimo_id;
  if (!ultimo) return registros;
  const b36 = opciones.b36 === true;
  if (b36) {
    const n = numeroDeId(ultimo, true);
    if (n === null) return registros.filter((r) => String(r[columnaId]) > ultimo);
    return registros.filter((r) => {
      const m = numeroDeId(r[columnaId], true);
      if (m === null) return false;
      return m > n;
    });
  }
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

/** La petición de la tool: las instrucciones del consumidor, sus huecos y el contexto (la tanda con sus evidencias). */
export function agentRequest(accion: LaunchAgentAction, lote: LoteDisparador): LaunchAgentRequest {
  return {
    instrucciones: accion.instrucciones,
    ...(accion.modelo === undefined ? {} : { modelo: accion.modelo }),
    ...(accion.comando === undefined ? {} : { comando: accion.comando }),
    ...(accion.cwd === undefined ? {} : { cwd: accion.cwd }),
    ...(accion.tiempoMaximoMs === undefined ? {} : { tiempoMaximoMs: accion.tiempoMaximoMs }),
    contexto: lote,
    ...(accion.extras === undefined ? {} : { extras: accion.extras }),
  };
}

/** Lanza el agente con el adaptador del consumidor. Sin adaptador: error claro (no se inventa modelo ni comando). */
export async function lanzarAgente(adaptador: AdaptadorLanzarAgente | null | undefined, peticion: LaunchAgentRequest): Promise<LanzarAgenteResultado> {
  if (!adaptador) throw new Error("la tool «lanzar-agente» no tiene adaptador: inyecta uno (services.agente del plugin o servicios.vincular(\"agente\", …))");
  return await adaptador(peticion);
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `agentRequest` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const peticionAgente = agentRequest;
