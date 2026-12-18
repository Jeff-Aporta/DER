/**
 * fns/routes.ts (plugin `disparadores`) — la LÓGICA de las rutas del plugin: ejecutar los disparadores y ver su estado.
 *
 * El `server.ts` sólo los CABLEA: cada `path` apunta a una función de aquí (`this` = el plugin armado).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/disparadores.md
 */
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { CursorTrigger, ResultTrigger } from "../schemas.ts";
import { cursoresOf } from "./state.ts";
import { ejecutaTriggers } from "./execute.ts";

/** `POST disparadores/ejecutar`: ejecuta los disparadores (lo nuevo, agrupado por ventana) y dice qué pasó con cada uno. */
export async function routeExecuteTriggers(this: ServerPlugin): Promise<{ resultados: ResultTrigger[] }> {
  const results = await ejecutaTriggers(this, new Date());
  return { resultados: results };
}

/** `GET disparadores/estado`: el cursor de cada disparador (hasta dónde se atendió y cuántas entregas hizo). */
export async function routeStateTriggers(this: ServerPlugin): Promise<CursorTrigger[]> {
  return await cursoresOf(this);
}
