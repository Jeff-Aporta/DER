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
import type { LaunchAgentAction, AdapterLanzarAgente, CursorTrigger, LaunchAgentRequest, LanzarAgenteResult, BatchTrigger } from "../schemas.ts";
import { MS_MINUTE_BATCH } from "../schemas.ts";

/**
 * ¿Toca entregar la tanda? Sólo si hay registros nuevos y la ventana se ha cumplido:
 * - con una entrega anterior, la ventana se mide desde ella;
 * - sin entregas anteriores, la primera tanda es inmediata (si el consumidor lo permite) o se mide desde que se armó.
 */
export function touchesDeliver(opts: { hayNuevos: boolean; ultimaEntrega: string | null; armado: string | null; ventanaMin: number; ahora: Date; primeraInmediata: boolean }): boolean {
  if (!opts.hayNuevos) return false;
  if (!opts.ultimaEntrega) {
    if (opts.primeraInmediata) return true;
    return windowCompleted(opts.armado, opts.ventanaMin, opts.ahora);
  }
  return windowCompleted(opts.ultimaEntrega, opts.ventanaMin, opts.ahora);
}
/** @deprecated Renombrado a `touchesDeliver` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const tocaEntregar = touchesDeliver;


/** ¿Ha pasado la ventana desde `desde`? (sin fecha conocida, la ventana se da por cumplida). */
export function windowCompleted(desde: string | null, windowMin: number, ahora: Date): boolean {
  if (!desde) return true;
  const ms = Date.parse(desde);
  if (Number.isNaN(ms)) return true;
  return ahora.getTime() - ms >= windowMin * MS_MINUTE_BATCH;
}
/** @deprecated Renombrado a `windowCompleted` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ventanaCumplida = windowCompleted;


/** El número de un id: decimal si el id es un número, en base 36 si la pk es `b36` (el texto no ordena: «10» va después de «9»). */
function numberOfId(v: unknown, b36: boolean): number | null {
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
export function newDesde<T extends Record<string, unknown>>(records: T[], cursor: CursorTrigger | null, columnId: string, options: { b36?: boolean } = {}): T[] {
  const last = cursor?.ultimo_id;
  if (!last) return records;
  const b36 = options.b36 === true;
  if (b36) {
    const n = numberOfId(last, true);
    if (n === null) return records.filter((r) => String(r[columnId]) > last);
    return records.filter((r) => {
      const m = numberOfId(r[columnId], true);
      if (m === null) return false;
      return m > n;
    });
  }
  const number = Number(last);
  const esNumber = Number.isFinite(number);
  return records.filter((r) => {
    const v = r[columnId];
    if (v === undefined || v === null) return false;
    const n = Number(v);
    if (esNumber && Number.isFinite(n)) return n > number;
    return String(v) > last;
  });
}
/** @deprecated Renombrado a `newDesde` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const nuevosDesde = newDesde;


/** La petición de la tool: las instrucciones del consumidor, sus huecos y el contexto (la tanda con sus evidencias). */
export function agentRequest(action: LaunchAgentAction, batch: BatchTrigger): LaunchAgentRequest {
  return {
    instrucciones: action.instrucciones,
    ...(action.modelo === undefined ? {} : { modelo: action.modelo }),
    ...(action.comando === undefined ? {} : { comando: action.comando }),
    ...(action.cwd === undefined ? {} : { cwd: action.cwd }),
    ...(action.tiempoMaximoMs === undefined ? {} : { tiempoMaximoMs: action.tiempoMaximoMs }),
    contexto: batch,
    ...(action.extras === undefined ? {} : { extras: action.extras }),
  };
}

/** Lanza el agente con el adaptador del consumidor. Sin adaptador: error claro (no se inventa modelo ni comando). */
export async function lanzarAgente(adapter: AdapterLanzarAgente | null | undefined, request: LaunchAgentRequest): Promise<LanzarAgenteResult> {
  if (!adapter) throw new Error("la tool «lanzar-agente» no tiene adaptador: inyecta uno (services.agente del plugin o servicios.vincular(\"agente\", …))");
  return await adapter(request);
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `agentRequest` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const requestAgente = agentRequest
/** @deprecated Renombrado a `requestAgente` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const peticionAgente = requestAgente;
;
