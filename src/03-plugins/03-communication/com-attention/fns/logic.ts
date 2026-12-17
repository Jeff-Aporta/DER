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
import { CAPACIDADES, BLOQUEO_CODIGO_MINUTOS, CONTEXTO_ENTRENAMIENTO_MAXIMO, LIMITE_ATENCION_MAXIMO, LIMITE_ATENCION_POR_DEFECTO, MAX_INTENTOS_CODIGO, MENSAJES_CALIFICACION_MAXIMO, MS_POR_DIA, MODO_POR_DEFECTO, PLAZO_CALIFICACION_DIAS, TIPO_MENSAJE_POR_DEFECTO, VENTANA_WA_HORAS, ZAttentionConfig, ZAttentionServices, ZRateAttention, ZAttentionChannel, ZEntrante, ZSendAttention, ZModo, ZProponer, ZResolverBorrador, ZSaliente } from "../schemas.ts";
import type { AttentionStore, AttentionConfig, AttentionServices, Borrador, AttentionRating, RateAttentionInput, Canal, AttentionChannel, CanalInput, AttentionChat, AttentionClient, Entrenamiento, EntranteInput, EntranteResultado, SendAttentionInput, MapaIntentos, AttentionMessage, ModoInput, ProponerInput, ResolverBorradorInput, SalienteInput, RatingView } from "../schemas.ts";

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
function isoDe(v: unknown): string { return v == null ? "" : new Date(ms(v)).toISOString(); }

/** Id ordenable por llegada (base 36 del reloj + azar): el historial se ordena por id sin empates. */
function idNuevo(): string {
  const azar = crypto.getRandomValues(new Uint8Array(4));
  return `${Date.now().toString(36).padStart(9, "0")}${azar[0]!.toString(36)}${azar[1]!.toString(36)}${azar[2]!.toString(36)}${azar[3]!.toString(36)}`;
}

