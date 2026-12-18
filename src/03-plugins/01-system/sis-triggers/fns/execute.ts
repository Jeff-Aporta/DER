/**
 * fns/execute.ts (plugin `disparadores`) — la EJECUCIÓN de los disparadores: leer lo nuevo, agruparlo por la ventana y
 * entregarlo a la acción.
 *
 * El flujo de cada disparador: mira la entidad de origen → se queda con lo que hay después del cursor → si hay nuevos y
 * la ventana se ha cumplido, entrega la tanda (a la tool «lanzar-agente» o a la función del consumidor) → avanza el
 * cursor → llama al gancho «alResolver» del consumidor (p. ej. borrar el registro atendido).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/disparadores.md
 */
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { serviceOf } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { AdapterLanzarAgente, Disparador, TriggersConfig, BatchTrigger, ResultTrigger } from "../schemas.ts";
import { STATE_EN_WAIT, STATE_DELIVERED, STATE_ERROR, STATE_WITHOUT_NEW, MAX_RECORDS_BATCH, SERVICE_AGENTE, TIPO_CONSUMER } from "../schemas.ts";
import { lanzarAgente, agentRequest, touchesDeliver } from "./index.ts";
import { advanceCursor, cursorOf } from "./state.ts";
import { idColumnOf, controllerDe, newOf } from "./origin.ts";

/** La configuración ya validada del plugin. */
function cfgOf(p: ServerPlugin): TriggersConfig { return p.cfg as TriggersConfig; }

/** El mensaje de un fallo. */
function message(err: unknown): string { return err instanceof Error ? err.message : String(err); }

/** Ejecuta TODOS los disparadores del `cfg` (uno que falla no impide a los demás). */
export async function ejecutaTriggers(p: ServerPlugin, moment: Date): Promise<ResultTrigger[]> {
  const out: ResultTrigger[] = [];
  for (const d of cfgOf(p).disparadores) out.push(await ejecutaTrigger(p, d, moment));
  return out;
}
/** @deprecated Renombrado a `ejecutaTriggers` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ejecutaDisparadores = ejecutaTriggers;


/** Ejecuta un disparador: mira la entidad de origen, agrupa lo nuevo por ventana y lo entrega. */
async function ejecutaTrigger(p: ServerPlugin, d: Disparador, moment: Date): Promise<ResultTrigger> {
  const cfg = cfgOf(p);
  const c = controllerDe(d.entidad);
  if (!c) return { disparador: d.nombre, estado: STATE_ERROR, nuevos: 0, detalle: `no hay ninguna entidad «${d.entidad}»` };
  const windowMin = d.ventanaMin ?? cfg.ventanaMin;
  const limit = d.limite ?? MAX_RECORDS_BATCH;
  const cursor = await cursorOf(p, d, c);
  const records = await newOf(c, d.filtro ?? {}, cursor, limit);
  if (!records.length) return { disparador: d.nombre, estado: STATE_WITHOUT_NEW, nuevos: 0 };
  const primera = d.primeraInmediata ?? cfg.primeraInmediata;
  if (!touchesDeliver({ hayNuevos: true, ultimaEntrega: cursor.ultima_entrega, armado: cursor.fhcre, ventanaMin: windowMin, ahora: moment, primeraInmediata: primera })) {
    return { disparador: d.nombre, estado: STATE_EN_WAIT, nuevos: records.length };
  }
  const batch: BatchTrigger = {
    disparador: d.nombre,
    entidad: d.entidad,
    registros: records,
    ventanaMin: windowMin,
    ventanaDesde: cursor.ultima_entrega,
    entregada: moment.toISOString(),
  };
  try {
    await delivery(p, d, batch);
  } catch (err) {
    return { disparador: d.nombre, estado: STATE_ERROR, nuevos: records.length, detalle: message(err) };
  }
  await advanceCursor(p, cursor, records, idColumnOf(c), moment);
  if (d.alResolver) {
    try {
      await d.alResolver(batch);
    } catch (err) {
      console.error(`[disparadores] el gancho «alResolver» de «${d.nombre}» falló: ${message(err)}`);
    }
  }
  return { disparador: d.nombre, estado: STATE_DELIVERED, nuevos: records.length };
}

/** Entrega la tanda: la tool «lanzar-agente» (con el adaptador del consumidor) o la función del consumidor. */
async function delivery(p: ServerPlugin, d: Disparador, batch: BatchTrigger): Promise<void> {
  const action = d.accion;
  if (action.tipo === TIPO_CONSUMER) {
    await action.ejecutar(batch);
    return;
  }
  const adapter = serviceOf<AdapterLanzarAgente>(p, SERVICE_AGENTE);
  const result = await lanzarAgente(adapter, agentRequest(action, batch));
  if (!result.ok) throw new Error(result.detalle ?? "el agente no terminó bien");
}
