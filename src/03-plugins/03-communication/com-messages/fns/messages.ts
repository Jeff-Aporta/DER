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
import type { ContenidoMensaje, MessageVersion } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";
import { compararIndices, childIndex, parentIndex, segmentosIndice } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";
import { PAGINA_MAXIMA, PAGINA_POR_DEFECTO } from "../schemas.ts";
import type { EditarMensajeInput, FuenteMensajes, LlaveMensaje, Mensaje, MensajeConRespuestas, MensajeNodo, PageOptions, Pagina, PaginaMensajes, PublicarMensajeInput } from "../schemas.ts";

/** Normaliza el contenido: un texto suelto se convierte en la primera versión del historial. */
export function historialDe(valor: unknown, fhcre: string, adjuntos: string[] = []): ContenidoMensaje {
  if (typeof valor === "string") return [{ contenido: valor, fhcre, adjuntos }];
  if (Array.isArray(valor)) return valor.map((v) => (typeof v === "string" ? { contenido: v, fhcre, adjuntos: [] } : (v as MessageVersion)));
  return [];
}

/** Página y tamaño saneados (1–100; 10 por defecto). */
export function paginaDeMensajes(o?: PageOptions): Pagina {
  const page = Math.max(1, Math.trunc(Number(o?.page ?? 1)) || 1);
  const pageSize = Math.min(PAGINA_MAXIMA, Math.max(1, Math.trunc(Number(o?.pageSize ?? PAGINA_POR_DEFECTO)) || PAGINA_POR_DEFECTO));
  return { page, pageSize };
}

/** El índice siguiente en el hilo: el primer nivel usa 0, 1, 2… y una respuesta cuelga del padre (10 → 10.0, 10.1…). */
export function nextIndex(indices: string[], padre: string | null): string {
  const nivel = padre ? segmentosIndice(padre).length : 0;
  let mayor = -1;
  for (const indice of indices) {
    const segs = segmentosIndice(indice);
    if (segs.length !== nivel + 1) continue;
    if (padre && segs.slice(0, nivel).join(".") !== padre) continue;
    mayor = Math.max(mayor, segs[nivel] ?? 0);
  }
  return childIndex(padre, mayor + 1);
}

/** Las filas del hilo (espacio + referencia), en el orden del índice. */
export async function threadRows(fuente: FuenteMensajes, tdespacio: string, iref: string): Promise<Mensaje[]> {
  const filas = await fuente.consultar({ where: { tdespacio, iref } });
  return [...filas].sort((a, b) => compararIndices(String(a.imensaje), String(b.imensaje)));
}

/** El índice siguiente del hilo (lo calcula el servidor al publicar: el primer hueco libre del padre). */
export async function siguienteIndice(fuente: FuenteMensajes, tdespacio: string, iref: string, padre: string | null): Promise<string> {
  const filas = await threadRows(fuente, tdespacio, iref);
  return nextIndex(filas.map((f) => String(f.imensaje)), padre);
}

/**
 * Un NIVEL del hilo, paginado: las raíces (`padre` null) o las respuestas directas de un mensaje. Nunca trae el árbol:
 * primero los índices del nivel (columna liviana), luego solo las filas de la página y el conteo de sus respuestas.
 * Raíces: lo más reciente primero (como un muro); respuestas: en orden de llegada (como una conversación).
 */
export async function nivelDelHilo(fuente: FuenteMensajes, tdespacio: string, iref: string, padre: string | null, o?: PageOptions): Promise<PaginaMensajes> {
  const { page, pageSize } = paginaDeMensajes(o);
  const indices = (await fuente.consultar({ where: { tdespacio, iref, indexcita: padre, bactivo: true }, select: ["imensaje"] })).map((f) => String(f.imensaje));
  indices.sort(compararIndices);
  if (padre === null) indices.reverse();
  const tramo = indices.slice((page - 1) * pageSize, page * pageSize);
  if (!tramo.length) return { filas: [], total: indices.length, page, pageSize };
  const filas = await fuente.consultar({ where: { tdespacio, iref, imensaje: tramo }, pageSize: tramo.length });
  const hijos = (await fuente.consultar({ where: { tdespacio, iref, indexcita: tramo, bactivo: true }, select: ["indexcita"] })).map((f) => String(f.indexcita));
  const cuenta = new Map<string, number>();
  for (const h of hijos) cuenta.set(h, (cuenta.get(h) ?? 0) + 1);
  const porIndice = new Map(filas.map((f) => [String(f.imensaje), f]));
  const salida: MensajeConRespuestas[] = [];
  for (const i of tramo) {
    const fila = porIndice.get(i);
    if (fila) salida.push({ ...fila, respuestas: cuenta.get(i) ?? 0 });
  }
  return { filas: salida, total: indices.length, page, pageSize };
}

