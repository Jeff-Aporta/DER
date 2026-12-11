/**
 * fns/servidor.ts (plugin `disparadores`) — la LÓGICA del SERVER del plugin: lo que instala y lo que opera.
 *
 * Aquí vive el `setup` (los verbos del plugin y las tareas programadas). El `server.ts` sólo lo CABLEA.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/disparadores.md
 */
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { CursorDisparador, DisparadoresConfig, ResultadoDisparador } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/schemas.ts";
import { TAREA_EJECUTAR } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/schemas.ts";
import { cursoresDe } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/fns/estado.ts";
import { ejecutaDisparadores } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/fns/ejecutar.ts";

/** La configuración ya validada del plugin. */
function cfgDe(p: ServerPlugin): DisparadoresConfig {
  return p.cfg as DisparadoresConfig;
}

/** Instala el plugin en el server: los verbos del plugin y las tareas programadas. */
export function instalaDisparadores(this: ServerPlugin): void {
  const cfg = cfgDe(this);
  /** Ejecuta los disparadores ahora (lo que el host programa y lo que se puede pedir por HTTP). */
  this["ejecutar"] = async (): Promise<ResultadoDisparador[]> => {
    return await ejecutaDisparadores(this, new Date());
  };
  /** El mismo verbo de la ruta, pero en el server (sin HTTP): `POST disparadores/ejecutar`. */
  this["ejecutarDisparadores"] = async (): Promise<{ resultados: ResultadoDisparador[] }> => {
    return { resultados: await ejecutaDisparadores(this, new Date()) };
  };
  /** El mismo verbo de la ruta, pero en el server (sin HTTP): `GET disparadores/estado`. */
  this["estadoDisparadores"] = async (): Promise<CursorDisparador[]> => {
    return await cursoresDe(this);
  };
  /** Las tareas programadas del plugin (la que ejecuta los disparadores). */
  this["tareas"] = () => [
    { nombre: TAREA_EJECUTAR, cron: cfg.cron, handler: () => this["ejecutar"]() },
  ];
}
