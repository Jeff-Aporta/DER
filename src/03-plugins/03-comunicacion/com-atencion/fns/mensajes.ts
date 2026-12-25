/**
 * fns/mensajes.ts (plugin de atención) — ARMAR Y GUARDAR un mensaje: la cabecera y sus tablas de detalle entran juntas (una
 * transacción) y salen en una sola lectura, ya con la forma del contrato.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/atencion.md
 */
import type { ColumnDef, QuerySpecShape } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { COLUMNAS_ARCHIVO, COLUMNAS_COBRO, COLUMNAS_CONTACTO, COLUMNAS_ENTREGA, COLUMNAS_FUENTE, COLUMNAS_MENSAJE_ATENCION, COLUMNAS_OPCION, COLUMNAS_PROPUESTA, COLUMNAS_REACCION_ATENCION, COLUMNAS_TEXTO, COLUMNAS_UBICACION, estadoDeEntregas, tipoDe, VERSION_MENSAJE } from "../contrato/index.ts";
import type { Contenido, MensajeAtencion } from "../contrato/index.ts";
import type { AlmacenAtencion, CabeceraMensaje, EntranteInput, ExtrasMensaje } from "../schemas.ts";
import { INCLUYE_MENSAJE } from "../schemas.ts";

/** Fecha en ISO (texto o Date, según el motor). */
const isoOf = (v: unknown): string => (v instanceof Date ? v : new Date(String(v))).toISOString();

/** Los campos de una tabla, con sus horas en ISO y `null` donde no hay dato. */
function plain(row: Record<string, unknown>, columns: Record<string, ColumnDef>, without: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, c] of Object.entries(columns)) {
    if (without.includes(k)) continue;
    const v = row[k] ?? null;
    out[k] = v !== null && c.type === "datetime" ? isoOf(v) : v;
  }
  return out;
}

const rowsOf = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v : v ? [v] : []) as Record<string, unknown>[];

/** Una lista de detalles, en su orden. */
const many = (v: unknown, columns: Record<string, ColumnDef>, without: readonly string[] = ["imensaje"]): Record<string, unknown>[] =>
  rowsOf(v).map((x) => plain(x, columns, without)).sort((a, b) => Number(a["orden"] ?? 0) - Number(b["orden"] ?? 0) || Number(a["intento"] ?? 0) - Number(b["intento"] ?? 0));

const one = (v: unknown, columns: Record<string, ColumnDef>): Record<string, unknown> | null => many(v, columns)[0] ?? null;

/** Lo que de un texto derivado no sale: su sitio en la cola y a quién pertenece. */
const TEXT_INTERNALS = ["id", "iempresa", "ichat", "imensaje", "intentos", "proximo", "fhcre", "fhact"];

/** Una fila con sus relaciones, con la forma del contrato. */
function toMessage(row: Record<string, unknown>): MensajeAtencion {
  return {
    ...plain(row, COLUMNAS_MENSAJE_ATENCION, ["jcrudo"]),
    archivos: many(row["archivos"], COLUMNAS_ARCHIVO),
    opciones: many(row["opciones"], COLUMNAS_OPCION),
    cobro: one(row["cobro"], COLUMNAS_COBRO),
    ubicacion: one(row["ubicacion"], COLUMNAS_UBICACION),
    contactos: many(row["contactos"], COLUMNAS_CONTACTO),
    reaccion: one(row["reaccion"], COLUMNAS_REACCION_ATENCION),
    entregas: many(row["entregas"], COLUMNAS_ENTREGA, ["imensaje", "iempresa"]),
    propuesta: one(row["propuesta"], COLUMNAS_PROPUESTA),
    textos: many(row["textos"], COLUMNAS_TEXTO, TEXT_INTERNALS),
    fuentes: many(row["fuentes"], COLUMNAS_FUENTE),
  } as MensajeAtencion;
}

/** Los mensajes que cumplen la consulta, armados (una sola lectura SQL). */
export async function readMessages(p: AlmacenAtencion, spec: QuerySpecShape): Promise<MensajeAtencion[]> {
  return (await p.controllers["mensajes"]!.query({ ...spec, include: INCLUYE_MENSAJE })).map(toMessage);
}

