/**
 * fns/logica.ts (plugin de atención) — la LÓGICA del plugin: las reglas de la atención omnicanal y las funciones puras que las
 * sostienen. El `server.ts` sólo cablea (rutas, verbos y semilla); aquí vive el qué.
 *
 * - Aislamiento: cada fila lleva `iempresa`; todo verbo la recibe y NUNCA lee otra (un chat, borrador o mensaje de otra
 *   empresa es 404). Una cuenta del canal (`canal` + `icuenta`) pertenece a UNA sola empresa: de ahí sale a qué empresa
 *   cae cada entrante. En HTTP la empresa y el usuario salen de `services.contexto` (la pone el consumidor, p. ej. el CRM).
 * - `registrarEntrante` es idempotente por `iexterno` (wamid / message_id) y arma cliente, chat (con su código de 4
 *   dígitos) y la ventana de 24 h de WhatsApp.
 * - `enviar` valida el tipo contra la matriz canal × capacidad y la ventana de WhatsApp (fuera de ella solo plantilla);
 *   entrega con `services.entregar` y deja el estado (`enviado`, `sin_confirmar` si se cortó la
 *   conexión, `fallido` si no salió). El reintento y la limpieza viven en `fns/salientes.ts`.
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
import { CAPACIDADES, BLOQUEO_CODIGO_MINUTOS, CONTEXTO_ENTRENAMIENTO_MAXIMO, LIMITE_ATENCION_MAXIMO, LIMITE_ATENCION_POR_DEFECTO, MAX_INTENTOS_CODIGO, MENSAJES_CALIFICACION_MAXIMO, MOTIVOS_FALLO, MOTIVOS_SIN_CONFIRMAR, MS_POR_DIA, MODO_POR_DEFECTO, PLAZO_CALIFICACION_DIAS, TIPO_MENSAJE_POR_DEFECTO, VENTANA_WA_HORAS, ZAtencionConfig, ZAtencionServicios, ZCalificarAtencion, ZCanalAtencion, ZEntrante, ZEnviarAtencion, ZModo, ZProponer, ZResolverBorrador, ZSaliente } from "../schemas.ts";
import type { AlmacenAtencion, AtencionConfig, AtencionServicios, Borrador, CalificacionAtencion, CalificarAtencionInput, Canal, CanalAtencion, CanalInput, ChatAtencion, ClienteAtencion, Entrenamiento, EntranteInput, EntranteResultado, EnviarAtencionInput, MapaIntentos, MensajeAtencion, ModoInput, MotivoFallo, ProponerInput, ResolverBorradorInput, SalienteInput, VentanaChat, VistaCalificacion } from "../schemas.ts";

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

/** Un envío que no salió, con su motivo: lo lanza `services.entregar` para que el equipo sepa qué pasó y si puede reintentar. */
export class ErrorEntrega extends Error {
  /** Por qué no salió (decide si queda `fallido` o `sin_confirmar`). */
  readonly motivo: MotivoFallo;
  constructor(motivo: MotivoFallo, mensaje: string) {
    super(mensaje);
    this.name = "ErrorEntrega";
    this.motivo = motivo;
  }
}

/** Nombres de error de una conexión que se cortó: el mensaje pudo haber llegado. */
const CUT_ERRORS: readonly string[] = ["AbortError", "TimeoutError", "TimedOut", "ConnectionReset", "ConnectionAborted", "BrokenPipe", "UnexpectedEof"];

/** Lo que se guarda de una entrega que no terminó bien: `sin_confirmar` si se cortó la conexión, `fallido` si no salió. */
export function deliveryFailure(e: unknown): Pick<MensajeAtencion, "estado" | "error" | "motivo_fallo"> {
  const err = e instanceof Error ? e : new Error(String(e));
  const declared = MOTIVOS_FALLO.find((m) => m === (err as { motivo?: unknown }).motivo);
  // Un `fetch` que se corta llega como TypeError sin más señas que su texto.
  const cut = CUT_ERRORS.includes(err.name) || (err instanceof TypeError && /error sending request|fetch failed|network/i.test(err.message));
  const motivo = declared ?? (cut ? "conexion" : "rechazado");
  return { estado: MOTIVOS_SIN_CONFIRMAR.includes(motivo) ? "sin_confirmar" : "fallido", error: err.message.slice(0, 500), motivo_fallo: motivo };
}

