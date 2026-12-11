/**
 * fns/rutas.ts (plugin `disparadores`) — la LÓGICA de las rutas del plugin: ejecutar los disparadores y ver su estado.
 *
 * El `server.ts` sólo los CABLEA: cada `path` apunta a una función de aquí (`this` = el plugin armado).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/disparadores.md
 */
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { CursorDisparador, ResultadoDisparador } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/schemas.ts";
import { cursoresDe } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/fns/estado.ts";
import { ejecutaDisparadores } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/fns/ejecutar.ts";

/** `POST disparadores/ejecutar`: ejecuta los disparadores (lo nuevo, agrupado por ventana) y dice qué pasó con cada uno. */
export async function rutaEjecutarDisparadores(this: ServerPlugin): Promise<{ resultados: ResultadoDisparador[] }> {
  const resultados = await ejecutaDisparadores(this, new Date());
  return { resultados };
}

/** `GET disparadores/estado`: el cursor de cada disparador (hasta dónde se atendió y cuántas entregas hizo). */
export async function rutaEstadoDisparadores(this: ServerPlugin): Promise<CursorDisparador[]> {
  return await cursoresDe(this);
}
