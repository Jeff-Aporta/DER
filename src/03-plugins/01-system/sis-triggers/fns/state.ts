/**
 * fns/state.ts (plugin `disparadores`) — el ESTADO de cada disparador (su CURSOR): la tabla del plugin.
 *
 * El cursor dice hasta dónde se atendió (`ultimo_id`) y cuándo fue la última entrega (`ultima_entrega`, de donde se
 * mide la ventana). Vive en la base: sobrevive a los reinicios y a los despliegues.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/disparadores.md
 */
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ctrl, rows, porPk } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { CursorTrigger, Disparador } from "../schemas.ts";
import { COL_ENTITY, COL_DELIVERIES, COL_FHCRE_TRIGGER, COL_FHCRE_ORIGIN, COL_NAME, COL_ULTIMA_DELIVERY, COL_ULTIMA_DATE, COL_LAST_ID } from "../schemas.ts";
import { idColumnOf, lastIdOf } from "./origin.ts";

/** La fecha de una fila, en ISO (o `null` si no la hay). */
function date(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** La fila del estado, como cursor. */
function ofCursor(f: Record<string, unknown>): CursorTrigger {
  const last = f[COL_LAST_ID];
  return {
    nombre: String(f[COL_NAME] ?? ""),
    entidad: String(f[COL_ENTITY] ?? ""),
    ultimo_id: last === null || last === undefined ? null : String(last),
    ultima_fecha: date(f[COL_ULTIMA_DATE]),
    ultima_entrega: date(f[COL_ULTIMA_DELIVERY]),
    entregas: Number(f[COL_DELIVERIES] ?? 0),
    fhcre: date(f[COL_FHCRE_TRIGGER]) ?? "",
  };
}

/**
 * El cursor de un disparador (lo crea si no existe). Al armarlo, el cursor empieza en el FINAL de la entidad: así sólo
 * cuentan los registros que llegan después. Con `incluirActuales`, el cursor empieza vacío y se entrega también lo
 * que ya había.
 */
export async function cursorOf(p: ServerPlugin, d: Disparador, c: ServerController<any> | null): Promise<CursorTrigger> {
  const previo = await porPk<Record<string, unknown>>(p, "disparadores", { [COL_NAME]: d.nombre });
  if (previo) return ofCursor(previo);
  const col = c ? idColumnOf(c) : "id";
  const last = d.incluirActuales || !c ? null : await lastIdOf(c, col);
  const nuevo = {
    [COL_NAME]: d.nombre,
    [COL_ENTITY]: d.entidad,
    [COL_LAST_ID]: last,
    [COL_ULTIMA_DATE]: null,
    [COL_ULTIMA_DELIVERY]: null,
    [COL_DELIVERIES]: 0,
    [COL_FHCRE_TRIGGER]: new Date(),
  };
  const table = ctrl(p, "disparadores");
  await table.post(table.pojo(nuevo));
  return ofCursor(nuevo);
}
/** @deprecated Renombrado a `cursorOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const cursorDe = cursorOf;


/** Avanza el cursor tras una entrega (lo que se entregó ya no vuelve a salir). */
export async function advanceCursor(p: ServerPlugin, cursor: CursorTrigger, records: Record<string, unknown>[], col: string, moment: Date): Promise<void> {
  const last = records.length ? records[records.length - 1]?.[col] : null;
  const creado = records.length ? date(records[records.length - 1]?.[COL_FHCRE_ORIGIN]) : null;
  const table = ctrl(p, "disparadores");
  await table.put(table.pojo({
    [COL_NAME]: cursor.nombre,
    [COL_ENTITY]: cursor.entidad,
    [COL_LAST_ID]: last === null || last === undefined ? cursor.ultimo_id : String(last),
    [COL_ULTIMA_DATE]: creado ?? cursor.ultima_fecha,
    [COL_ULTIMA_DELIVERY]: moment,
    [COL_DELIVERIES]: cursor.entregas + 1,
    [COL_FHCRE_TRIGGER]: cursor.fhcre,
  }));
}
/** @deprecated Renombrado a `advanceCursor` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const avanzaCursor = advanceCursor;


/** Los cursores de todos los disparadores (el estado de la tabla). */
export async function cursoresOf(p: ServerPlugin): Promise<CursorTrigger[]> {
  const ls = await rows<Record<string, unknown>>(p, "disparadores", {});
  return ls.map(ofCursor);
}
/** @deprecated Renombrado a `cursoresOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const cursoresDe = cursoresOf;

