/**
 * fns/logica.ts (plugin de atención) — la LÓGICA del plugin: las reglas de la atención omnicanal y las funciones puras que las
 * sostienen. El `server.ts` sólo cablea (rutas, verbos y semilla); aquí vive el qué.
 *
 * - Aislamiento: cada fila lleva `iempresa`; todo verbo la recibe y NUNCA lee otra (un chat, propuesta o mensaje de otra
 *   empresa es 404). Una cuenta del canal (`canal` + `icuenta`) pertenece a UNA sola empresa: de ahí sale a qué empresa
 *   cae cada entrante. En HTTP la empresa y el usuario salen de `services.contexto` (la pone el consumidor, p. ej. el CRM).
 * - `registrarEntrante` es idempotente por `iexterno` (wamid / message_id) y arma cliente, chat (con su código de 4
 *   dígitos) y la ventana de 24 h de WhatsApp.
 * - `enviar` comprueba que el contenido cabe en el canal (`ajustarA`) y que la ventana de WhatsApp está abierta; lo entrega
 *   `fns/entregas.ts`. El reintento y la limpieza viven en `fns/salientes.ts`.
 * - Modo por chat (o el del canal): `auto` = `proponer` envía solo; `entrenamiento` = `proponer` deja una PROPUESTA: un mensaje
 *   con estado `propuesta` que el humano envía, corrige (se guarda el ejemplo), reporta con contexto o descarta. Una
 *   propuesta no es parte de la conversación: las lecturas la excluyen.
 * - El orden de un chat y de la bandeja es la hora en que el canal registró cada mensaje (`hora`) y, a igualdad, su id.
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
import { ajustarA, CAPACIDADES, contenidoDe, ESTADO_PROPUESTA, falloDeEntregas } from "../contrato/index.ts";
import type { CanalAtencion, Contenido, MensajeAtencion } from "../contrato/index.ts";
import { BLOQUEO_CODIGO_MINUTOS, CONTEXTO_ENTRENAMIENTO_MAXIMO, LIMITE_ATENCION_MAXIMO, LIMITE_ATENCION_POR_DEFECTO, MAX_INTENTOS_CODIGO, MENSAJES_CALIFICACION_MAXIMO, MENSAJES_RECIENTES, MODO_POR_DEFECTO, MS_POR_DIA, PLAZO_CALIFICACION_DIAS, SIN_PROPUESTAS, VENTANA_WA_HORAS, ZAtencionConfig, ZAtencionServicios, ZCalificarAtencion, ZCanalAtencion, ZEntrante, ZEnviarAtencion, ZModo, ZProponer, ZResolverPropuesta, ZSaliente } from "../schemas.ts";
import type { AlmacenAtencion, AtencionConfig, AtencionServicios, CabeceraMensaje, CalificacionAtencion, CalificarAtencionInput, Canal, CanalInput, ChatAtencion, ClienteAtencion, DesenlacePropuesta, Entrenamiento, EntranteInput, EntranteResultado, EnviarAtencionInput, ExtrasMensaje, MapaIntentos, ModoInput, ProponerInput, PropuestaResultado, ResolverPropuestaInput, ResolverResultado, SalienteInput, VentanaChat, VistaCalificacion } from "../schemas.ts";
import { deliver } from "./entregas.ts";
import { createMessage, markChoice, messageByExternal, messageById, readMessages } from "./mensajes.ts";

/** Valida con un Zod y lanza 400 con el detalle (el plugin no depende del servidor). */
export function validado<S extends z.ZodType>(zod: S, v: unknown): z.output<S> {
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
async function filas<T>(p: AlmacenAtencion, entidad: string, consulta: QuerySpecShape): Promise<T[]> {
  const c = p.controllers[entidad];
  if (!c) throw new Error(`El plugin de atención no tiene la entidad «${entidad}»`);
  return (await c.query(consulta)) as T[];
}

/** Un registro por llave primaria, como fila plana (o null). */
async function porPk<T>(p: AlmacenAtencion, entidad: string, pk: Record<string, unknown>): Promise<T | null> {
  const c = p.controllers[entidad];
  if (!c) throw new Error(`El plugin de atención no tiene la entidad «${entidad}»`);
  const r = await c.get(pk);
  return r ? (r as T) : null;
}

/** Inserta o cambia por llave (mezcla con lo que había) y devuelve la fila final. */
async function guardar<T>(p: AlmacenAtencion, entidad: string, pk: Record<string, unknown>, datos: Record<string, unknown>): Promise<T> {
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
export function cfgDeAtencion(p: AlmacenAtencion): AtencionConfig {
  return ZAtencionConfig.parse(p.cfg ?? {}) as AtencionConfig;
}

/** Los servicios que aporta el consumidor (`contexto`, `entregar`, `alMensaje`); los que falten, no se usan. */
export function servicios(p: AlmacenAtencion): AtencionServicios {
  return ZAtencionServicios.parse(p.services ?? {}) as AtencionServicios;
}

/** Lo que se dice cuando ya no se le puede escribir al cliente. */
const CLOSED_WINDOW = "La ventana de servicio de WhatsApp (24 h) está cerrada: hay que esperar a que el cliente vuelva a escribir";

/** Por qué NO se puede reintentar un mensaje (null = sí se puede). El cliente lo usa para no ofrecer el botón. */
export function retryBlock(m: Pick<MensajeAtencion, "entregas">, canal: CanalAtencion, ventana: VentanaChat | undefined): string | null {
  if (falloDeEntregas(m.entregas)?.motivo === "destinatario_invalido") return "El número o la cuenta del cliente no es válida en este canal";
  if (canal === "whatsapp" && (!ventana || ventana.vencida)) return CLOSED_WINDOW;
  return null;
}

/** 404 genérico: nunca se distingue "no existe" de "es de otra empresa". */
function noExiste(): never { throw new HttpError(404, "No existe"); }

/** Código numérico de 4 dígitos para el enlace de calificación. */
function codigoNuevo(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0]! % 10000;
  return String(n).padStart(4, "0");
}

/** Los intentos fallidos de código, por chat (los guarda el plugin en su `state`). */
function intentosDe(p: AlmacenAtencion): MapaIntentos {
  const guardado = p.state["intentos"];
  if (guardado instanceof Map) return guardado as MapaIntentos;
  const nuevo: MapaIntentos = new Map();
  p.state["intentos"] = nuevo;
  return nuevo;
}

/** Anota un intento fallido de código; bloquea el chat tras `maxIntentosCodigo` (15 minutos). */
function fallo(p: AlmacenAtencion, ichat: string): never {
  const mapa = intentosDe(p);
  const e = mapa.get(ichat) ?? { n: 0, hasta: 0 };
  e.n++;
  if (e.n >= (cfgDeAtencion(p).maxIntentosCodigo ?? MAX_INTENTOS_CODIGO)) {
    e.hasta = Date.now() + BLOQUEO_CODIGO_MINUTOS * 60_000;
    e.n = 0;
  }
  mapa.set(ichat, e);
  throw new HttpError(404, "Enlace inválido");
}

/** Un registro de ESTA empresa (404 si no existe o es de otra: nunca se distingue). */
export async function propio<T extends { iempresa: string }>(p: AlmacenAtencion, entidad: string, iempresa: string, id: string): Promise<T> {
  const r = await porPk<T>(p, entidad, { id });
  if (!r || r.iempresa !== iempresa) return noExiste();
  return r;
}

/** Cuenta del negocio por canal y cuenta externa. */
export async function canalDe(p: AlmacenAtencion, canal: CanalAtencion, icuenta: string): Promise<Canal | null> {
  return (await filas<Canal>(p, "canales", { where: { canal, icuenta } }))[0] ?? null;
}

/** Alta o cambio de un canal; una cuenta ya vinculada a otra empresa se rechaza. */
export async function registrarCanal(p: AlmacenAtencion, input: CanalInput): Promise<Canal> {
  const d = validado(ZCanalAtencion, input);
  const previo = await canalDe(p, d.canal, d.icuenta);
  if (previo && previo.iempresa !== d.iempresa) throw new ValidationError("Esa cuenta ya está vinculada a otra empresa");
  return guardar<Canal>(p, "canales", { id: previo?.id ?? idNuevo() }, { iempresa: d.iempresa, canal: d.canal, icuenta: d.icuenta, nombre: d.nombre, cuenta: d.cuenta ?? previo?.cuenta ?? null, modo: d.modo ?? previo?.modo ?? MODO_POR_DEFECTO, bactivo: previo?.bactivo ?? true, fhcre: previo?.fhcre ?? ahora() });
}

/** La última de dos horas (un mensaje que llega tarde no adelanta ni atrasa el chat). */
const latest = (a: string | null | undefined, b: string): string => a && ms(a) > ms(b) ? isoDe(a) : b;

/** El cliente y el chat de quien escribe (o a quien se le escribió), creados si no existían. */
async function contactOf(p: AlmacenAtencion, canal: Canal, who: EntranteInput["cliente"], fh: string, inbound: boolean): Promise<ChatAtencion> {
  const now = ahora();
  const c0 = (await filas<ClienteAtencion>(p, "clientes", { where: { icanal: canal.id, iexterno: who.iexterno } }))[0];
  const cliente = await guardar<ClienteAtencion>(p, "clientes", { id: c0?.id ?? idNuevo() }, { iempresa: canal.iempresa, icanal: canal.id, iexterno: who.iexterno, nombre: who.nombre ?? c0?.nombre ?? null, username: who.username ?? c0?.username ?? null, idioma: who.idioma ?? c0?.idioma ?? null, fhprimero: c0?.fhprimero ?? now, fhultimo: latest(c0?.fhultimo, fh) });
  const h0 = (await filas<ChatAtencion>(p, "chats", { where: { icliente: cliente.id } }))[0];
  const window = inbound && canal.canal === "whatsapp" ? new Date(ms(fh) + (cfgDeAtencion(p).ventanaHoras ?? VENTANA_WA_HORAS) * 3600_000).toISOString() : null;
  // Un entrante que llega tarde no acorta la ventana que abrió uno posterior.
  const fhventana = window ? latest(h0?.fhventana, window) : h0?.fhventana ?? null;
  return guardar<ChatAtencion>(p, "chats", { id: h0?.id ?? idNuevo() }, { iempresa: canal.iempresa, icanal: canal.id, icliente: cliente.id, modo: h0?.modo ?? null, codigo: h0?.codigo ?? codigoNuevo(), estado: "abierto", fhventana, fhultimo: latest(h0?.fhultimo, fh), fhcre: h0?.fhcre ?? now });
}

/** Registra un entrante: cliente, chat y mensaje (idempotente por `iexterno`); una cuenta sin vincular no guarda nada. */
export async function registrarEntrante(p: AlmacenAtencion, input: EntranteInput): Promise<EntranteResultado> {
  const d = validado(ZEntrante, input);
  const canal = await canalDe(p, d.canal, d.icuenta);
  if (!canal || canal.bactivo === false) return { nuevo: false, canal: null, chat: null, mensaje: null, modo: null };
  const { iexterno, fh: sentAt, tipo, crudo, elige, ...contenido } = d.mensaje;
  const previo = await messageByExternal(p, canal.iempresa, iexterno);
  if (previo) {
    const chat = await porPk<ChatAtencion>(p, "chats", { id: previo.ichat });
    return { nuevo: false, canal, chat, mensaje: previo, modo: chat?.modo ?? canal.modo };
  }
  const now = ahora();
  const fh = sentAt ? isoDe(sentAt) : now;
  const chat = await contactOf(p, canal, d.cliente, fh, true);
  const id = idNuevo();
  const chosen = elige ? await markChoice(p, chat.id, elige, id, fh) : false;
  const kind = tipo ?? (chosen ? "eleccion" : undefined);
  const head: CabeceraMensaje = { id, iempresa: canal.iempresa, ichat: chat.id, direccion: "entrante", origen: "cliente", iusuario: null, estado: "recibido", intentos: null, fhintento: null, fhenvio: sentAt ? fh : null, fhcre: now, jcrudo: crudo ?? null, ...(kind ? { tipo: kind } : {}) };
  const mensaje = await createMessage(p, head, contenido, { entregas: [{ orden: 1, intento: 1, iexterno, estado: "recibido", fhenviado: sentAt ? fh : null }] });
  await servicios(p).alMensaje?.(mensaje, chat);
  return { nuevo: true, canal, chat, mensaje, modo: chat.modo ?? canal.modo };
}

/**
 * Registra un mensaje SALIENTE que el canal ya envió (el bot respondió): lo deja en la conversación con su
 * identificador externo (el wamid), para que su estado (entregado, visto) se pegue a él.
 *
 * Es idempotente por `iexterno`: si el mismo wamid llega dos veces, no lo duplica.
 */
export async function registrarSaliente(p: AlmacenAtencion, input: SalienteInput): Promise<{ nuevo: boolean; mensaje: MensajeAtencion | null }> {
  const d = validado(ZSaliente, input);
  const canal = await canalDe(p, d.canal, d.icuenta);
  if (!canal || canal.bactivo === false) return { nuevo: false, mensaje: null };
  const { iexterno, fh: sentAt, origen, crudo, ...contenido } = d.mensaje;
  const previo = await messageByExternal(p, canal.iempresa, iexterno);
  if (previo) return { nuevo: false, mensaje: previo };
  const now = ahora();
  const fh = sentAt ? isoDe(sentAt) : now;
  const chat = await contactOf(p, canal, d.cliente, fh, false);
  const head: CabeceraMensaje = { id: idNuevo(), iempresa: canal.iempresa, ichat: chat.id, direccion: "saliente", origen: origen ?? "bot", iusuario: null, estado: "enviado", intentos: 1, fhintento: fh, fhenvio: fh, fhcre: now, jcrudo: crudo ?? null };
  const mensaje = await createMessage(p, head, contenido, { entregas: [{ orden: 1, intento: 1, iexterno, estado: "enviado", fhenviado: fh }] });
  await servicios(p).alMensaje?.(mensaje, chat);
  return { nuevo: true, mensaje };
}

/** Envía un mensaje a un chat de la empresa: comprueba que cabe en el canal y la ventana de WhatsApp; la entrega real es del consumidor. */
export async function enviar(p: AlmacenAtencion, iempresa: string, input: EnviarAtencionInput): Promise<MensajeAtencion> {
  const { ichat, origen, iusuario, ...contenido } = validado(ZEnviarAtencion, input);
  return await send(p, iempresa, { ichat, origen: origen ?? "usuario", iusuario: iusuario ?? null }, contenido);
}

/** Lo que comparten un envío del equipo, el del bot y el de una propuesta aprobada. */
async function send(p: AlmacenAtencion, iempresa: string, from: { ichat: string; origen: "usuario" | "bot"; iusuario: string | null }, contenido: Contenido, extras: ExtrasMensaje = {}): Promise<MensajeAtencion> {
  const chat = await propio<ChatAtencion>(p, "chats", iempresa, from.ichat);
  const canal = (await porPk<Canal>(p, "canales", { id: chat.icanal }))!;
  const cliente = (await porPk<ClienteAtencion>(p, "clientes", { id: chat.icliente }))!;
  const [fault] = ajustarA(contenido, CAPACIDADES[canal.canal]);
  if (fault) throw new ValidationError(`${fault.ruta}: ${fault.motivo}`);
  if (canal.canal === "whatsapp" && (!chat.fhventana || ms(chat.fhventana) < Date.now())) throw new ValidationError(CLOSED_WINDOW);
  if (from.origen === "usuario" && !from.iusuario) throw new ValidationError("Falta el usuario que envía");
  const fh = ahora();
  const head: CabeceraMensaje = { id: idNuevo(), iempresa, ichat: chat.id, direccion: "saliente", origen: from.origen, iusuario: from.iusuario, estado: "pendiente", intentos: 1, fhintento: fh, fhenvio: null, fhcre: fh };
  let m = await createMessage(p, head, contenido, { ...extras, entregas: [{ orden: 1, intento: 1, estado: "pendiente" }] });
  if (await deliver(p, canal, cliente, m)) m = (await messageById(p, m.id))!;
  await guardar(p, "chats", { id: chat.id }, { fhultimo: latest(chat.fhultimo, m.hora ?? m.fhcre) });
  await servicios(p).alMensaje?.(m, chat);
  return m;
}

/** Propuesta del bot: en `auto` se envía; en `entrenamiento` queda como un mensaje con estado `propuesta`. */
export async function proponer(p: AlmacenAtencion, iempresa: string, input: ProponerInput): Promise<PropuestaResultado> {
  const { ichat, motivo, fuentes, modelo, ms: took, ...contenido } = validado(ZProponer, input);
  const chat = await propio<ChatAtencion>(p, "chats", iempresa, ichat);
  const canal = (await porPk<Canal>(p, "canales", { id: chat.icanal }))!;
  const origin = { motivo: motivo ?? null, modelo: modelo ?? null, ms: took ?? null };
  const now = ahora();
  if ((chat.modo ?? canal.modo) === "auto") {
    const mensaje = await send(p, iempresa, { ichat: chat.id, origen: "bot", iusuario: null }, contenido, { propuesta: { ...origin, desenlace: "enviado", fhresuelto: now }, fuentes });
    return { enviado: true, mensaje, propuesta: null };
  }
  const head: CabeceraMensaje = { id: idNuevo(), iempresa, ichat: chat.id, direccion: "saliente", origen: "bot", iusuario: null, estado: ESTADO_PROPUESTA, intentos: null, fhintento: null, fhenvio: null, fhcre: now };
  return { enviado: false, mensaje: null, propuesta: await createMessage(p, head, contenido, { propuesta: { ...origin, desenlace: "pendiente" }, fuentes }) };
}

/** Cómo queda la propuesta según lo que decidió el humano. */
const OUTCOME: Readonly<Record<ResolverPropuestaInput["accion"], DesenlacePropuesta>> = { enviar: "enviado", corregir: "corregido", reportar: "reportado", descartar: "descartado" };

/** Resuelve una propuesta: enviar, corregir (con ejemplo), reportar error de redacción (con contexto) o descartar. */
export async function resolverPropuesta(p: AlmacenAtencion, iempresa: string, iusuario: string, input: ResolverPropuestaInput): Promise<ResolverResultado> {
  const d = validado(ZResolverPropuesta, input);
  const draft = await messageById(p, d.id);
  if (!draft || draft.iempresa !== iempresa || draft.estado !== ESTADO_PROPUESTA) return noExiste();
  if (d.accion === "corregir" && !d.texto?.trim()) throw new ValidationError("Escribe el texto corregido");
  if (d.accion === "reportar" && !d.motivo?.trim()) throw new ValidationError("Cuéntale al bot qué estuvo mal (motivo)");
  const context = (await readMessages(p, { where: { iempresa, ichat: draft.ichat, ...SIN_PROPUESTAS }, orderBy: MENSAJES_RECIENTES, pageSize: CONTEXTO_ENTRENAMIENTO_MAXIMO })).reverse().map((m) => ({ id: m.id, origen: m.origen, tipo: m.tipo, texto: m.texto }));
  const drafts = p.controllers["propuestas"]!;
  // Se aparta antes de enviar: dos personas que la aprueban a la vez producen un solo envío.
  if (!await drafts.change({ imensaje: draft.id, desenlace: "pendiente" }, { desenlace: OUTCOME[d.accion], iusuario, fhresuelto: ahora() })) throw new ValidationError("Esa propuesta ya se resolvió");
  let mensaje: MensajeAtencion | null = null;
  if (d.accion === "enviar" || d.accion === "corregir") {
    const contenido = { ...contenidoDe(draft), ...(d.accion === "corregir" ? { texto: d.texto ?? null } : {}) };
    try {
      mensaje = await send(p, iempresa, { ichat: draft.ichat, origen: d.accion === "enviar" ? "bot" : "usuario", iusuario }, contenido);
    } catch (e) {
      await drafts.change({ imensaje: draft.id }, { desenlace: "pendiente", iusuario: null, fhresuelto: null });
      throw e;
    }
    await drafts.change({ imensaje: draft.id }, { ienviado: mensaje.id });
  }
  const example = (clase: Entrenamiento["clase"]) => guardar<Entrenamiento>(p, "entrenamientos", { id: idNuevo() }, { iempresa, ichat: draft.ichat, iborrador: draft.id, clase, propuesto: draft.texto, corregido: d.texto ?? null, motivo: d.motivo ?? null, jcontexto: context, iusuario, fhcre: ahora() });
  const entrenamiento = d.accion === "corregir" ? await example("correccion") : d.accion === "reportar" ? await example("error_redaccion") : null;
  return { propuesta: (await messageById(p, draft.id))!, mensaje, entrenamiento };
}

/** Cambia el modo de un chat (null = hereda) o de todo un canal. */
export async function setModo(p: AlmacenAtencion, iempresa: string, input: ModoInput): Promise<{ actualizados: number }> {
  const d = validado(ZModo, input);
  if (d.ichat) {
    await propio<ChatAtencion>(p, "chats", iempresa, d.ichat);
    await guardar(p, "chats", { id: d.ichat }, { modo: d.modo });
    return { actualizados: 1 };
  }
  if (!d.icanal || !d.modo) throw new ValidationError("Indica `ichat`, o `icanal` con un modo");
  await propio<Canal>(p, "canales", iempresa, d.icanal);
  await guardar(p, "canales", { id: d.icanal }, { modo: d.modo });
  return { actualizados: 1 };
}

/** Verifica id de chat + código de 4 dígitos (tiempo constante, con bloqueo por fuerza bruta) y devuelve el chat. */
export async function verificar(p: AlmacenAtencion, ichat: string, codigo: string): Promise<ChatAtencion> {
  const mapa = intentosDe(p);
  if ((mapa.get(ichat)?.hasta ?? 0) > Date.now()) throw new HttpError(429, "Demasiados intentos: espera unos minutos");
  const chat = await porPk<ChatAtencion>(p, "chats", { id: ichat });
  if (!chat || !mismoTexto(codigo, chat.codigo)) return fallo(p, ichat);
  return chat;
}

/** Vista del enlace de calificación: mensajes enviados por usuarios o bot, cada uno con su estado de plazo y su nota. */
export async function vistaCalificacion(p: AlmacenAtencion, ichat: string, codigo: string): Promise<VistaCalificacion> {
  const chat = await verificar(p, ichat, codigo);
  const plazoDias = cfgDeAtencion(p).plazoCalificacionDias ?? PLAZO_CALIFICACION_DIAS;
  const limite = Date.now() - plazoDias * MS_POR_DIA;
  const salientes = (await readMessages(p, { where: { iempresa: chat.iempresa, ichat, direccion: "saliente", ...SIN_PROPUESTAS }, orderBy: MENSAJES_RECIENTES, pageSize: MENSAJES_CALIFICACION_MAXIMO })).reverse();
  const notas = new Map((await filas<CalificacionAtencion>(p, "calificaciones", { where: { iempresa: chat.iempresa, ichat } })).map((c) => [c.imensaje, c.valor]));
  return { ichat, plazoDias, mensajes: salientes.map((m) => ({ id: m.id, texto: m.texto, tipo: m.tipo, origen: m.origen, fhcre: m.hora ?? m.fhcre, calificacion: notas.get(m.id) ?? null, vigente: ms(m.hora ?? m.fhcre) >= limite })) };
}

/** Califica un mensaje saliente del chat dentro del plazo; calificar de nuevo reemplaza la nota. */
export async function calificarAtencion(p: AlmacenAtencion, input: CalificarAtencionInput): Promise<CalificacionAtencion> {
  const d = validado(ZCalificarAtencion, input);
  const chat = await verificar(p, d.ichat, d.codigo);
  const m = await messageById(p, d.imensaje);
  if (!m || m.ichat !== chat.id || m.direccion !== "saliente" || m.estado === ESTADO_PROPUESTA) throw new HttpError(404, "Ese mensaje no se puede calificar");
  const plazoDias = cfgDeAtencion(p).plazoCalificacionDias ?? PLAZO_CALIFICACION_DIAS;
  if (ms(m.hora ?? m.fhcre) < Date.now() - plazoDias * MS_POR_DIA) throw new ValidationError(`El plazo para calificar este mensaje (${plazoDias} días) venció`);
  const previa = (await filas<CalificacionAtencion>(p, "calificaciones", { where: { iempresa: chat.iempresa, imensaje: m.id } }))[0];
  return guardar<CalificacionAtencion>(p, "calificaciones", { id: previa?.id ?? idNuevo() }, { iempresa: chat.iempresa, ichat: chat.id, imensaje: m.id, valor: d.valor, jmotivos: d.motivos ?? null, comentario: d.comentario ?? null, fhcre: ahora() });
}

/** Chats de la empresa, el más reciente primero. */
export function chats(p: AlmacenAtencion, iempresa: string, limite = LIMITE_ATENCION_POR_DEFECTO): Promise<ChatAtencion[]> {
  return filas<ChatAtencion>(p, "chats", { where: { iempresa }, orderBy: ["-fhultimo"], pageSize: bounded(limite) });
}

const bounded = (limite: number): number => Math.min(Math.max(limite, 1), LIMITE_ATENCION_MAXIMO);

/** Mensajes de un chat de la empresa en orden cronológico (los últimos `limite`, o los anteriores al mensaje `antes`), sin las propuestas. */
export async function mensajes(p: AlmacenAtencion, iempresa: string, ichat: string, limite = LIMITE_ATENCION_POR_DEFECTO, antes?: string): Promise<MensajeAtencion[]> {
  await propio<ChatAtencion>(p, "chats", iempresa, ichat);
  const where: Record<string, unknown> = { iempresa, ichat, ...SIN_PROPUESTAS };
  const cut = antes ? await messageById(p, antes) : null;
  if (cut?.ichat === ichat && cut.hora) where["$or"] = [{ hora: { lt: cut.hora } }, { hora: cut.hora, id: { lt: cut.id } }];
  return (await readMessages(p, { where, orderBy: MENSAJES_RECIENTES, pageSize: bounded(limite) })).reverse();
}

/** Propuestas pendientes de la empresa (de un chat o de todos), la más antigua primero. */
export async function propuestas(p: AlmacenAtencion, iempresa: string, ichat?: string): Promise<MensajeAtencion[]> {
  return await readMessages(p, { where: { iempresa, estado: ESTADO_PROPUESTA, propuesta: { desenlace: "pendiente" }, ...(ichat ? { ichat } : {}) }, orderBy: ["fhcre", "id"], pageSize: LIMITE_ATENCION_MAXIMO });
}

/** Ejemplos de entrenamiento de la empresa, los más recientes primero. */
export function entrenamientos(p: AlmacenAtencion, iempresa: string, limite = LIMITE_ATENCION_POR_DEFECTO): Promise<Entrenamiento[]> {
  return filas<Entrenamiento>(p, "entrenamientos", { where: { iempresa }, orderBy: ["-id"], pageSize: bounded(limite) });
}

/** Quita las claves vacías de una query. */
export function limpioAtencion(q: object | undefined): Record<string, string> | undefined {
  if (!q) return undefined;
  const e = Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== "");
  return e.length ? Object.fromEntries(e.map(([k, v]) => [k, String(v)])) : undefined;
}
