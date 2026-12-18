/**
 * fns/logic.ts (plugin de atención) — la LÓGICA del plugin: las reglas de la atención omnicanal y las funciones puras que las
 * sostienen. El `server.ts` sólo cablea (rutas, verbos y semilla); aquí vive el qué.
 *
 * - Aislamiento: cada fila lleva `iempresa`; todo verbo la recibe y NUNCA lee otra (un chat, borrador o mensaje de otra
 *   empresa es 404). Una cuenta del canal (`canal` + `icuenta`) pertenece a UNA sola empresa: de ahí sale a qué empresa
 *   cae cada entrante. En HTTP la empresa y el usuario salen de `services.contexto` (la pone el consumidor, p. ej. el CRM).
 * - `registrarEntrante` es idempotente por `iexterno` (wamid / message_id) y arma cliente, chat (con su código de 4
 *   dígitos) y la ventana de 24 h de WhatsApp.
 * - `enviar` valida el tipo contra la matriz canal × capacidad y la ventana de WhatsApp (fuera de ella solo plantilla);
 *   entrega con `services.entregar` y deja el estado (`enviado` / `fallido` / `pendiente`).
 * - Modo por chat (o el del canal): `auto` = `proponer` envía solo; `entrenamiento` = `proponer` deja un borrador y el
 *   humano lo envía, lo corrige (se guarda el ejemplo), reporta un error de redacción con contexto o lo descarta.
 * - Calificación del cliente final: enlace con id de chat + código de 4 dígitos (comparación en tiempo constante y
 *   bloqueo tras `maxIntentosCodigo` fallos), por mensaje (1 a 5 con motivos) dentro de `plazoCalificacionDias` (10).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/atencion.md
 */