/** Dos textos iguales, comparados en tiempo constante (el código del enlace de calificación). */
function mismoTexto(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Las filas de una entidad que cumplen la consulta, como filas planas. */
async function filas<T>(p: AttentionStore, entidad: string, consulta: QuerySpecShape): Promise<T[]> {
  const c = p.controllers[entidad];
  if (!c) throw new Error(`El plugin de atención no tiene la entidad «${entidad}»`);
  return (await c.query(consulta)) as T[];
}

/** Un registro por llave primaria, como fila plana (o null). */
async function porPk<T>(p: AttentionStore, entidad: string, pk: Record<string, unknown>): Promise<T | null> {
  const c = p.controllers[entidad];
  if (!c) throw new Error(`El plugin de atención no tiene la entidad «${entidad}»`);
  const r = await c.get(pk);
  return r ? (r as T) : null;
}

/** Inserta o cambia por llave (mezcla con lo que había) y devuelve la fila final. */
async function guardar<T>(p: AttentionStore, entidad: string, pk: Record<string, unknown>, datos: Record<string, unknown>): Promise<T> {
  const c = p.controllers[entidad];
  if (!c) throw new Error(`El plugin de atención no tiene la entidad «${entidad}»`);
  const previa = await porPk<Record<string, unknown>>(p, entidad, pk);
  const final = { ...(previa ?? {}), ...datos, ...pk };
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
function servicios(p: AttentionStore): AttentionServices {
  return ZAttentionServices.parse(p.services ?? {}) as AttentionServices;
}

/** 404 genérico: nunca se distingue "no existe" de "es de otra empresa". */
function noExiste(): never { throw new HttpError(404, "No existe"); }

/** Código numérico de 4 dígitos para el enlace de calificación. */
function codigoNuevo(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0]! % 10000;
  return String(n).padStart(4, "0");
}

/** Los intentos fallidos de código, por chat (los guarda el plugin en su `state`). */
function intentosDe(p: AttentionStore): MapaIntentos {
  const guardado = p.state["intentos"];
  if (guardado instanceof Map) return guardado as MapaIntentos;
  const nuevo: MapaIntentos = new Map();
  p.state["intentos"] = nuevo;
  return nuevo;
}

/** Anota un intento fallido de código; bloquea el chat tras `maxIntentosCodigo` (15 minutos). */
function fallo(p: AttentionStore, ichat: string): never {
  const mapa = intentosDe(p);
  const e = mapa.get(ichat) ?? { n: 0, hasta: 0 };
  e.n++;
  if (e.n >= (attentionConfig(p).maxIntentosCodigo ?? MAX_INTENTOS_CODIGO)) {
    e.hasta = Date.now() + BLOQUEO_CODIGO_MINUTOS * 60_000;
    e.n = 0;
  }
  mapa.set(ichat, e);
  throw new HttpError(404, "Enlace inválido");
}

/** Un registro de ESTA empresa (404 si no existe o es de otra: nunca se distingue). */
export async function propio<T extends { iempresa: string }>(p: AttentionStore, entidad: string, iempresa: string, id: string): Promise<T> {
  const r = await porPk<T>(p, entidad, { id });
  if (!r || r.iempresa !== iempresa) return noExiste();
  return r;
}

/** Cuenta del negocio por canal y cuenta externa. */
export async function canalDe(p: AttentionStore, canal: AttentionChannel, icuenta: string): Promise<Canal | null> {
  return (await filas<Canal>(p, "canales", { where: { canal, icuenta } }))[0] ?? null;
}

/** Alta o cambio de un canal; una cuenta ya vinculada a otra empresa se rechaza. */
export async function registrarCanal(p: AttentionStore, input: CanalInput): Promise<Canal> {
  const d = validado(ZAttentionChannel, input);
  const previo = await canalDe(p, d.canal, d.icuenta);
  if (previo && previo.iempresa !== d.iempresa) throw new ValidationError("Esa cuenta ya está vinculada a otra empresa");
  return guardar<Canal>(p, "canales", { id: previo?.id ?? idNuevo() }, { iempresa: d.iempresa, canal: d.canal, icuenta: d.icuenta, nombre: d.nombre, cuenta: d.cuenta ?? previo?.cuenta ?? null, modo: d.modo ?? previo?.modo ?? MODO_POR_DEFECTO, bactivo: previo?.bactivo ?? true, fhcre: previo?.fhcre ?? ahora() });
}

/** Registra un entrante: cliente, chat y mensaje (idempotente por `iexterno`); una cuenta sin vincular no guarda nada. */
export async function registrarEntrante(p: AttentionStore, input: EntranteInput): Promise<EntranteResultado> {
  const d = validado(ZEntrante, input);
  const canal = await canalDe(p, d.canal, d.icuenta);
  if (!canal || canal.bactivo === false) return { nuevo: false, canal: null, chat: null, mensaje: null, modo: null };
  const previo = (await filas<AttentionMessage>(p, "mensajes", { where: { iempresa: canal.iempresa, iexterno: d.mensaje.iexterno } }))[0];
  if (previo) {
    const chat = await porPk<AttentionChat>(p, "chats", { id: previo.ichat });
    return { nuevo: false, canal, chat, mensaje: previo, modo: chat?.modo ?? canal.modo };
  }
  const fh = d.mensaje.fh ?? ahora();
  const ahoraIso = ahora();
  const c0 = (await filas<AttentionClient>(p, "clientes", { where: { icanal: canal.id, iexterno: d.cliente.iexterno } }))[0];
  const cliente = await guardar<AttentionClient>(p, "clientes", { id: c0?.id ?? idNuevo() }, { iempresa: canal.iempresa, icanal: canal.id, iexterno: d.cliente.iexterno, nombre: d.cliente.nombre ?? c0?.nombre ?? null, username: d.cliente.username ?? c0?.username ?? null, idioma: d.cliente.idioma ?? c0?.idioma ?? null, fhprimero: c0?.fhprimero ?? ahoraIso, fhultimo: fh });
  const ventana = d.canal === "whatsapp" ? new Date(ms(fh) + (attentionConfig(p).ventanaHoras ?? VENTANA_WA_HORAS) * 3600_000).toISOString() : null;
  const h0 = (await filas<AttentionChat>(p, "chats", { where: { icliente: cliente.id } }))[0];
  const chat = await guardar<AttentionChat>(p, "chats", { id: h0?.id ?? idNuevo() }, { iempresa: canal.iempresa, icanal: canal.id, icliente: cliente.id, modo: h0?.modo ?? null, codigo: h0?.codigo ?? codigoNuevo(), estado: "abierto", fhventana: ventana ?? h0?.fhventana ?? null, fhultimo: fh, fhcre: h0?.fhcre ?? ahoraIso });
  const mensaje = await guardar<AttentionMessage>(p, "mensajes", { id: idNuevo() }, { iempresa: canal.iempresa, ichat: chat.id, direccion: "entrante", origen: "cliente", iusuario: null, tipo: d.mensaje.tipo ?? "texto", texto: d.mensaje.texto ?? null, jcontenido: d.mensaje.contenido ?? null, ireply: d.mensaje.ireply ?? null, iexterno: d.mensaje.iexterno, estado: "recibido", error: null, fhcre: fh });
  await servicios(p).alMensaje?.(mensaje, chat);
  return { nuevo: true, canal, chat, mensaje, modo: chat.modo ?? canal.modo };
}

/**
 * Registra un mensaje SALIENTE que el canal ya envió (el bot respondió): lo deja en la conversación con su
 * identificador externo (el wamid), para que su estado (entregado, visto) se pegue a él.
 *
 * Es idempotente por `iexterno`: si el mismo wamid llega dos veces, no lo duplica.
 */
export async function registrarSaliente(p: AttentionStore, input: SalienteInput): Promise<{ nuevo: boolean; mensaje: AttentionMessage | null }> {
  const d = validado(ZSaliente, input);
  const canal = await canalDe(p, d.canal, d.icuenta);
  if (!canal || canal.bactivo === false) return { nuevo: false, mensaje: null };
  const previo = (await filas<AttentionMessage>(p, "mensajes", { where: { iempresa: canal.iempresa, iexterno: d.mensaje.iexterno } }))[0];
  if (previo) return { nuevo: false, mensaje: previo };
  const fh = ahora();
  const c0 = (await filas<AttentionClient>(p, "clientes", { where: { icanal: canal.id, iexterno: d.cliente.iexterno } }))[0];
  const cliente = await guardar<AttentionClient>(p, "clientes", { id: c0?.id ?? idNuevo() }, { iempresa: canal.iempresa, icanal: canal.id, iexterno: d.cliente.iexterno, nombre: d.cliente.nombre ?? c0?.nombre ?? null, username: d.cliente.username ?? c0?.username ?? null, idioma: d.cliente.idioma ?? c0?.idioma ?? null, fhprimero: c0?.fhprimero ?? fh, fhultimo: fh });
  const h0 = (await filas<AttentionChat>(p, "chats", { where: { icliente: cliente.id } }))[0];
  const chat = await guardar<AttentionChat>(p, "chats", { id: h0?.id ?? idNuevo() }, { iempresa: canal.iempresa, icanal: canal.id, icliente: cliente.id, modo: h0?.modo ?? null, codigo: h0?.codigo ?? codigoNuevo(), estado: "abierto", fhventana: h0?.fhventana ?? null, fhultimo: fh, fhcre: h0?.fhcre ?? fh });
  const mensaje = await guardar<AttentionMessage>(p, "mensajes", { id: idNuevo() }, { iempresa: canal.iempresa, ichat: chat.id, direccion: "saliente", origen: d.mensaje.origen ?? "bot", iusuario: null, tipo: d.mensaje.tipo ?? "texto", texto: d.mensaje.texto ?? null, jcontenido: d.mensaje.contenido ?? null, ireply: null, iexterno: d.mensaje.iexterno, estado: "enviado", error: null, fhcre: d.mensaje.fh ?? fh });
  await servicios(p).alMensaje?.(mensaje, chat);
  return { nuevo: true, mensaje };
}

/** Envía un mensaje a un chat de la empresa: valida capacidad del canal y ventana de WhatsApp; la entrega real es del consumidor. */
export async function enviar(p: AttentionStore, iempresa: string, input: SendAttentionInput): Promise<AttentionMessage> {
  const d = validado(ZSendAttention, input);
  const chat = await propio<AttentionChat>(p, "chats", iempresa, d.ichat);
  const canal = (await porPk<Canal>(p, "canales", { id: chat.icanal }))!;
  const cliente = (await porPk<AttentionClient>(p, "clientes", { id: chat.icliente }))!;
  const tipo = d.tipo ?? TIPO_MENSAJE_POR_DEFECTO;
  if (!CAPACIDADES[canal.canal].includes(tipo)) throw new ValidationError(`${canal.canal} no permite mensajes de tipo «${tipo}»`);
  if (tipo === "texto" && !d.texto?.trim()) throw new ValidationError("Escribe el texto del mensaje");
  if (tipo !== "texto" && d.contenido == null && !d.texto) throw new ValidationError(`Un mensaje de tipo «${tipo}» necesita su contenido`);
  if (canal.canal === "whatsapp" && tipo !== "plantilla" && (!chat.fhventana || ms(chat.fhventana) < Date.now())) throw new ValidationError("La ventana de servicio de WhatsApp (24 h) está cerrada: solo se puede enviar una plantilla");
  const origen = d.origen ?? "usuario";
  if (origen === "usuario" && !d.iusuario) throw new ValidationError("Falta el usuario que envía");
  let m = await guardar<AttentionMessage>(p, "mensajes", { id: idNuevo() }, { iempresa, ichat: chat.id, direccion: "saliente", origen, iusuario: d.iusuario ?? null, tipo, texto: d.texto ?? null, jcontenido: d.contenido ?? null, ireply: d.ireply ?? null, iexterno: null, estado: "pendiente", error: null, fhcre: ahora() });
  const entregar = servicios(p).entregar;
  if (entregar) {
    try {
      const r = await entregar(canal, cliente, m);
      m = await guardar<AttentionMessage>(p, "mensajes", { id: m.id }, { estado: "enviado", iexterno: (r && r.iexterno) || null });
    } catch (e) {
      m = await guardar<AttentionMessage>(p, "mensajes", { id: m.id }, { estado: "fallido", error: (e as Error).message.slice(0, 500) });
    }
  }
  await guardar(p, "chats", { id: chat.id }, { fhultimo: m.fhcre });
  await servicios(p).alMensaje?.(m, chat);
  return m;
}

/** Propuesta del bot: en `auto` se envía; en `entrenamiento` queda como borrador pendiente. */
export async function proponer(p: AttentionStore, iempresa: string, input: ProponerInput): Promise<{ enviado: boolean; mensaje: AttentionMessage | null; borrador: Borrador | null }> {
  const d = validado(ZProponer, input);
  const chat = await propio<AttentionChat>(p, "chats", iempresa, d.ichat);
  const canal = (await porPk<Canal>(p, "canales", { id: chat.icanal }))!;
  if ((chat.modo ?? canal.modo) === "auto") return { enviado: true, mensaje: await enviar(p, iempresa, { ichat: chat.id, ...(d.tipo === undefined ? {} : { tipo: d.tipo }), ...(d.texto === undefined ? {} : { texto: d.texto }), contenido: d.contenido, origen: "bot" }), borrador: null };
  const borrador = await guardar<Borrador>(p, "borradores", { id: idNuevo() }, { iempresa, ichat: chat.id, tipo: d.tipo ?? TIPO_MENSAJE_POR_DEFECTO, texto: d.texto ?? null, jcontenido: d.contenido ?? null, estado: "pendiente", iusuario: null, fhcre: ahora(), fhresuelto: null });
  return { enviado: false, mensaje: null, borrador };
}

/** Resuelve un borrador: enviar, corregir (con ejemplo), reportar error de redacción (con contexto) o descartar. */
export async function resolverBorrador(p: AttentionStore, iempresa: string, iusuario: string, input: ResolverBorradorInput): Promise<{ borrador: Borrador; mensaje: AttentionMessage | null; entrenamiento: Entrenamiento | null }> {
  const d = validado(ZResolverBorrador, input);
  const b = await propio<Borrador>(p, "borradores", iempresa, d.id);
  if (b.estado !== "pendiente") throw new ValidationError("Ese borrador ya se resolvió");
  const contexto = (await filas<AttentionMessage>(p, "mensajes", { where: { iempresa, ichat: b.ichat }, orderBy: ["-id"], pageSize: CONTEXTO_ENTRENAMIENTO_MAXIMO })).reverse().map((m) => ({ id: m.id, origen: m.origen, tipo: m.tipo, texto: m.texto }));
  const ejemplo = (clase: "correccion" | "error_redaccion", corregido: string | null, motivo: string | null) => guardar<Entrenamiento>(p, "entrenamientos", { id: idNuevo() }, { iempresa, ichat: b.ichat, iborrador: b.id, clase, propuesto: b.texto, corregido, motivo, jcontexto: contexto, iusuario, fhcre: ahora() });
  let mensaje: AttentionMessage | null = null;
  let entrenamiento: Entrenamiento | null = null;
  let estado: Borrador["estado"] = "enviado";
  if (d.accion === "enviar") {
    mensaje = await enviar(p, iempresa, { ichat: b.ichat, tipo: b.tipo, texto: b.texto, contenido: b.jcontenido, origen: "bot", iusuario });
  } else if (d.accion === "corregir") {
    if (!d.texto?.trim()) throw new ValidationError("Escribe el texto corregido");
    mensaje = await enviar(p, iempresa, { ichat: b.ichat, tipo: b.tipo, ...(d.texto === undefined ? {} : { texto: d.texto }), contenido: b.jcontenido, origen: "usuario", iusuario });
    entrenamiento = await ejemplo("correccion", d.texto ?? null, d.motivo ?? null);
    estado = "corregido";
  } else if (d.accion === "reportar") {
    if (!d.motivo?.trim()) throw new ValidationError("Cuéntale al bot qué estuvo mal (motivo)");
    entrenamiento = await ejemplo("error_redaccion", d.texto ?? null, d.motivo ?? null);
    estado = "reportado";
  } else {
    estado = "descartado";
  }
  const borrador = await guardar<Borrador>(p, "borradores", { id: b.id }, { estado, iusuario, fhresuelto: ahora() });
  return { borrador, mensaje, entrenamiento };
}

/** Cambia el modo de un chat (null = hereda) o de todo un canal. */
export async function setModo(p: AttentionStore, iempresa: string, input: ModoInput): Promise<{ actualizados: number }> {
  const d = validado(ZModo, input);
  if (d.ichat) {
    await propio<AttentionChat>(p, "chats", iempresa, d.ichat);
    await guardar(p, "chats", { id: d.ichat }, { modo: d.modo });
    return { actualizados: 1 };
  }
  if (!d.icanal || !d.modo) throw new ValidationError("Indica `ichat`, o `icanal` con un modo");
  await propio<Canal>(p, "canales", iempresa, d.icanal);
  await guardar(p, "canales", { id: d.icanal }, { modo: d.modo });
  return { actualizados: 1 };
}

/** Verifica id de chat + código de 4 dígitos (tiempo constante, con bloqueo por fuerza bruta) y devuelve el chat. */
export async function verificar(p: AttentionStore, ichat: string, codigo: string): Promise<AttentionChat> {
  const mapa = intentosDe(p);
  if ((mapa.get(ichat)?.hasta ?? 0) > Date.now()) throw new HttpError(429, "Demasiados intentos: espera unos minutos");
  const chat = await porPk<AttentionChat>(p, "chats", { id: ichat });
  if (!chat || !mismoTexto(codigo, chat.codigo)) return fallo(p, ichat);
  return chat;
}

/** Vista del enlace de calificación: mensajes enviados por usuarios o bot, cada uno con su estado de plazo y su nota. */
export async function ratingView(p: AttentionStore, ichat: string, codigo: string): Promise<RatingView> {
  const chat = await verificar(p, ichat, codigo);
  const plazoDias = attentionConfig(p).plazoCalificacionDias ?? PLAZO_CALIFICACION_DIAS;
  const limite = Date.now() - plazoDias * MS_POR_DIA;
  const salientes = (await filas<AttentionMessage>(p, "mensajes", { where: { iempresa: chat.iempresa, ichat, direccion: "saliente" }, orderBy: ["-id"], pageSize: MENSAJES_CALIFICACION_MAXIMO })).reverse();
  const notas = new Map((await filas<AttentionRating>(p, "calificaciones", { where: { iempresa: chat.iempresa, ichat } })).map((c) => [c.imensaje, c.valor]));
  return { ichat, plazoDias, mensajes: salientes.map((m) => ({ id: m.id, texto: m.texto, tipo: m.tipo, origen: m.origen, fhcre: isoDe(m.fhcre), calificacion: notas.get(m.id) ?? null, vigente: ms(m.fhcre) >= limite })) };
}

/** Califica un mensaje saliente del chat dentro del plazo; calificar de nuevo reemplaza la nota. */
export async function rateAttention(p: AttentionStore, input: RateAttentionInput): Promise<AttentionRating> {
  const d = validado(ZRateAttention, input);
  const chat = await verificar(p, d.ichat, d.codigo);
  const m = await porPk<AttentionMessage>(p, "mensajes", { id: d.imensaje });
  if (!m || m.ichat !== chat.id || m.direccion !== "saliente") throw new HttpError(404, "Ese mensaje no se puede calificar");
  const plazoDias = attentionConfig(p).plazoCalificacionDias ?? PLAZO_CALIFICACION_DIAS;
  if (ms(m.fhcre) < Date.now() - plazoDias * MS_POR_DIA) throw new ValidationError(`El plazo para calificar este mensaje (${plazoDias} días) venció`);
  const previa = (await filas<AttentionRating>(p, "calificaciones", { where: { iempresa: chat.iempresa, imensaje: m.id } }))[0];
  return guardar<AttentionRating>(p, "calificaciones", { id: previa?.id ?? idNuevo() }, { iempresa: chat.iempresa, ichat: chat.id, imensaje: m.id, valor: d.valor, jmotivos: d.motivos ?? null, comentario: d.comentario ?? null, fhcre: ahora() });
}

/** Chats de la empresa, el más reciente primero. */
export function chats(p: AttentionStore, iempresa: string, limite = LIMITE_ATENCION_POR_DEFECTO): Promise<AttentionChat[]> {
  return filas<AttentionChat>(p, "chats", { where: { iempresa }, orderBy: ["-fhultimo"], pageSize: Math.min(Math.max(limite, 1), LIMITE_ATENCION_MAXIMO) });
}

/** Mensajes de un chat de la empresa en orden cronológico (los últimos `limite`, o los anteriores a `antes`). */
export async function mensajes(p: AttentionStore, iempresa: string, ichat: string, limite = LIMITE_ATENCION_POR_DEFECTO, antes?: string): Promise<AttentionMessage[]> {
  await propio<AttentionChat>(p, "chats", iempresa, ichat);
  const where: Record<string, unknown> = { iempresa, ichat };
  if (antes) where["id"] = { lt: antes };
  return (await filas<AttentionMessage>(p, "mensajes", { where, orderBy: ["-id"], pageSize: Math.min(Math.max(limite, 1), LIMITE_ATENCION_MAXIMO) })).reverse();
}

/** Borradores pendientes de la empresa (de un chat o de todos). */
export function borradores(p: AttentionStore, iempresa: string, ichat?: string): Promise<Borrador[]> {
  const where: Record<string, unknown> = { iempresa, estado: "pendiente" };
  if (ichat) where["ichat"] = ichat;
  return filas<Borrador>(p, "borradores", { where, orderBy: ["id"], pageSize: LIMITE_ATENCION_MAXIMO });
}

/** Ejemplos de entrenamiento de la empresa, los más recientes primero. */
export function entrenamientos(p: AttentionStore, iempresa: string, limite = LIMITE_ATENCION_POR_DEFECTO): Promise<Entrenamiento[]> {
  return filas<Entrenamiento>(p, "entrenamientos", { where: { iempresa }, orderBy: ["-id"], pageSize: Math.min(Math.max(limite, 1), LIMITE_ATENCION_MAXIMO) });
}

/** Quita las claves vacías de una query. */
export function cleanAttention(q: object | undefined): Record<string, string> | undefined {
  if (!q) return undefined;
  const e = Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== "");
  return e.length ? Object.fromEntries(e.map(([k, v]) => [k, String(v)])) : undefined;
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `attentionConfig` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const cfgDeAtencion = attentionConfig;
/** @deprecated Renombrado a `ratingView` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const vistaCalificacion = ratingView;
/** @deprecated Renombrado a `rateAttention` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const calificarAtencion = rateAttention;
/** @deprecated Renombrado a `cleanAttention` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const limpioAtencion = cleanAttention;
