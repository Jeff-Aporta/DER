/**
 * fns/salientes.ts (plugin de atención) — EL ESTADO DE LO QUE SALE: en camino, enviado, entregado, visto, sin confirmar o
 * no enviado. Vive en el server porque cada cambio es un UPDATE condicionado: la comparación y la escritura van juntas.
 *
 * - Un estado solo AVANZA: un aviso repetido o que llega tarde no hace nada. «Entregado» y «visto» son la prueba de que
 *   llegó y corrigen un `fallido` o un `sin_confirmar`.
 * - Reintentar reusa el MISMO mensaje: suma `intentos` y mueve `fhintento`. Dos reintentos a la vez producen una entrega.
 * - Un `fallido` se conserva mientras se pueda reintentar. Vencida la ventana de su chat (24 h desde lo último que escribió
 *   el cliente) se borra, y solo si `services.evidencia` confirma que no salió: si salió se corrige y, sin prueba, se queda.
 * - La limpieza vuelve a mirar el estado, el intento y la ventana al borrar: un reintento en marcha nunca se pierde.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/atencion.md
 */
import type { RawBuilder } from "kysely";
import { sql } from "kysely";
import { ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ctrl, filas, guardar, isoDe, ms, porPk } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { TareaProgramada } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { AvanceEstado, Canal, ChatAtencion, ClienteAtencion, DepuradosAtencion, EvidenciaEnvio, FilaDepurada, InterrumpidosAtencion, MensajeAtencion, OpcionesLimpieza, ReintentarInput, ReintentoResultado, VentanaChat } from "../schemas.ts";
import { ESTADOS_REINTENTABLES, ESTADOS_SALIDA, LOTE_LIMPIEZA, MINUTOS_EN_COLA, MOTIVO_INTERRUMPIDO, VENTANA_WA_HORAS, ZReintentar } from "../schemas.ts";
import { almacenDeAtencion } from "./contexto.ts";
import { cfgDeAtencion, deliveryFailure, propio, retryBlock, servicios, validado } from "./logica.ts";

/** Desde qué estados se puede pasar a cada uno. */
const FROM: Readonly<Record<string, readonly string[]>> = {
  enviado: ["pendiente", "sin_confirmar"],
  entregado: ["pendiente", "enviado", "sin_confirmar", "fallido"],
  leido: ["pendiente", "enviado", "entregado", "sin_confirmar", "fallido"],
  fallido: ["pendiente", "enviado", "sin_confirmar"],
};

/** Cambia un mensaje solo si sigue cumpliendo `guard`. Devuelve si lo cambió. */
async function updateIf(p: ServerPlugin, id: string, sets: Record<string, unknown>, guard: RawBuilder<unknown>): Promise<boolean> {
  const c = ctrl(p, "mensajes");
  const assign = Object.entries(sets).map(([k, v]) => sql`${sql.ref(k)} = ${v}`);
  const r = await sql`update ${sql.table(c.table)} set ${sql.join(assign, sql`, `)} where ${sql.ref("id")} = ${id} and ${guard}`.execute(c.db.kysely);
  return Number(r.numAffectedRows ?? 0) > 0;
}

/** Condición: el mensaje está en uno de esos estados. */
const inStates = (states: readonly string[]): RawBuilder<unknown> => sql`${sql.ref("estado")} in (${sql.join(states.map((s) => sql`${s}`), sql`, `)})`;

/** Condición: el mensaje sigue en el mismo intento que se leyó. */
const sameAttempt = (attempts: number | null): RawBuilder<unknown> => sql`coalesce(${sql.ref("intentos")}, 0) = ${attempts ?? 0}`;

/** Deja en el chat la hora de su último mensaje (la bandeja se ordena por ella). */
async function refreshChat(p: ServerPlugin, ichat: string): Promise<void> {
  const chat = await porPk<ChatAtencion>(p, "chats", { id: ichat });
  if (!chat) return;
  const last = (await filas<MensajeAtencion>(p, "mensajes", { where: { ichat }, orderBy: ["-fhcre"], pageSize: 1 }))[0];
  await guardar(p, "chats", { id: ichat }, { fhultimo: last?.fhcre ?? chat.fhcre });
}