import type { z } from "zod";
import { HttpError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { QuerySpecShape } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { zodMessage } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";
import { CAPABILITIES, LOCK_CODE_MINUTES, CONTEXT_TRAINING_MAX, LIMIT_ATTENTION_MAX, LIMIT_ATTENTION_POR_DEFAULT, MAX_INTENTOS_CODE, MESSAGES_RATING_MAX, MS_POR_DAY, MODE_POR_DEFAULT, PLAZO_RATING_DAYS, TIPO_MESSAGE_POR_DEFAULT, WINDOW_WA_HOURS, ZAttentionConfig, ZAttentionServices, ZRateAttention, ZAttentionChannel, ZIncoming, ZSendAttention, ZMode, ZPropose, ZResolveDraft, ZOutgoing } from "../schemas.ts";
import type { AttentionStore, AttentionConfig, AttentionServices, Draft, AttentionRating, RateAttentionInput, Channel, AttentionChannel, ChannelInput, AttentionChat, AttentionClient, Training, IncomingInput, IncomingResult, SendAttentionInput, MapIntentos, AttentionMessage, ModeInput, ProposeInput, ResolveDraftInput, OutgoingInput, RatingView } from "../schemas.ts";

/** Valida con un Zod y lanza 400 con el detalle (el plugin no depende del servidor). */
function validado<S extends z.ZodType>(zod: S, v: unknown): z.output<S> {
  const r = zod.safeParse(v);
  if (!r.success) throw new ValidationError(zodMessage(r.error));
  return r.data;
}

/** Fecha de ahora en ISO (las columnas `datetime` se guardan así en todos los motores). */
function ahora(): string { return new Date().toISOString(); }

/** Milisegundos de una fecha (texto ISO o Date, según el motor). */
function ms(v: unknown): number {
  if (v instanceof Date) return v.getTime();
  return Date.parse(String(v));
}

/** Fecha en ISO desde lo que devuelva el motor (texto o Date). */
function isoOf(v: unknown): string { return v == null ? "" : new Date(ms(v)).toISOString(); }

/** Id ordenable por llegada (base 36 del reloj + azar): el historial se ordena por id sin empates. */
function idNew(): string {
  const azar = crypto.getRandomValues(new Uint8Array(4));
  return `${Date.now().toString(36).padStart(9, "0")}${azar[0]!.toString(36)}${azar[1]!.toString(36)}${azar[2]!.toString(36)}${azar[3]!.toString(36)}`;
}

/** Dos textos iguales, comparados en tiempo constante (el código del enlace de calificación). */
function mismoText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Las filas de una entidad que cumplen la consulta, como filas planas. */
async function rows<T>(p: AttentionStore, entity: string, query: QuerySpecShape): Promise<T[]> {
  const c = p.controllers[entity];
  if (!c) throw new Error(`El plugin de atención no tiene la entidad «${entity}»`);
  return (await c.query(query)) as T[];
}

/** Un registro por llave primaria, como fila plana (o null). */
async function porPk<T>(p: AttentionStore, entity: string, pk: Record<string, unknown>): Promise<T | null> {
  const c = p.controllers[entity];
  if (!c) throw new Error(`El plugin de atención no tiene la entidad «${entity}»`);
  const r = await c.get(pk);
  return r ? (r as T) : null;
}

/** Inserta o cambia por llave (mezcla con lo que había) y devuelve la fila final. */
async function guardar<T>(p: AttentionStore, entity: string, pk: Record<string, unknown>, data: Record<string, unknown>): Promise<T> {
  const c = p.controllers[entity];
  if (!c) throw new Error(`El plugin de atención no tiene la entidad «${entity}»`);
  const previa = await porPk<Record<string, unknown>>(p, entity, pk);
  const final = { ...(previa ?? {}), ...data, ...pk };
  if (previa) await c.put(final);
  else await c.post(final);
  return final as T;
}

/**
 * La configuración del plugin, validada con Zod (igual que `configDe` en id-roles).
 *
 * La salida de Zod lleva `undefined` en las props opcionales (y las anidadas, los canales): el tipo del repo las
 * declara sin `| undefined`, así que el puente es el mismo que hace `validado` en `00-common`.
 */
export function attentionConfig(p: AttentionStore): AttentionConfig {
  return ZAttentionConfig.parse(p.cfg ?? {}) as AttentionConfig;
}

/** Los servicios que aporta el consumidor (`contexto`, `entregar`, `alMensaje`); los que falten, no se usan. */
function services(p: AttentionStore): AttentionServices {
  return ZAttentionServices.parse(p.services ?? {}) as AttentionServices;
}

/** 404 genérico: nunca se distingue "no existe" de "es de otra empresa". */
function noExists(): never { throw new HttpError(404, "No existe"); }

/** Código numérico de 4 dígitos para el enlace de calificación. */
function codeNew(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0]! % 10000;
  return String(n).padStart(4, "0");
}

/** Los intentos fallidos de código, por chat (los guarda el plugin en su `state`). */
function intentosOf(p: AttentionStore): MapIntentos {
  const guardado = p.state["intentos"];
  if (guardado instanceof Map) return guardado as MapIntentos;
  const nuevo: MapIntentos = new Map();
  p.state["intentos"] = nuevo;
  return nuevo;
}

/** Anota un intento fallido de código; bloquea el chat tras `maxIntentosCodigo` (15 minutos). */
function failure(p: AttentionStore, ichat: string): never {
  const map = intentosOf(p);
  const e = map.get(ichat) ?? { n: 0, hasta: 0 };
  e.n++;
  if (e.n >= (attentionConfig(p).maxIntentosCodigo ?? MAX_INTENTOS_CODE)) {
    e.hasta = Date.now() + LOCK_CODE_MINUTES * 60_000;
    e.n = 0;
  }
  map.set(ichat, e);
  throw new HttpError(404, "Enlace inválido");
}