/** Por qué NO se puede reintentar un mensaje (null = sí se puede). El cliente lo usa para no ofrecer el botón. */
export function retryBlock(m: Pick<MensajeAtencion, "tipo" | "motivo_fallo">, canal: CanalAtencion, ventana: VentanaChat | undefined): string | null {
  if (m.motivo_fallo === "destinatario_invalido") return "El número o la cuenta del cliente no es válida en este canal";
  if (canal === "whatsapp" && m.tipo !== "plantilla" && (!ventana || ventana.vencida)) return "La ventana de servicio de WhatsApp (24 h) está cerrada: solo se puede enviar una plantilla";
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

/** Registra un entrante: cliente, chat y mensaje (idempotente por `iexterno`); una cuenta sin vincular no guarda nada. */
export async function registrarEntrante(p: AlmacenAtencion, input: EntranteInput): Promise<EntranteResultado> {
  const d = validado(ZEntrante, input);
  const canal = await canalDe(p, d.canal, d.icuenta);
  if (!canal || canal.bactivo === false) return { nuevo: false, canal: null, chat: null, mensaje: null, modo: null };
  const previo = (await filas<MensajeAtencion>(p, "mensajes", { where: { iempresa: canal.iempresa, iexterno: d.mensaje.iexterno } }))[0];
  if (previo) {
    const chat = await porPk<ChatAtencion>(p, "chats", { id: previo.ichat });
    return { nuevo: false, canal, chat, mensaje: previo, modo: chat?.modo ?? canal.modo };
  }
  const fh = d.mensaje.fh ?? ahora();
  const ahoraIso = ahora();
  const c0 = (await filas<ClienteAtencion>(p, "clientes", { where: { icanal: canal.id, iexterno: d.cliente.iexterno } }))[0];
  const cliente = await guardar<ClienteAtencion>(p, "clientes", { id: c0?.id ?? idNuevo() }, { iempresa: canal.iempresa, icanal: canal.id, iexterno: d.cliente.iexterno, nombre: d.cliente.nombre ?? c0?.nombre ?? null, username: d.cliente.username ?? c0?.username ?? null, idioma: d.cliente.idioma ?? c0?.idioma ?? null, fhprimero: c0?.fhprimero ?? ahoraIso, fhultimo: fh });
  const ventana = d.canal === "whatsapp" ? new Date(ms(fh) + (cfgDeAtencion(p).ventanaHoras ?? VENTANA_WA_HORAS) * 3600_000).toISOString() : null;
  const h0 = (await filas<ChatAtencion>(p, "chats", { where: { icliente: cliente.id } }))[0];
  // Un entrante que llega tarde no acorta la ventana que abrió uno posterior.
  const fhventana = ventana && h0?.fhventana && ms(h0.fhventana) > ms(ventana) ? h0.fhventana : ventana ?? h0?.fhventana ?? null;
  const chat = await guardar<ChatAtencion>(p, "chats", { id: h0?.id ?? idNuevo() }, { iempresa: canal.iempresa, icanal: canal.id, icliente: cliente.id, modo: h0?.modo ?? null, codigo: h0?.codigo ?? codigoNuevo(), estado: "abierto", fhventana, fhultimo: fh, fhcre: h0?.fhcre ?? ahoraIso });
  const mensaje = await guardar<MensajeAtencion>(p, "mensajes", { id: idNuevo() }, { iempresa: canal.iempresa, ichat: chat.id, direccion: "entrante", origen: "cliente", iusuario: null, tipo: d.mensaje.tipo ?? "texto", texto: d.mensaje.texto ?? null, jcontenido: d.mensaje.contenido ?? null, ireply: d.mensaje.ireply ?? null, iexterno: d.mensaje.iexterno, estado: "recibido", error: null, motivo_fallo: null, intentos: null, fhintento: null, fhcre: fh });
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
  const previo = (await filas<MensajeAtencion>(p, "mensajes", { where: { iempresa: canal.iempresa, iexterno: d.mensaje.iexterno } }))[0];
  if (previo) return { nuevo: false, mensaje: previo };
  const fh = ahora();
  const c0 = (await filas<ClienteAtencion>(p, "clientes", { where: { icanal: canal.id, iexterno: d.cliente.iexterno } }))[0];
  const cliente = await guardar<ClienteAtencion>(p, "clientes", { id: c0?.id ?? idNuevo() }, { iempresa: canal.iempresa, icanal: canal.id, iexterno: d.cliente.iexterno, nombre: d.cliente.nombre ?? c0?.nombre ?? null, username: d.cliente.username ?? c0?.username ?? null, idioma: d.cliente.idioma ?? c0?.idioma ?? null, fhprimero: c0?.fhprimero ?? fh, fhultimo: fh });
  const h0 = (await filas<ChatAtencion>(p, "chats", { where: { icliente: cliente.id } }))[0];
  const chat = await guardar<ChatAtencion>(p, "chats", { id: h0?.id ?? idNuevo() }, { iempresa: canal.iempresa, icanal: canal.id, icliente: cliente.id, modo: h0?.modo ?? null, codigo: h0?.codigo ?? codigoNuevo(), estado: "abierto", fhventana: h0?.fhventana ?? null, fhultimo: fh, fhcre: h0?.fhcre ?? fh });
  const mensaje = await guardar<MensajeAtencion>(p, "mensajes", { id: idNuevo() }, { iempresa: canal.iempresa, ichat: chat.id, direccion: "saliente", origen: d.mensaje.origen ?? "bot", iusuario: null, tipo: d.mensaje.tipo ?? "texto", texto: d.mensaje.texto ?? null, jcontenido: d.mensaje.contenido ?? null, ireply: null, iexterno: d.mensaje.iexterno, estado: "enviado", error: null, motivo_fallo: null, intentos: 1, fhintento: d.mensaje.fh ?? fh, fhcre: d.mensaje.fh ?? fh });
  await servicios(p).alMensaje?.(mensaje, chat);
  return { nuevo: true, mensaje };
}

/** Envía un mensaje a un chat de la empresa: valida capacidad del canal y ventana de WhatsApp; la entrega real es del consumidor. */
export async function enviar(p: AlmacenAtencion, iempresa: string, input: EnviarAtencionInput): Promise<MensajeAtencion> {
  const d = validado(ZEnviarAtencion, input);
  const chat = await propio<ChatAtencion>(p, "chats", iempresa, d.ichat);
  const canal = (await porPk<Canal>(p, "canales", { id: chat.icanal }))!;
  const cliente = (await porPk<ClienteAtencion>(p, "clientes", { id: chat.icliente }))!;
  const tipo = d.tipo ?? TIPO_MENSAJE_POR_DEFECTO;
  if (!CAPACIDADES[canal.canal].includes(tipo)) throw new ValidationError(`${canal.canal} no permite mensajes de tipo «${tipo}»`);
  if (tipo === "texto" && !d.texto?.trim()) throw new ValidationError("Escribe el texto del mensaje");
  if (tipo !== "texto" && d.contenido == null && !d.texto) throw new ValidationError(`Un mensaje de tipo «${tipo}» necesita su contenido`);
  if (canal.canal === "whatsapp" && tipo !== "plantilla" && (!chat.fhventana || ms(chat.fhventana) < Date.now())) throw new ValidationError("La ventana de servicio de WhatsApp (24 h) está cerrada: solo se puede enviar una plantilla");
  const origen = d.origen ?? "usuario";
  if (origen === "usuario" && !d.iusuario) throw new ValidationError("Falta el usuario que envía");
  const fh = ahora();
  let m = await guardar<MensajeAtencion>(p, "mensajes", { id: idNuevo() }, { iempresa, ichat: chat.id, direccion: "saliente", origen, iusuario: d.iusuario ?? null, tipo, texto: d.texto ?? null, jcontenido: d.contenido ?? null, ireply: d.ireply ?? null, iexterno: null, estado: "pendiente", error: null, motivo_fallo: null, intentos: 1, fhintento: fh, fhcre: fh });
  const entregar = servicios(p).entregar;
  if (entregar) {
    try {
      const r = await entregar(canal, cliente, m);
      m = await guardar<MensajeAtencion>(p, "mensajes", { id: m.id }, { estado: "enviado", iexterno: (r && r.iexterno) || null });
    } catch (e) {
      m = await guardar<MensajeAtencion>(p, "mensajes", { id: m.id }, deliveryFailure(e));
    }
  }
  await guardar(p, "chats", { id: chat.id }, { fhultimo: m.fhcre });
  await servicios(p).alMensaje?.(m, chat);
  return m;
}

/** Propuesta del bot: en `auto` se envía; en `entrenamiento` queda como borrador pendiente. */
export async function proponer(p: AlmacenAtencion, iempresa: string, input: ProponerInput): Promise<{ enviado: boolean; mensaje: MensajeAtencion | null; borrador: Borrador | null }> {
  const d = validado(ZProponer, input);
  const chat = await propio<ChatAtencion>(p, "chats", iempresa, d.ichat);
  const canal = (await porPk<Canal>(p, "canales", { id: chat.icanal }))!;
  if ((chat.modo ?? canal.modo) === "auto") return { enviado: true, mensaje: await enviar(p, iempresa, { ichat: chat.id, ...(d.tipo === undefined ? {} : { tipo: d.tipo }), ...(d.texto === undefined ? {} : { texto: d.texto }), contenido: d.contenido, origen: "bot" }), borrador: null };
  const borrador = await guardar<Borrador>(p, "borradores", { id: idNuevo() }, { iempresa, ichat: chat.id, tipo: d.tipo ?? TIPO_MENSAJE_POR_DEFECTO, texto: d.texto ?? null, jcontenido: d.contenido ?? null, estado: "pendiente", iusuario: null, fhcre: ahora(), fhresuelto: null });
  return { enviado: false, mensaje: null, borrador };
}

/** Resuelve un borrador: enviar, corregir (con ejemplo), reportar error de redacción (con contexto) o descartar. */
export async function resolverBorrador(p: AlmacenAtencion, iempresa: string, iusuario: string, input: ResolverBorradorInput): Promise<{ borrador: Borrador; mensaje: MensajeAtencion | null; entrenamiento: Entrenamiento | null }> {
  const d = validado(ZResolverBorrador, input);
  const b = await propio<Borrador>(p, "borradores", iempresa, d.id);
  if (b.estado !== "pendiente") throw new ValidationError("Ese borrador ya se resolvió");
  const contexto = (await filas<MensajeAtencion>(p, "mensajes", { where: { iempresa, ichat: b.ichat }, orderBy: ["-id"], pageSize: CONTEXTO_ENTRENAMIENTO_MAXIMO })).reverse().map((m) => ({ id: m.id, origen: m.origen, tipo: m.tipo, texto: m.texto }));
  const ejemplo = (clase: "correccion" | "error_redaccion", corregido: string | null, motivo: string | null) => guardar<Entrenamiento>(p, "entrenamientos", { id: idNuevo() }, { iempresa, ichat: b.ichat, iborrador: b.id, clase, propuesto: b.texto, corregido, motivo, jcontexto: contexto, iusuario, fhcre: ahora() });
  let mensaje: MensajeAtencion | null = null;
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
  const salientes = (await filas<MensajeAtencion>(p, "mensajes", { where: { iempresa: chat.iempresa, ichat, direccion: "saliente" }, orderBy: ["-id"], pageSize: MENSAJES_CALIFICACION_MAXIMO })).reverse();
  const notas = new Map((await filas<CalificacionAtencion>(p, "calificaciones", { where: { iempresa: chat.iempresa, ichat } })).map((c) => [c.imensaje, c.valor]));
  return { ichat, plazoDias, mensajes: salientes.map((m) => ({ id: m.id, texto: m.texto, tipo: m.tipo, origen: m.origen, fhcre: isoDe(m.fhcre), calificacion: notas.get(m.id) ?? null, vigente: ms(m.fhcre) >= limite })) };
}

/** Califica un mensaje saliente del chat dentro del plazo; calificar de nuevo reemplaza la nota. */
export async function calificarAtencion(p: AlmacenAtencion, input: CalificarAtencionInput): Promise<CalificacionAtencion> {
  const d = validado(ZCalificarAtencion, input);
  const chat = await verificar(p, d.ichat, d.codigo);
  const m = await porPk<MensajeAtencion>(p, "mensajes", { id: d.imensaje });
  if (!m || m.ichat !== chat.id || m.direccion !== "saliente") throw new HttpError(404, "Ese mensaje no se puede calificar");
  const plazoDias = cfgDeAtencion(p).plazoCalificacionDias ?? PLAZO_CALIFICACION_DIAS;
  if (ms(m.fhcre) < Date.now() - plazoDias * MS_POR_DIA) throw new ValidationError(`El plazo para calificar este mensaje (${plazoDias} días) venció`);
  const previa = (await filas<CalificacionAtencion>(p, "calificaciones", { where: { iempresa: chat.iempresa, imensaje: m.id } }))[0];
  return guardar<CalificacionAtencion>(p, "calificaciones", { id: previa?.id ?? idNuevo() }, { iempresa: chat.iempresa, ichat: chat.id, imensaje: m.id, valor: d.valor, jmotivos: d.motivos ?? null, comentario: d.comentario ?? null, fhcre: ahora() });
}

/** Chats de la empresa, el más reciente primero. */
export function chats(p: AlmacenAtencion, iempresa: string, limite = LIMITE_ATENCION_POR_DEFECTO): Promise<ChatAtencion[]> {
  return filas<ChatAtencion>(p, "chats", { where: { iempresa }, orderBy: ["-fhultimo"], pageSize: Math.min(Math.max(limite, 1), LIMITE_ATENCION_MAXIMO) });
}

/** Mensajes de un chat de la empresa en orden cronológico (los últimos `limite`, o los anteriores a `antes`). */
export async function mensajes(p: AlmacenAtencion, iempresa: string, ichat: string, limite = LIMITE_ATENCION_POR_DEFECTO, antes?: string): Promise<MensajeAtencion[]> {
  await propio<ChatAtencion>(p, "chats", iempresa, ichat);
  const where: Record<string, unknown> = { iempresa, ichat };
  if (antes) where["id"] = { lt: antes };
  return (await filas<MensajeAtencion>(p, "mensajes", { where, orderBy: ["-id"], pageSize: Math.min(Math.max(limite, 1), LIMITE_ATENCION_MAXIMO) })).reverse();
}

/** Borradores pendientes de la empresa (de un chat o de todos). */
export function borradores(p: AlmacenAtencion, iempresa: string, ichat?: string): Promise<Borrador[]> {
  const where: Record<string, unknown> = { iempresa, estado: "pendiente" };
  if (ichat) where["ichat"] = ichat;
  return filas<Borrador>(p, "borradores", { where, orderBy: ["id"], pageSize: LIMITE_ATENCION_MAXIMO });
}

/** Ejemplos de entrenamiento de la empresa, los más recientes primero. */
export function entrenamientos(p: AlmacenAtencion, iempresa: string, limite = LIMITE_ATENCION_POR_DEFECTO): Promise<Entrenamiento[]> {
  return filas<Entrenamiento>(p, "entrenamientos", { where: { iempresa }, orderBy: ["-id"], pageSize: Math.min(Math.max(limite, 1), LIMITE_ATENCION_MAXIMO) });
}

/** Quita las claves vacías de una query. */
export function limpioAtencion(q: object | undefined): Record<string, string> | undefined {
  if (!q) return undefined;
  const e = Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== "");
  return e.length ? Object.fromEntries(e.map(([k, v]) => [k, String(v)])) : undefined;
}