/** La ventana de cada chat, por id: cuándo escribió el cliente por última vez y hasta cuándo se le puede contestar. */
export async function chatWindows(p: ServerPlugin, ichats: readonly string[], nowMs = Date.now(), iempresa?: string): Promise<Map<string, VentanaChat>> {
  const out = new Map<string, VentanaChat>();
  const ids = [...new Set(ichats)];
  if (!ids.length) return out;
  const hours = cfgDeAtencion(almacenDeAtencion(p)).ventanaHoras ?? VENTANA_WA_HORAS;
  const chats = await filas<ChatAtencion>(p, "chats", { where: { id: { in: ids }, ...(iempresa === undefined ? {} : { iempresa }) }, pageSize: ids.length });
  const c = ctrl(p, "mensajes");
  const r = await sql<{ ichat: string; fh: unknown }>`select ${sql.ref("ichat")}, max(${sql.ref("fhcre")}) as ${sql.id("fh")} from ${sql.table(c.table)}
    where ${sql.ref("direccion")} = ${"entrante"} and ${sql.ref("ichat")} in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)}) group by ${sql.ref("ichat")}`.execute(c.db.kysely);
  const byChat = new Map(r.rows.map((x) => [x.ichat, x.fh]));
  for (const chat of chats) {
    const last = byChat.get(chat.id);
    const fhcliente = last == null ? null : isoDe(last);
    const fhvence = fhcliente ? new Date(ms(fhcliente) + hours * 3_600_000).toISOString() : chat.fhventana ? isoDe(chat.fhventana) : null;
    out.set(chat.id, { ichat: chat.id, fhcliente, fhvence, vencida: !fhvence || ms(fhvence) <= nowMs });
  }
  return out;
}

/** Pone a un enviado la hora en que salió de verdad y recoloca su chat en la bandeja. Devuelve si cambió. */
export async function setSentTime(p: ServerPlugin, id: string, fh: string): Promise<boolean> {
  const m = await porPk<MensajeAtencion>(p, "mensajes", { id });
  const iso = isoDe(fh);
  if (!m || m.direccion !== "saliente" || isoDe(m.fhcre) === iso) return false;
  if (!await updateIf(p, id, { fhcre: iso }, sql`${sql.ref("direccion")} = ${"saliente"}`)) return false;
  await refreshChat(p, m.ichat);
  return true;
}

/** Pasa un saliente a `estado` si eso es avanzar. Devuelve si cambió. */
export async function advanceStatus(p: ServerPlugin, id: string, estado: string, extra: AvanceEstado = {}): Promise<boolean> {
  const from = FROM[estado];
  if (!from) return false;
  const failed = estado === "fallido";
  const sets = { estado, error: failed ? (extra.error ?? "").slice(0, 500) || null : null, motivo_fallo: failed ? extra.motivo ?? "rechazado" : null };
  return await updateIf(p, id, sets, sql`${sql.ref("direccion")} = ${"saliente"} and ${inStates(from)}`);
}

/** Avisa al consumidor de cómo quedó un mensaje; un fallo del aviso no toca el envío. */
async function notifyMessage(p: ServerPlugin, m: MensajeAtencion, chat: ChatAtencion): Promise<void> {
  try {
    await servicios(almacenDeAtencion(p)).alMensaje?.(m, chat);
  } catch (e) {
    console.error("[atencion] alMensaje", e);
  }
}

/** Entrega el intento ya apartado y guarda su resultado, salvo que otro intento lo haya relevado. */
async function deliverAttempt(p: ServerPlugin, m: MensajeAtencion, canal: Canal, cliente: ClienteAtencion): Promise<void> {
  const deliver = servicios(almacenDeAtencion(p)).entregar;
  if (!deliver) return;
  let result: Record<string, unknown>;
  try {
    const r = await deliver(canal, cliente, m);
    result = { estado: "enviado", iexterno: (r && r.iexterno) || null, error: null, motivo_fallo: null, fhcre: isoDe(m.fhintento) };
  } catch (e) {
    result = deliveryFailure(e);
  }
  await updateIf(p, m.id, result, sql`${sameAttempt(m.intentos)} and ${inStates(["pendiente", "sin_confirmar"])}`);
  if (result["estado"] === "enviado") await refreshChat(p, m.ichat);
}

/**
 * Vuelve a mandar un mensaje que no salió, sin crear otro. `reintentado: false` = ya no estaba por reintentar (alguien lo
 * hizo a la vez o el canal confirmó que llegó): devuelve cómo está. Si no puede salir, 400 con el motivo.
 */