/** Un registro de ESTA empresa (404 si no existe o es de otra: nunca se distingue). */
export async function own<T extends { iempresa: string }>(p: AttentionStore, entity: string, iempresa: string, id: string): Promise<T> {
  const r = await porPk<T>(p, entity, { id });
  if (!r || r.iempresa !== iempresa) return noExists();
  return r;
}
/** @deprecated Renombrado a `own` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const propio = own;


/** Cuenta del negocio por canal y cuenta externa. */
export async function channelOf(p: AttentionStore, channel: AttentionChannel, icuenta: string): Promise<Channel | null> {
  return (await rows<Channel>(p, "canales", { where: { canal: channel, icuenta } }))[0] ?? null;
}
/** @deprecated Renombrado a `channelOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const canalDe = channelOf;


/** Alta o cambio de un canal; una cuenta ya vinculada a otra empresa se rechaza. */
export async function registerChannel(p: AttentionStore, input: ChannelInput): Promise<Channel> {
  const d = validado(ZAttentionChannel, input);
  const previo = await channelOf(p, d.canal, d.icuenta);
  if (previo && previo.iempresa !== d.iempresa) throw new ValidationError("Esa cuenta ya está vinculada a otra empresa");
  return guardar<Channel>(p, "canales", { id: previo?.id ?? idNew() }, { iempresa: d.iempresa, canal: d.canal, icuenta: d.icuenta, nombre: d.nombre, cuenta: d.cuenta ?? previo?.cuenta ?? null, modo: d.modo ?? previo?.modo ?? MODE_POR_DEFAULT, bactivo: previo?.bactivo ?? true, fhcre: previo?.fhcre ?? ahora() });
}
/** @deprecated Renombrado a `registerChannel` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const registrarCanal = registerChannel;


/** Registra un entrante: cliente, chat y mensaje (idempotente por `iexterno`); una cuenta sin vincular no guarda nada. */
export async function registerIncoming(p: AttentionStore, input: IncomingInput): Promise<IncomingResult> {
  const d = validado(ZIncoming, input);
  const channel = await channelOf(p, d.canal, d.icuenta);
  if (!channel || channel.bactivo === false) return { nuevo: false, canal: null, chat: null, mensaje: null, modo: null };
  const previo = (await rows<AttentionMessage>(p, "mensajes", { where: { iempresa: channel.iempresa, iexterno: d.mensaje.iexterno } }))[0];
  if (previo) {
    const chat = await porPk<AttentionChat>(p, "chats", { id: previo.ichat });
    return { nuevo: false, canal: channel, chat, mensaje: previo, modo: chat?.modo ?? channel.modo };
  }
  const fh = d.mensaje.fh ?? ahora();
  const ahoraIso = ahora();
  const c0 = (await rows<AttentionClient>(p, "clientes", { where: { icanal: channel.id, iexterno: d.cliente.iexterno } }))[0];
  const client = await guardar<AttentionClient>(p, "clientes", { id: c0?.id ?? idNew() }, { iempresa: channel.iempresa, icanal: channel.id, iexterno: d.cliente.iexterno, nombre: d.cliente.nombre ?? c0?.nombre ?? null, username: d.cliente.username ?? c0?.username ?? null, idioma: d.cliente.idioma ?? c0?.idioma ?? null, fhprimero: c0?.fhprimero ?? ahoraIso, fhultimo: fh });
  const window = d.canal === "whatsapp" ? new Date(ms(fh) + (attentionConfig(p).ventanaHoras ?? WINDOW_WA_HOURS) * 3600_000).toISOString() : null;
  const h0 = (await rows<AttentionChat>(p, "chats", { where: { icliente: client.id } }))[0];
  const chat = await guardar<AttentionChat>(p, "chats", { id: h0?.id ?? idNew() }, { iempresa: channel.iempresa, icanal: channel.id, icliente: client.id, modo: h0?.modo ?? null, codigo: h0?.codigo ?? codeNew(), estado: "abierto", fhventana: window ?? h0?.fhventana ?? null, fhultimo: fh, fhcre: h0?.fhcre ?? ahoraIso });
  const message = await guardar<AttentionMessage>(p, "mensajes", { id: idNew() }, { iempresa: channel.iempresa, ichat: chat.id, direccion: "entrante", origen: "cliente", iusuario: null, tipo: d.mensaje.tipo ?? "texto", texto: d.mensaje.texto ?? null, jcontenido: d.mensaje.contenido ?? null, ireply: d.mensaje.ireply ?? null, iexterno: d.mensaje.iexterno, estado: "recibido", error: null, fhcre: fh });
  await services(p).alMensaje?.(message, chat);
  return { nuevo: true, canal: channel, chat, mensaje: message, modo: chat.modo ?? channel.modo };
}
/** @deprecated Renombrado a `registerIncoming` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const registrarEntrante = registerIncoming;


/**
 * Registra un mensaje SALIENTE que el canal ya envió (el bot respondió): lo deja en la conversación con su
 * identificador externo (el wamid), para que su estado (entregado, visto) se pegue a él.
 *
 * Es idempotente por `iexterno`: si el mismo wamid llega dos veces, no lo duplica.
 */
