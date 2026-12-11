/**
 * fns/estado.ts (plugin `disparadores`) — el ESTADO de cada disparador (su CURSOR): la tabla del plugin.
 *
 * El cursor dice hasta dónde se atendió (`ultimo_id`) y cuándo fue la última entrega (`ultima_entrega`, de donde se
 * mide la ventana). Vive en la base: sobrevive a los reinicios y a los despliegues.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/disparadores.md
 */
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ctrl, filas, porPk } from "@Jeff-Aporta/DER/src/03-plugins/00-common/tablas.ts";
import type { CursorDisparador, Disparador } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/schemas.ts";
import { COL_ENTIDAD, COL_ENTREGAS, COL_FHCRE_DISPARADOR, COL_FHCRE_ORIGEN, COL_NOMBRE, COL_ULTIMA_ENTREGA, COL_ULTIMA_FECHA, COL_ULTIMO_ID } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/schemas.ts";
import { columnaIdDe, ultimoIdDe } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-disparadores/fns/origen.ts";

/** La fecha de una fila, en ISO (o `null` si no la hay). */
function fecha(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** La fila del estado, como cursor. */
function deCursor(f: Record<string, unknown>): CursorDisparador {
  const ultimo = f[COL_ULTIMO_ID];
  return {
    nombre: String(f[COL_NOMBRE] ?? ""),
    entidad: String(f[COL_ENTIDAD] ?? ""),
    ultimo_id: ultimo === null || ultimo === undefined ? null : String(ultimo),
    ultima_fecha: fecha(f[COL_ULTIMA_FECHA]),
    ultima_entrega: fecha(f[COL_ULTIMA_ENTREGA]),
    entregas: Number(f[COL_ENTREGAS] ?? 0),
    fhcre: fecha(f[COL_FHCRE_DISPARADOR]) ?? "",
  };
}

/**
 * El cursor de un disparador (lo crea si no existe). Al armarlo, el cursor empieza en el FINAL de la entidad: así sólo
 * cuentan los registros que llegan después. Con `incluirActuales`, el cursor empieza vacío y se entrega también lo
 * que ya había.
 */
export async function cursorDe(p: ServerPlugin, d: Disparador, c: ServerController<any> | null): Promise<CursorDisparador> {
  const previo = await porPk<Record<string, unknown>>(p, "disparadores", { [COL_NOMBRE]: d.nombre });
  if (previo) return deCursor(previo);
  const col = c ? columnaIdDe(c) : "id";
  const ultimo = d.incluirActuales || !c ? null : await ultimoIdDe(c, col);
  const nuevo = {
    [COL_NOMBRE]: d.nombre,
    [COL_ENTIDAD]: d.entidad,
    [COL_ULTIMO_ID]: ultimo,
    [COL_ULTIMA_FECHA]: null,
    [COL_ULTIMA_ENTREGA]: null,
    [COL_ENTREGAS]: 0,
    [COL_FHCRE_DISPARADOR]: new Date(),
  };
  const tabla = ctrl(p, "disparadores");
  await tabla.post(tabla.pojo(nuevo));
  return deCursor(nuevo);
}

/** Avanza el cursor tras una entrega (lo que se entregó ya no vuelve a salir). */
export async function avanzaCursor(p: ServerPlugin, cursor: CursorDisparador, registros: Record<string, unknown>[], col: string, momento: Date): Promise<void> {
  const ultimo = registros.length ? registros[registros.length - 1]?.[col] : null;
  const creado = registros.length ? fecha(registros[registros.length - 1]?.[COL_FHCRE_ORIGEN]) : null;
  const tabla = ctrl(p, "disparadores");
  await tabla.put(tabla.pojo({
    [COL_NOMBRE]: cursor.nombre,
    [COL_ENTIDAD]: cursor.entidad,
    [COL_ULTIMO_ID]: ultimo === null || ultimo === undefined ? cursor.ultimo_id : String(ultimo),
    [COL_ULTIMA_FECHA]: creado ?? cursor.ultima_fecha,
    [COL_ULTIMA_ENTREGA]: momento,
    [COL_ENTREGAS]: cursor.entregas + 1,
    [COL_FHCRE_DISPARADOR]: cursor.fhcre,
  }));
}

/** Los cursores de todos los disparadores (el estado de la tabla). */
export async function cursoresDe(p: ServerPlugin): Promise<CursorDisparador[]> {
  const ls = await filas<Record<string, unknown>>(p, "disparadores", {});
  return ls.map(deCursor);
}