export async function retryOutgoing(p: ServerPlugin, iempresa: string, iusuario: string, input: ReintentarInput, nowMs = Date.now()): Promise<ReintentoResultado> {
  const d = validado(ZReintentar, input);
  const read = () => propio<MensajeAtencion>(almacenDeAtencion(p), "mensajes", iempresa, d.id);
  const m = await read();
  if (m.direccion !== "saliente") throw new ValidationError("Solo se reintenta un mensaje que envió el negocio");
  if (!ESTADOS_REINTENTABLES.includes(m.estado)) return { reintentado: false, mensaje: m };
  const chat = (await porPk<ChatAtencion>(p, "chats", { id: m.ichat }))!;
  const canal = (await porPk<Canal>(p, "canales", { id: chat.icanal }))!;
  const cliente = (await porPk<ClienteAtencion>(p, "clientes", { id: chat.icliente }))!;
  const block = retryBlock(m, canal.canal, (await chatWindows(p, [chat.id], nowMs)).get(chat.id));
  if (block) throw new ValidationError(block);
  const claim = { estado: "pendiente", error: null, motivo_fallo: null, iexterno: null, intentos: (m.intentos ?? 0) + 1, fhintento: new Date(nowMs).toISOString(), origen: "usuario", iusuario };
  if (!await updateIf(p, m.id, claim, sql`${sameAttempt(m.intentos)} and ${inStates(ESTADOS_REINTENTABLES)}`)) return { reintentado: false, mensaje: await read() };
  const pending = await read();
  await notifyMessage(p, pending, chat);
  await deliverAttempt(p, pending, canal, cliente);
  const mensaje = await read();
  await notifyMessage(p, mensaje, chat);
  return { reintentado: true, mensaje };
}

/** Lo que el consumidor sabe de un envío; si no puede contestar, no hay prueba. */
async function evidenceOf(p: ServerPlugin, m: MensajeAtencion): Promise<EvidenciaEnvio> {
  const ask = servicios(almacenDeAtencion(p)).evidencia;
  if (!ask) return { que: "sin_prueba" };
  const linked = async (ids: string[]): Promise<Set<string>> => {
    const rows = ids.length ? await filas<MensajeAtencion>(p, "mensajes", { where: { iempresa: m.iempresa, iexterno: { in: ids } }, pageSize: ids.length }) : [];
    return new Set(rows.filter((x) => x.id !== m.id).map((x) => String(x.iexterno)));
  };
  try {
    return await ask(m, linked);
  } catch (e) {
    console.error("[atencion] evidencia", e);
    return { que: "sin_prueba" };
  }
}

/** ¿Venció el plazo para reintentar? Un chat donde el cliente nunca escribió cuenta desde el último intento. */
function isExpired(p: ServerPlugin, m: MensajeAtencion, w: VentanaChat | undefined, nowMs: number): boolean {
  if (w?.fhvence) return w.vencida;
  const hours = cfgDeAtencion(almacenDeAtencion(p)).ventanaHoras ?? VENTANA_WA_HORAS;
  return ms(m.fhintento ?? m.fhcre) + hours * 3_600_000 <= nowMs;
}

/** Resuelve UN fallido vencido según su evidencia y lo anota en `out`. */
async function settleExpired(p: ServerPlugin, m: MensajeAtencion, nowMs: number, out: DepuradosAtencion): Promise<void> {
  out.revisados++;
  const fila: FilaDepurada = { id: m.id, iempresa: m.iempresa, ichat: m.ichat };
  const guard = sql`${sql.ref("direccion")} = ${"saliente"} and ${inStates(["fallido"])} and ${sameAttempt(m.intentos)}`;
  const proof = await evidenceOf(p, m);
  if (proof.que === "salio" && ESTADOS_SALIDA.includes(proof.estado)) {
    const sets = { estado: proof.estado, iexterno: proof.iexterno, error: null, motivo_fallo: null, fhcre: isoDe(proof.fh) };
    if (!await updateIf(p, m.id, sets, guard)) return;
    await refreshChat(p, m.ichat);
    out.recuperados.push(fila);
    return;
  }
  if (proof.que !== "no_salio") {
    out.sinPrueba++;
    return;
  }
  // La evidencia pudo tardar: el cliente quizá ya volvió a escribir.
  if (!isExpired(p, m, (await chatWindows(p, [m.ichat], nowMs)).get(m.ichat), nowMs)) return;
  const c = ctrl(p, "mensajes");
  const r = await sql`delete from ${sql.table(c.table)} where ${sql.ref("id")} = ${m.id} and ${guard}`.execute(c.db.kysely);
  if (!Number(r.numAffectedRows ?? 0)) return;
  await refreshChat(p, m.ichat);
  out.borrados.push(fila);
}