export async function registerOutgoing(p: AttentionStore, input: OutgoingInput): Promise<{ nuevo: boolean; mensaje: AttentionMessage | null }> {
  const d = validado(ZOutgoing, input);
  const channel = await channelOf(p, d.canal, d.icuenta);
  if (!channel || channel.bactivo === false) return { nuevo: false, mensaje: null };
  const previo = (await rows<AttentionMessage>(p, "mensajes", { where: { iempresa: channel.iempresa, iexterno: d.mensaje.iexterno } }))[0];
  if (previo) return { nuevo: false, mensaje: previo };
  const fh = ahora();
  const c0 = (await rows<AttentionClient>(p, "clientes", { where: { icanal: channel.id, iexterno: d.cliente.iexterno } }))[0];
  const client = await guardar<AttentionClient>(p, "clientes", { id: c0?.id ?? idNew() }, { iempresa: channel.iempresa, icanal: channel.id, iexterno: d.cliente.iexterno, nombre: d.cliente.nombre ?? c0?.nombre ?? null, username: d.cliente.username ?? c0?.username ?? null, idioma: d.cliente.idioma ?? c0?.idioma ?? null, fhprimero: c0?.fhprimero ?? fh, fhultimo: fh });
  const h0 = (await rows<AttentionChat>(p, "chats", { where: { icliente: client.id } }))[0];
  const chat = await guardar<AttentionChat>(p, "chats", { id: h0?.id ?? idNew() }, { iempresa: channel.iempresa, icanal: channel.id, icliente: client.id, modo: h0?.modo ?? null, codigo: h0?.codigo ?? codeNew(), estado: "abierto", fhventana: h0?.fhventana ?? null, fhultimo: fh, fhcre: h0?.fhcre ?? fh });
  const message = await guardar<AttentionMessage>(p, "mensajes", { id: idNew() }, { iempresa: channel.iempresa, ichat: chat.id, direccion: "saliente", origen: d.mensaje.origen ?? "bot", iusuario: null, tipo: d.mensaje.tipo ?? "texto", texto: d.mensaje.texto ?? null, jcontenido: d.mensaje.contenido ?? null, ireply: null, iexterno: d.mensaje.iexterno, estado: "enviado", error: null, fhcre: d.mensaje.fh ?? fh });
  await services(p).alMensaje?.(message, chat);
  return { nuevo: true, mensaje: message };
}
/** @deprecated Renombrado a `registerOutgoing` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const registrarSaliente = registerOutgoing;


/** Envía un mensaje a un chat de la empresa: valida capacidad del canal y ventana de WhatsApp; la entrega real es del consumidor. */
export async function send(p: AttentionStore, iempresa: string, input: SendAttentionInput): Promise<AttentionMessage> {
  const d = validado(ZSendAttention, input);
  const chat = await own<AttentionChat>(p, "chats", iempresa, d.ichat);
  const channel = (await porPk<Channel>(p, "canales", { id: chat.icanal }))!;
  const client = (await porPk<AttentionClient>(p, "clientes", { id: chat.icliente }))!;
  const tipo = d.tipo ?? TIPO_MESSAGE_POR_DEFAULT;
  if (!CAPABILITIES[channel.canal].includes(tipo)) throw new ValidationError(`${channel.canal} no permite mensajes de tipo «${tipo}»`);
  if (tipo === "texto" && !d.texto?.trim()) throw new ValidationError("Escribe el texto del mensaje");
  if (tipo !== "texto" && d.contenido == null && !d.texto) throw new ValidationError(`Un mensaje de tipo «${tipo}» necesita su contenido`);
  if (channel.canal === "whatsapp" && tipo !== "plantilla" && (!chat.fhventana || ms(chat.fhventana) < Date.now())) throw new ValidationError("La ventana de servicio de WhatsApp (24 h) está cerrada: solo se puede enviar una plantilla");
  const origin = d.origen ?? "usuario";
  if (origin === "usuario" && !d.iusuario) throw new ValidationError("Falta el usuario que envía");
  let m = await guardar<AttentionMessage>(p, "mensajes", { id: idNew() }, { iempresa, ichat: chat.id, direccion: "saliente", origen: origin, iusuario: d.iusuario ?? null, tipo, texto: d.texto ?? null, jcontenido: d.contenido ?? null, ireply: d.ireply ?? null, iexterno: null, estado: "pendiente", error: null, fhcre: ahora() });
  const deliver = services(p).entregar;
  if (deliver) {
    try {
      const r = await deliver(channel, client, m);
      m = await guardar<AttentionMessage>(p, "mensajes", { id: m.id }, { estado: "enviado", iexterno: (r && r.iexterno) || null });
    } catch (e) {
      m = await guardar<AttentionMessage>(p, "mensajes", { id: m.id }, { estado: "fallido", error: (e as Error).message.slice(0, 500) });
    }
  }
  await guardar(p, "chats", { id: chat.id }, { fhultimo: m.fhcre });
  await services(p).alMensaje?.(m, chat);
  return m;
}
/** @deprecated Renombrado a `send` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const enviar = send;


/** Propuesta del bot: en `auto` se envía; en `entrenamiento` queda como borrador pendiente. */
export async function propose(p: AttentionStore, iempresa: string, input: ProposeInput): Promise<{ enviado: boolean; mensaje: AttentionMessage | null; borrador: Draft | null }> {
  const d = validado(ZPropose, input);
  const chat = await own<AttentionChat>(p, "chats", iempresa, d.ichat);
  const channel = (await porPk<Channel>(p, "canales", { id: chat.icanal }))!;
  if ((chat.modo ?? channel.modo) === "auto") return { enviado: true, mensaje: await send(p, iempresa, { ichat: chat.id, ...(d.tipo === undefined ? {} : { tipo: d.tipo }), ...(d.texto === undefined ? {} : { texto: d.texto }), contenido: d.contenido, origen: "bot" }), borrador: null };
  const draft = await guardar<Draft>(p, "borradores", { id: idNew() }, { iempresa, ichat: chat.id, tipo: d.tipo ?? TIPO_MESSAGE_POR_DEFAULT, texto: d.texto ?? null, jcontenido: d.contenido ?? null, estado: "pendiente", iusuario: null, fhcre: ahora(), fhresuelto: null });
  return { enviado: false, mensaje: null, borrador: draft };
}
/** @deprecated Renombrado a `propose` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const proponer = propose;


/** Resuelve un borrador: enviar, corregir (con ejemplo), reportar error de redacción (con contexto) o descartar. */
export async function resolveDraft(p: AttentionStore, iempresa: string, iusuario: string, input: ResolveDraftInput): Promise<{ borrador: Draft; mensaje: AttentionMessage | null; entrenamiento: Training | null }> {
  const d = validado(ZResolveDraft, input);
  const b = await own<Draft>(p, "borradores", iempresa, d.id);
  if (b.estado !== "pendiente") throw new ValidationError("Ese borrador ya se resolvió");
  const context = (await rows<AttentionMessage>(p, "mensajes", { where: { iempresa, ichat: b.ichat }, orderBy: ["-id"], pageSize: CONTEXT_TRAINING_MAX })).reverse().map((m) => ({ id: m.id, origen: m.origen, tipo: m.tipo, texto: m.texto }));
  const example = (clase: "correccion" | "error_redaccion", corregido: string | null, reason: string | null) => guardar<Training>(p, "entrenamientos", { id: idNew() }, { iempresa, ichat: b.ichat, iborrador: b.id, clase, propuesto: b.texto, corregido, motivo: reason, jcontexto: context, iusuario, fhcre: ahora() });
  let message: AttentionMessage | null = null;
  let training: Training | null = null;
  let state: Draft["estado"] = "enviado";
  if (d.accion === "enviar") {
    message = await send(p, iempresa, { ichat: b.ichat, tipo: b.tipo, texto: b.texto, contenido: b.jcontenido, origen: "bot", iusuario });
  } else if (d.accion === "corregir") {
    if (!d.texto?.trim()) throw new ValidationError("Escribe el texto corregido");
    message = await send(p, iempresa, { ichat: b.ichat, tipo: b.tipo, ...(d.texto === undefined ? {} : { texto: d.texto }), contenido: b.jcontenido, origen: "usuario", iusuario });
    training = await example("correccion", d.texto ?? null, d.motivo ?? null);
    state = "corregido";
  } else if (d.accion === "reportar") {
    if (!d.motivo?.trim()) throw new ValidationError("Cuéntale al bot qué estuvo mal (motivo)");
    training = await example("error_redaccion", d.texto ?? null, d.motivo ?? null);
    state = "reportado";
  } else {
    state = "descartado";
  }
  const draft = await guardar<Draft>(p, "borradores", { id: b.id }, { estado: state, iusuario, fhresuelto: ahora() });
  return { borrador: draft, mensaje: message, entrenamiento: training };
}
/** @deprecated Renombrado a `resolveDraft` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const resolverBorrador = resolveDraft;


/** Cambia el modo de un chat (null = hereda) o de todo un canal. */
export async function setMode(p: AttentionStore, iempresa: string, input: ModeInput): Promise<{ actualizados: number }> {
  const d = validado(ZMode, input);
  if (d.ichat) {
    await own<AttentionChat>(p, "chats", iempresa, d.ichat);
    await guardar(p, "chats", { id: d.ichat }, { modo: d.modo });
    return { actualizados: 1 };
  }
  if (!d.icanal || !d.modo) throw new ValidationError("Indica `ichat`, o `icanal` con un modo");
  await own<Channel>(p, "canales", iempresa, d.icanal);
  await guardar(p, "canales", { id: d.icanal }, { modo: d.modo });
  return { actualizados: 1 };
}
/** @deprecated Renombrado a `setMode` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const setModo = setMode;


/** Verifica id de chat + código de 4 dígitos (tiempo constante, con bloqueo por fuerza bruta) y devuelve el chat. */
export async function verify(p: AttentionStore, ichat: string, code: string): Promise<AttentionChat> {
  const map = intentosOf(p);
  if ((map.get(ichat)?.hasta ?? 0) > Date.now()) throw new HttpError(429, "Demasiados intentos: espera unos minutos");
  const chat = await porPk<AttentionChat>(p, "chats", { id: ichat });
  if (!chat || !mismoText(code, chat.codigo)) return failure(p, ichat);
  return chat;
}
/** @deprecated Renombrado a `verify` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const verificar = verify;


/** Vista del enlace de calificación: mensajes enviados por usuarios o bot, cada uno con su estado de plazo y su nota. */
export async function ratingView(p: AttentionStore, ichat: string, code: string): Promise<RatingView> {
  const chat = await verify(p, ichat, code);
  const plazoDays = attentionConfig(p).plazoCalificacionDias ?? PLAZO_RATING_DAYS;
  const limit = Date.now() - plazoDays * MS_POR_DAY;
  const salientes = (await rows<AttentionMessage>(p, "mensajes", { where: { iempresa: chat.iempresa, ichat, direccion: "saliente" }, orderBy: ["-id"], pageSize: MESSAGES_RATING_MAX })).reverse();
  const notes = new Map((await rows<AttentionRating>(p, "calificaciones", { where: { iempresa: chat.iempresa, ichat } })).map((c) => [c.imensaje, c.valor]));
  return { ichat, plazoDias: plazoDays, mensajes: salientes.map((m) => ({ id: m.id, texto: m.texto, tipo: m.tipo, origen: m.origen, fhcre: isoOf(m.fhcre), calificacion: notes.get(m.id) ?? null, vigente: ms(m.fhcre) >= limit })) };
}

