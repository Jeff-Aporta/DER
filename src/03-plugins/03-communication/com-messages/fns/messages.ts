/**
 * fns/messages.ts (plugin de mensajes) — la LÓGICA del hilo: las reglas del mensaje y las operaciones de negocio
 * sobre la fuente de datos que el server cablea. Sin SQL ni HTTP: el server arma la fuente (su controller) y aquí
 * se decide.
 *
 * `fns/metrics.ts` es la parte de SOLO server (la columna virtual) y `fns/source.ts` el puente con el server.
 *
 * - El índice: `0`, `1`… en el primer nivel; la respuesta a `10` es `10.0`, `10.1`… (la lógica del índice ya vive en
 *   `00-common/social.ts`: aquí no se reimplementa, se usa).
 * - El historial: `jcontenido` guarda las versiones; la última es la vigente y lo anterior nunca se pierde.
 * - La paginación: por NIVELES (raíces, luego las respuestas de cada mensaje), nunca el árbol entero.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mensajes.md
 */
import { NotFoundError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ContentMessage, MessageVersion } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";
import { compareIndices, childIndex, parentIndex, segmentosIndex } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";
import { PAGE_MAXIMA, PAGE_POR_DEFAULT } from "../schemas.ts";
import type { EditarMessageInput, SourceMessages, LlaveMessage, Message, MessageConRespuestas, MessageNode, PageOptions, Page, PageMessages, PublishMessageInput } from "../schemas.ts";

/** Normaliza el contenido: un texto suelto se convierte en la primera versión del historial. */
export function historyOf(value: unknown, fhcre: string, adjuntos: string[] = []): ContentMessage {
  if (typeof value === "string") return [{ contenido: value, fhcre, adjuntos }];
  if (Array.isArray(value)) return value.map((v) => (typeof v === "string" ? { contenido: v, fhcre, adjuntos: [] } : (v as MessageVersion)));
  return [];
}
/** @deprecated Renombrado a `historyOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const historialDe = historyOf;


/** Página y tamaño saneados (1–100; 10 por defecto). */
export function pageOfMessages(o?: PageOptions): Page {
  const page = Math.max(1, Math.trunc(Number(o?.page ?? 1)) || 1);
  const pageSize = Math.min(PAGE_MAXIMA, Math.max(1, Math.trunc(Number(o?.pageSize ?? PAGE_POR_DEFAULT)) || PAGE_POR_DEFAULT));
  return { page, pageSize };
}
/** @deprecated Renombrado a `pageOfMessages` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const paginaDeMensajes = pageOfMessages;


/** El índice siguiente en el hilo: el primer nivel usa 0, 1, 2… y una respuesta cuelga del padre (10 → 10.0, 10.1…). */
export function nextIndex(indices: string[], parent: string | null): string {
  const nivel = parent ? segmentosIndex(parent).length : 0;
  let mayor = -1;
  for (const index of indices) {
    const segs = segmentosIndex(index);
    if (segs.length !== nivel + 1) continue;
    if (parent && segs.slice(0, nivel).join(".") !== parent) continue;
    mayor = Math.max(mayor, segs[nivel] ?? 0);
  }
  return childIndex(parent, mayor + 1);
}

/** Las filas del hilo (espacio + referencia), en el orden del índice. */
export async function threadRows(source: SourceMessages, tdespacio: string, iref: string): Promise<Message[]> {
  const rows = await source.consultar({ where: { tdespacio, iref } });
  return [...rows].sort((a, b) => compareIndices(String(a.imensaje), String(b.imensaje)));
}

/** El índice siguiente del hilo (lo calcula el servidor al publicar: el primer hueco libre del padre). */
export async function siguienteIndex(source: SourceMessages, tdespacio: string, iref: string, parent: string | null): Promise<string> {
  const rows = await threadRows(source, tdespacio, iref);
  return nextIndex(rows.map((f) => String(f.imensaje)), parent);
}
/** @deprecated Renombrado a `siguienteIndex` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const siguienteIndice = siguienteIndex;


/**
 * Un NIVEL del hilo, paginado: las raíces (`padre` null) o las respuestas directas de un mensaje. Nunca trae el árbol:
 * primero los índices del nivel (columna liviana), luego solo las filas de la página y el conteo de sus respuestas.
 * Raíces: lo más reciente primero (como un muro); respuestas: en orden de llegada (como una conversación).
 */