/** Publica en el hilo (el índice lo calcula el servidor). `sesion` es el autor si el input no trae `iusuario`. */
export async function publicarMensaje(fuente: FuenteMensajes, input: PublicarMensajeInput, sesion: string | null, fecha: string): Promise<Mensaje> {
  const padre = input.indexcita ?? null;
  const imensaje = await siguienteIndice(fuente, input.tdespacio, input.iref, padre);
  return fuente.crear({
    tdespacio: input.tdespacio,
    iref: input.iref,
    imensaje,
    jcontenido: [{ contenido: input.contenido, fhcre: input.fhcre ?? fecha, adjuntos: input.adjuntos ?? [] }],
    indexcita: padre,
    bactivo: true,
    iusuario: input.iusuario ?? sesion,
    qtotalrespuestas: null,
  });
}

/** Agrega una versión al historial del mensaje (lo anterior nunca se pierde: la última es la vigente). */
export async function editarMensaje(fuente: FuenteMensajes, llave: LlaveMensaje, input: EditarMensajeInput, fecha: string): Promise<Mensaje> {
  const actual = await fuente.leer(llave);
  if (!actual) throw new NotFoundError("El mensaje no existe");
  const historial: ContenidoMensaje = [...(actual.jcontenido ?? []), { contenido: input.contenido, fhcre: input.fhcre ?? fecha, adjuntos: input.adjuntos ?? [] }];
  return fuente.actualizar(llave, { jcontenido: historial });
}

/** El hilo completo en árbol: el primer nivel y las respuestas anidadas. */
export async function hiloDeMensajes(fuente: FuenteMensajes, tdespacio: string, iref: string): Promise<MensajeNodo[]> {
  const filas = await threadRows(fuente, tdespacio, iref);
  const nodos = new Map<string, MensajeNodo>();
  for (const f of filas) nodos.set(String(f.imensaje), { ...f, hijos: [] });
  const raices: MensajeNodo[] = [];
  for (const nodo of nodos.values()) {
    const padre = parentIndex(String(nodo.imensaje));
    const contenedor = padre ? nodos.get(padre) : undefined;
    if (contenedor) contenedor.hijos.push(nodo);
    else raices.push(nodo);
  }
  return raices;
}

/** Un mensaje por su llave (`null` si no existe). */
export function threadMessage(fuente: FuenteMensajes, tdespacio: string, iref: string, imensaje: string): Promise<Mensaje | null> {
  return fuente.leer({ tdespacio, iref, imensaje });
}

/** La baja es lógica: el mensaje se oculta (`bactivo` false) y la fila se conserva. */
export async function retirarMensaje(fuente: FuenteMensajes, tdespacio: string, iref: string, imensaje: string): Promise<Mensaje | null> {
  const actual = await fuente.leer({ tdespacio, iref, imensaje });
  if (!actual) return null;
  return fuente.actualizar({ tdespacio, iref, imensaje }, { bactivo: false });
}

/** La referencia que pide la ruta (`tdespacio` e `iref`): 400 si falta alguna. */
export function referenciaDe(query: URLSearchParams): { tdespacio: string; iref: string } {
  const tdespacio = query.get("tdespacio") ?? "";
  const iref = query.get("iref") ?? "";
  if (!tdespacio || !iref) throw new ValidationError("Faltan tdespacio o iref");
  return { tdespacio, iref };
}

/** La referencia y el padre de un mensaje (las respuestas de un hilo): 400 si falta alguno. */
export function referenciaDePadre(query: URLSearchParams): { tdespacio: string; iref: string; padre: string } {
  const { tdespacio, iref } = referenciaDe(query);
  const padre = query.get("padre") ?? "";
  if (!padre) throw new ValidationError("Faltan tdespacio, iref o padre");
  return { tdespacio, iref, padre };
}

/** Las opciones de página de la ruta (el tamaño por defecto es el del plugin). */
export function optionsOf(query: URLSearchParams): PageOptions {
  return { page: Number(query.get("page") ?? 1), pageSize: Number(query.get("pageSize") ?? PAGINA_POR_DEFECTO) };
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `nextIndex` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const indiceSiguiente = nextIndex;
/** @deprecated Renombrado a `threadRows` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const filasDelHilo = threadRows;
/** @deprecated Renombrado a `threadMessage` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const mensajeDeHilo = threadMessage;
/** @deprecated Renombrado a `optionsOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const opcionesDe = optionsOf;