/** Califica un mensaje saliente del chat dentro del plazo; calificar de nuevo reemplaza la nota. */
export async function rateAttention(p: AttentionStore, input: RateAttentionInput): Promise<AttentionRating> {
  const d = validado(ZRateAttention, input);
  const chat = await verify(p, d.ichat, d.codigo);
  const m = await porPk<AttentionMessage>(p, "mensajes", { id: d.imensaje });
  if (!m || m.ichat !== chat.id || m.direccion !== "saliente") throw new HttpError(404, "Ese mensaje no se puede calificar");
  const plazoDays = attentionConfig(p).plazoCalificacionDias ?? PLAZO_RATING_DAYS;
  if (ms(m.fhcre) < Date.now() - plazoDays * MS_POR_DAY) throw new ValidationError(`El plazo para calificar este mensaje (${plazoDays} días) venció`);
  const previa = (await rows<AttentionRating>(p, "calificaciones", { where: { iempresa: chat.iempresa, imensaje: m.id } }))[0];
  return guardar<AttentionRating>(p, "calificaciones", { id: previa?.id ?? idNew() }, { iempresa: chat.iempresa, ichat: chat.id, imensaje: m.id, valor: d.valor, jmotivos: d.motivos ?? null, comentario: d.comentario ?? null, fhcre: ahora() });
}