export async function nivelOfThread(source: SourceMessages, tdespacio: string, iref: string, parent: string | null, o?: PageOptions): Promise<PageMessages> {
  const { page, pageSize } = pageOfMessages(o);
  const indices = (await source.consultar({ where: { tdespacio, iref, indexcita: parent, bactivo: true }, select: ["imensaje"] })).map((f) => String(f.imensaje));
  indices.sort(compareIndices);
  if (parent === null) indices.reverse();
  const tramo = indices.slice((page - 1) * pageSize, page * pageSize);
  if (!tramo.length) return { filas: [], total: indices.length, page, pageSize };
  const rows = await source.consultar({ where: { tdespacio, iref, imensaje: tramo }, pageSize: tramo.length });
  const hijos = (await source.consultar({ where: { tdespacio, iref, indexcita: tramo, bactivo: true }, select: ["indexcita"] })).map((f) => String(f.indexcita));
  const account = new Map<string, number>();
  for (const h of hijos) account.set(h, (account.get(h) ?? 0) + 1);
  const porIndex = new Map(rows.map((f) => [String(f.imensaje), f]));
  const salida: MessageConRespuestas[] = [];
  for (const i of tramo) {
    const row = porIndex.get(i);
    if (row) salida.push({ ...row, respuestas: account.get(i) ?? 0 });
  }
  return { filas: salida, total: indices.length, page, pageSize };
}
/** @deprecated Renombrado a `nivelOfThread` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const nivelDelHilo = nivelOfThread;


/** Publica en el hilo (el índice lo calcula el servidor). `sesion` es el autor si el input no trae `iusuario`. */
export async function publishMessage(source: SourceMessages, input: PublishMessageInput, session: string | null, date: string): Promise<Message> {
  const parent = input.indexcita ?? null;
  const imensaje = await siguienteIndex(source, input.tdespacio, input.iref, parent);
  return source.crear({
    tdespacio: input.tdespacio,
    iref: input.iref,
    imensaje,
    jcontenido: [{ contenido: input.contenido, fhcre: input.fhcre ?? date, adjuntos: input.adjuntos ?? [] }],
    indexcita: parent,
    bactivo: true,
    iusuario: input.iusuario ?? session,
    qtotalrespuestas: null,
  });
}
/** @deprecated Renombrado a `publishMessage` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const publicarMensaje = publishMessage;


/** Agrega una versión al historial del mensaje (lo anterior nunca se pierde: la última es la vigente). */
export async function editarMessage(source: SourceMessages, llave: LlaveMessage, input: EditarMessageInput, date: string): Promise<Message> {
  const actual = await source.leer(llave);
  if (!actual) throw new NotFoundError("El mensaje no existe");
  const history: ContentMessage = [...(actual.jcontenido ?? []), { contenido: input.contenido, fhcre: input.fhcre ?? date, adjuntos: input.adjuntos ?? [] }];
  return source.actualizar(llave, { jcontenido: history });
}
/** @deprecated Renombrado a `editarMessage` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const editarMensaje = editarMessage;


/** El hilo completo en árbol: el primer nivel y las respuestas anidadas. */
export async function threadOfMessages(source: SourceMessages, tdespacio: string, iref: string): Promise<MessageNode[]> {
  const rows = await threadRows(source, tdespacio, iref);
  const nodos = new Map<string, MessageNode>();
  for (const f of rows) nodos.set(String(f.imensaje), { ...f, hijos: [] });
  const raices: MessageNode[] = [];
  for (const node of nodos.values()) {
    const parent = parentIndex(String(node.imensaje));
    const contenedor = parent ? nodos.get(parent) : undefined;
    if (contenedor) contenedor.hijos.push(node);
    else raices.push(node);
  }
  return raices;
}
/** @deprecated Renombrado a `threadOfMessages` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const hiloDeMensajes = threadOfMessages;


/** Un mensaje por su llave (`null` si no existe). */
export function threadMessage(source: SourceMessages, tdespacio: string, iref: string, imensaje: string): Promise<Message | null> {
  return source.leer({ tdespacio, iref, imensaje });
}

/** La baja es lógica: el mensaje se oculta (`bactivo` false) y la fila se conserva. */
export async function withdrawMessage(source: SourceMessages, tdespacio: string, iref: string, imensaje: string): Promise<Message | null> {
  const actual = await source.leer({ tdespacio, iref, imensaje });
  if (!actual) return null;
  return source.actualizar({ tdespacio, iref, imensaje }, { bactivo: false });
}
/** @deprecated Renombrado a `withdrawMessage` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const retirarMensaje = withdrawMessage;


/** La referencia que pide la ruta (`tdespacio` e `iref`): 400 si falta alguna. */
export function referenceOf(query: URLSearchParams): { tdespacio: string; iref: string } {
  const tdespacio = query.get("tdespacio") ?? "";
  const iref = query.get("iref") ?? "";
  if (!tdespacio || !iref) throw new ValidationError("Faltan tdespacio o iref");
  return { tdespacio, iref };
}
/** @deprecated Renombrado a `referenceOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const referenciaDe = referenceOf;


/** La referencia y el padre de un mensaje (las respuestas de un hilo): 400 si falta alguno. */
export function referenceOfParent(query: URLSearchParams): { tdespacio: string; iref: string; padre: string } {
  const { tdespacio, iref } = referenceOf(query);
  const parent = query.get("padre") ?? "";
  if (!parent) throw new ValidationError("Faltan tdespacio, iref o padre");
  return { tdespacio, iref, padre: parent };
}
/** @deprecated Renombrado a `referenceOfParent` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const referenciaDePadre = referenceOfParent;


/** Las opciones de página de la ruta (el tamaño por defecto es el del plugin). */
export function optionsOf(query: URLSearchParams): PageOptions {
  return { page: Number(query.get("page") ?? 1), pageSize: Number(query.get("pageSize") ?? PAGE_POR_DEFAULT) };
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `nextIndex` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const indexSiguiente = nextIndex
/** @deprecated Renombrado a `indexSiguiente` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const indiceSiguiente = indexSiguiente;
;
/** @deprecated Renombrado a `threadRows` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rowsOfThread = threadRows
/** @deprecated Renombrado a `rowsOfThread` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const filasDelHilo = rowsOfThread;
;
/** @deprecated Renombrado a `threadMessage` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const messageOfThread = threadMessage
/** @deprecated Renombrado a `messageOfThread` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const mensajeDeHilo = messageOfThread;
;
/** @deprecated Renombrado a `optionsOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const opcionesDe = optionsOf;