/** Los salientes en un estado, de lote en lote y por id. */
async function* outgoingIn(p: ServerPlugin, estado: string, size: number): AsyncGenerator<MensajeAtencion[]> {
  let cursor = "";
  for (;;) {
    const batch = await filas<MensajeAtencion>(p, "mensajes", { where: { direccion: "saliente", estado, id: { gt: cursor } }, orderBy: ["id"], pageSize: size });
    if (batch.length) yield batch;
    if (batch.length < size) return;
    cursor = batch.at(-1)!.id;
  }
}

/** Limpia los `fallido` cuya ventana venció y avisa al consumidor (`services.alDepurar`) de lo que borró y recuperó. */
export async function purgeFailed(p: ServerPlugin, options: OpcionesLimpieza = {}): Promise<DepuradosAtencion> {
  const nowMs = options.ahoraMs ?? Date.now();
  const out: DepuradosAtencion = { revisados: 0, borrados: [], recuperados: [], sinPrueba: 0 };
  for await (const batch of outgoingIn(p, "fallido", options.lote ?? LOTE_LIMPIEZA)) {
    const windows = await chatWindows(p, batch.map((m) => m.ichat), nowMs);
    for (const m of batch) if (isExpired(p, m, windows.get(m.ichat), nowMs)) await settleExpired(p, m, nowMs, out);
  }
  if (out.borrados.length || out.recuperados.length) await servicios(almacenDeAtencion(p)).alDepurar?.(out);
  return out;
}

/**
 * Pasa a `sin_confirmar` lo que se quedó en camino porque el proceso se cortó al enviarlo: pudo haber llegado. Sin
 * `services.entregar` no marca nada (ahí `pendiente` es la cola de quien entrega).
 */
export async function markInterrupted(p: ServerPlugin, options: { minutos?: number; ahoraMs?: number } = {}): Promise<InterrumpidosAtencion> {
  const out: InterrumpidosAtencion = { revisados: 0, marcados: [] };
  if (!servicios(almacenDeAtencion(p)).entregar) return out;
  const cutoff = (options.ahoraMs ?? Date.now()) - (options.minutos ?? MINUTOS_EN_COLA) * 60_000;
  for await (const batch of outgoingIn(p, "pendiente", LOTE_LIMPIEZA)) {
    for (const m of batch) {
      if (ms(m.fhintento ?? m.fhcre) >= cutoff) continue;
      out.revisados++;
      const sets = { estado: "sin_confirmar", motivo_fallo: "interrumpido", error: MOTIVO_INTERRUMPIDO };
      if (await updateIf(p, m.id, sets, sql`${inStates(["pendiente"])} and ${sameAttempt(m.intentos)}`)) out.marcados.push({ id: m.id, iempresa: m.iempresa, ichat: m.ichat });
    }
  }
  return out;
}

/** Rellena los salientes anteriores a las columnas del reintento: un intento, a la hora del mensaje. Idempotente. */
export async function backfillAttempts(p: ServerPlugin): Promise<void> {
  const c = ctrl(p, "mensajes");
  await sql`update ${sql.table(c.table)} set ${sql.ref("intentos")} = 1, ${sql.ref("fhintento")} = ${sql.ref("fhcre")} where ${sql.ref("direccion")} = ${"saliente"} and ${sql.ref("intentos")} is null`.execute(c.db.kysely);
}

/** La limpieza como tarea programada (cada 10 minutos); el host la dispara con `declararTareas`. */
export function cleanupTasks(p: ServerPlugin): TareaProgramada[] {
  return [{
    nombre: "atencion:depurar-fallidos",
    cron: "*/10 * * * *",
    handler: async () => {
      const i = await markInterrupted(p);
      const r = await purgeFailed(p);
      console.info(`[atencion] limpieza: ${r.borrados.length} borrados, ${r.recuperados.length} recuperados, ${r.sinPrueba} sin prueba, ${i.marcados.length} sin confirmar`);
      return r;
    },
  }];
}