/** Chats de la empresa, el más reciente primero. */
export function chats(p: AttentionStore, iempresa: string, limit = LIMIT_ATTENTION_POR_DEFAULT): Promise<AttentionChat[]> {
  return rows<AttentionChat>(p, "chats", { where: { iempresa }, orderBy: ["-fhultimo"], pageSize: Math.min(Math.max(limit, 1), LIMIT_ATTENTION_MAX) });
}

/** Mensajes de un chat de la empresa en orden cronológico (los últimos `limite`, o los anteriores a `antes`). */
export async function messages(p: AttentionStore, iempresa: string, ichat: string, limit = LIMIT_ATTENTION_POR_DEFAULT, antes?: string): Promise<AttentionMessage[]> {
  await own<AttentionChat>(p, "chats", iempresa, ichat);
  const where: Record<string, unknown> = { iempresa, ichat };
  if (antes) where["id"] = { lt: antes };
  return (await rows<AttentionMessage>(p, "mensajes", { where, orderBy: ["-id"], pageSize: Math.min(Math.max(limit, 1), LIMIT_ATTENTION_MAX) })).reverse();
}
/** @deprecated Renombrado a `messages` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const mensajes = messages;


/** Borradores pendientes de la empresa (de un chat o de todos). */
export function drafts(p: AttentionStore, iempresa: string, ichat?: string): Promise<Draft[]> {
  const where: Record<string, unknown> = { iempresa, estado: "pendiente" };
  if (ichat) where["ichat"] = ichat;
  return rows<Draft>(p, "borradores", { where, orderBy: ["id"], pageSize: LIMIT_ATTENTION_MAX });
}
/** @deprecated Renombrado a `drafts` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const borradores = drafts;


/** Ejemplos de entrenamiento de la empresa, los más recientes primero. */
export function trainings(p: AttentionStore, iempresa: string, limit = LIMIT_ATTENTION_POR_DEFAULT): Promise<Training[]> {
  return rows<Training>(p, "entrenamientos", { where: { iempresa }, orderBy: ["-id"], pageSize: Math.min(Math.max(limit, 1), LIMIT_ATTENTION_MAX) });
}
/** @deprecated Renombrado a `trainings` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const entrenamientos = trainings;


/** Quita las claves vacías de una query. */
export function cleanAttention(q: object | undefined): Record<string, string> | undefined {
  if (!q) return undefined;
  const e = Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== "");
  return e.length ? Object.fromEntries(e.map(([k, v]) => [k, String(v)])) : undefined;
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `attentionConfig` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const cfgOfAttention = attentionConfig
/** @deprecated Renombrado a `cfgOfAttention` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const cfgDeAtencion = cfgOfAttention;
;
/** @deprecated Renombrado a `ratingView` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const viewRating = ratingView
/** @deprecated Renombrado a `viewRating` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const vistaCalificacion = viewRating;
;
/** @deprecated Renombrado a `rateAttention` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const calificarAtencion = rateAttention;
/** @deprecated Renombrado a `cleanAttention` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const limpioAtencion = cleanAttention;
