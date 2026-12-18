/**
 * fns/server.ts (plugin `disparadores`) — la LÓGICA del SERVER del plugin: lo que instala y lo que opera.
 *
 * Aquí vive el `setup` (los verbos del plugin y las tareas programadas). El `server.ts` sólo lo CABLEA.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/disparadores.md
 */
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { CursorTrigger, TriggersConfig, ResultTrigger } from "../schemas.ts";
import { TASK_EXECUTE } from "../schemas.ts";
import { cursoresOf } from "./state.ts";
import { ejecutaTriggers } from "./execute.ts";

/** La configuración ya validada del plugin. */
function cfgOf(p: ServerPlugin): TriggersConfig { return p.cfg as TriggersConfig; }

/** Instala el plugin en el server: los verbos del plugin y las tareas programadas. */
export function instalaTriggers(this: ServerPlugin): void {
  const cfg = cfgOf(this);
  /** Ejecuta los disparadores ahora (lo que el host programa y lo que se puede pedir por HTTP). */
  this["ejecutar"] = async (): Promise<ResultTrigger[]> => {
    return await ejecutaTriggers(this, new Date());
  };
  /** El mismo verbo de la ruta, pero en el server (sin HTTP): `POST disparadores/ejecutar`. */
  this["ejecutarDisparadores"] = async (): Promise<{ resultados: ResultTrigger[] }> => {
    return { resultados: await ejecutaTriggers(this, new Date()) };
  };
  /** El mismo verbo de la ruta, pero en el server (sin HTTP): `GET disparadores/estado`. */
  this["estadoDisparadores"] = async (): Promise<CursorTrigger[]> => { return await cursoresOf(this); };
  /** Las tareas programadas del plugin (la que ejecuta los disparadores). */
  this["tareas"] = () => [
    { nombre: TASK_EXECUTE, cron: cfg.cron, handler: () => this["ejecutar"]() },
  ];
}