/** Un mensaje por su id. */
export async function messageById(p: AlmacenAtencion, id: string): Promise<MensajeAtencion | null> {
  return (await readMessages(p, { where: { id }, pageSize: 1 }))[0] ?? null;
}

/** El mensaje de esta empresa que el canal conoce por ese identificador. */
export async function messageByExternal(p: AlmacenAtencion, iempresa: string, iexterno: string): Promise<MensajeAtencion | null> {
  const [entrega] = await p.controllers["entregas"]!.query({ where: { iempresa, iexterno }, pageSize: 1 });
  return entrega ? await messageById(p, String(entrega["imensaje"])) : null;
}

const numbered = (items: readonly object[] | undefined): Record<string, unknown>[] => (items ?? []).map((x, i) => ({ ...x, orden: i + 1 }));

/** Las filas de detalle de un contenido, con el nombre de su relación. */
function detailRows(c: Partial<Contenido>): Record<string, unknown> {
  return {
    archivos: numbered(c.archivos),
    opciones: numbered(c.opciones),
    ...(c.cobro ? { cobro: c.cobro } : {}),
    ...(c.ubicacion ? { ubicacion: c.ubicacion } : {}),
    contactos: numbered(c.contactos),
    ...(c.reaccion ? { reaccion: c.reaccion } : {}),
  };
}

/** Guarda un mensaje nuevo con todo lo que lleva y lo devuelve armado. */
export async function createMessage(p: AlmacenAtencion, head: CabeceraMensaje, content: Partial<Contenido>, extras: ExtrasMensaje = {}): Promise<MensajeAtencion> {
  await p.controllers["mensajes"]!.post({
    ...head,
    v: VERSION_MENSAJE,
    tipo: head.tipo ?? tipoDe(content),
    texto: content.texto ?? null,
    ireply: content.ireply ?? null,
    ...detailRows(content),
    entregas: (extras.entregas ?? []).map((e) => ({ ...e, iempresa: head.iempresa })),
    ...(extras.propuesta ? { propuesta: extras.propuesta } : {}),
    fuentes: numbered(extras.fuentes),
  });
  return (await messageById(p, head.id))!;
}

/**
 * Pone al mensaje el estado y la hora que dicen sus envíos. Si otro aviso los cambió mientras tanto, repite: la cabecera
 * nunca se queda con una lectura vieja.
 */
export async function settleMessage(p: AlmacenAtencion, id: string): Promise<void> {
  const read = async (): Promise<Record<string, unknown> | null> => {
    const m = await messageById(p, id);
    const estado = m && estadoDeEntregas(m.entregas);
    if (!m || !estado) return null;
    const sent = m.entregas.flatMap((e) => e.fhenviado ? [e.fhenviado] : []).sort();
    return { estado, fhenvio: sent[0] ?? null };
  };
  let wanted = await read();
  for (let i = 0; wanted && i < 5; i++) {
    await p.controllers["mensajes"]!.change({ id }, wanted);
    const again = await read();
    if (JSON.stringify(again) === JSON.stringify(wanted)) return;
    wanted = again;
  }
}

/** Marca la opción que eligió el cliente (la última elección manda) y devuelve si existía. */
export async function markChoice(p: AlmacenAtencion, ichat: string, choice: NonNullable<EntranteInput["mensaje"]["elige"]>, irespuesta: string, fh: string): Promise<boolean> {
  const asked = await messageById(p, choice.imensaje);
  if (!asked || asked.ichat !== ichat || !asked.opciones.some((o) => o.orden === choice.orden)) return false;
  const options = p.controllers["opciones"]!;
  await options.change({ imensaje: asked.id, elegida: true }, { elegida: false, irespuesta: null, via: null, fheleccion: null });
  return await options.change({ imensaje: asked.id, orden: choice.orden }, { elegida: true, irespuesta, via: choice.via ?? null, fheleccion: fh }) > 0;
}
