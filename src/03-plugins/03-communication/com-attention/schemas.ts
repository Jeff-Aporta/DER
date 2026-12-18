/**
 * Tipos y Zod del plugin de atención conversacional omnicanal (WhatsApp y Telegram): canales del negocio (número o bot),
 * clientes finales con todo lo mapeable, chats con id + código de 4 dígitos, mensajes de todos los tipos (con quién lo
 * envió: cliente, usuario interno o bot), modo auto/entrenamiento con borradores que el humano corrige, envía o reporta,
 * y calificación del servicio por el cliente final (por mensaje, con motivos, dentro de un plazo configurable).
 * Es reutilizable: NO conoce al CRM; el aislamiento es por `iempresa` (cualquier inquilino) y el consumidor aporta la
 * sesión con `services.contexto`.
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/atencion.md
 */
import { z } from "zod";

import type { RowAuthor, RowCreada, RowCompany, RowId, McpPluginDef, QuerySpecShape, TableRename } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Canales soportados. */
export const CHANNELS_ATTENTION = ["whatsapp", "telegram"] as const
/** @deprecated Renombrado a `CHANNELS_ATTENTION` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CANALES_ATENCION = CHANNELS_ATTENTION;
;

/** Tipos de mensaje (el catálogo de herramientas). */
export const TIPOS_MESSAGE = ["texto", "imagen", "audio", "video", "documento", "reaccion", "botones", "opciones", "lista", "encuesta", "ubicacion", "contacto", "plantilla", "sticker"] as const
/** @deprecated Renombrado a `TIPOS_MESSAGE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const TIPOS_MENSAJE = TIPOS_MESSAGE;
;

/** Quién originó un mensaje. */
export const ORIGINS = ["cliente", "usuario", "bot"] as const
/** @deprecated Renombrado a `ORIGINS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ORIGENES = ORIGINS;
;

/** Modo de atención: `auto` (el bot responde solo) o `entrenamiento` (el bot propone, el humano decide). */
export const MODES = ["auto", "entrenamiento"] as const
/** @deprecated Renombrado a `MODES` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MODOS = MODES;
;

/** Matriz canal × capacidad: qué tipos permite cada canal (Telegram no tiene plantillas ni listas; WhatsApp no tiene encuestas nativas). */
export const CAPABILITIES: Record<(typeof CHANNELS_ATTENTION)[number], readonly (typeof TIPOS_MESSAGE)[number][]> = {
  whatsapp: ["texto", "imagen", "audio", "video", "documento", "reaccion", "botones", "opciones", "lista", "ubicacion", "contacto", "plantilla", "sticker"],
  telegram: ["texto", "imagen", "audio", "video", "documento", "reaccion", "botones", "opciones", "encuesta", "ubicacion", "contacto", "sticker"],
}
/** @deprecated Renombrado a `CAPABILITIES` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CAPACIDADES = CAPABILITIES;
;

/** Estado de un chat: abierto (en curso) o cerrado. */
export const STATES_CHAT = ["abierto", "cerrado"] as const
/** @deprecated Renombrado a `STATES_CHAT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ESTADOS_CHAT = STATES_CHAT;
;

/** Estado por defecto de un chat nuevo. */
export const STATE_CHAT_OPEN = "abierto"
/** @deprecated Renombrado a `STATE_CHAT_OPEN` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ESTADO_CHAT_ABIERTO = STATE_CHAT_OPEN;
;

/** Dirección de un mensaje: entra del canal o sale hacia él. */
export const ADDRESSES = ["entrante", "saliente"] as const
/** @deprecated Renombrado a `ADDRESSES` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const DIRECCIONES = ADDRESSES;
;

/** Estados de un borrador: lo que pasó con la propuesta del bot. */
export const STATES_DRAFT = ["pendiente", "enviado", "corregido", "reportado", "descartado"] as const
/** @deprecated Renombrado a `STATES_DRAFT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ESTADOS_BORRADOR = STATES_DRAFT;
;

/** Estado por defecto de un borrador. */
export const STATE_DRAFT_PENDING = "pendiente"
/** @deprecated Renombrado a `STATE_DRAFT_PENDING` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ESTADO_BORRADOR_PENDIENTE = STATE_DRAFT_PENDING;
;

/** Clases de un ejemplo de entrenamiento: la corrección o el error de redacción. */
export const CLASSES_TRAINING = ["correccion", "error_redaccion"] as const
/** @deprecated Renombrado a `CLASSES_TRAINING` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CLASES_ENTRENAMIENTO = CLASSES_TRAINING;
;

/** Qué se puede hacer con un borrador. */
export const ACTIONS_DRAFT = ["enviar", "corregir", "reportar", "descartar"] as const
/** @deprecated Renombrado a `ACTIONS_DRAFT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ACCIONES_BORRADOR = ACTIONS_DRAFT;
;

/** Quién origina un envío: el usuario interno o el bot. */
export const ORIGINS_SEND = ["usuario", "bot"] as const
/** @deprecated Renombrado a `ORIGINS_SEND` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ORIGENES_ENVIO = ORIGINS_SEND;
;

/** Modo por defecto de un canal nuevo. */
export const MODE_POR_DEFAULT = "entrenamiento"
/** @deprecated Renombrado a `MODE_POR_DEFAULT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MODO_POR_DEFECTO = MODE_POR_DEFAULT;
;

/** Tipo de mensaje por defecto. */
export const TIPO_MESSAGE_POR_DEFAULT = "texto"
/** @deprecated Renombrado a `TIPO_MESSAGE_POR_DEFAULT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const TIPO_MENSAJE_POR_DEFECTO = TIPO_MESSAGE_POR_DEFAULT;
;

/** Estado por defecto de un mensaje recién registrado. */
export const STATE_MESSAGE_RECEIVED = "recibido"
/** @deprecated Renombrado a `STATE_MESSAGE_RECEIVED` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ESTADO_MENSAJE_RECIBIDO = STATE_MESSAGE_RECEIVED;
;

/** Límite de filas por defecto en las rutas de listado del plugin. */
export const LIMIT_ATTENTION_POR_DEFAULT = 50
/** @deprecated Renombrado a `LIMIT_ATTENTION_POR_DEFAULT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const LIMITE_ATENCION_POR_DEFECTO = LIMIT_ATTENTION_POR_DEFAULT;
;

/** Límite de filas máximo en las rutas de listado del plugin. */
export const LIMIT_ATTENTION_MAX = 200
/** @deprecated Renombrado a `LIMIT_ATTENTION_MAX` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const LIMITE_ATENCION_MAXIMO = LIMIT_ATTENTION_MAX;
;

/** Intentos de código de calificación por defecto (después, bloqueo). */
export const MAX_INTENTOS_CODE = 5
/** @deprecated Renombrado a `MAX_INTENTOS_CODE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MAX_INTENTOS_CODIGO = MAX_INTENTOS_CODE;
;

/** Minutos de bloqueo tras agotar los intentos del código. */
export const LOCK_CODE_MINUTES = 15
/** @deprecated Renombrado a `LOCK_CODE_MINUTES` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const BLOQUEO_CODIGO_MINUTOS = LOCK_CODE_MINUTES;
;

/** Milisegundos de un día (el plazo de calificación se cuenta en días). */
export const MS_POR_DAY = 86_400_000
/** @deprecated Renombrado a `MS_POR_DAY` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MS_POR_DIA = MS_POR_DAY;
;

/** Mensajes de contexto que guarda un ejemplo de entrenamiento. */
export const CONTEXT_TRAINING_MAX = 10
/** @deprecated Renombrado a `CONTEXT_TRAINING_MAX` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CONTEXTO_ENTRENAMIENTO_MAXIMO = CONTEXT_TRAINING_MAX;
;

/** Mensajes que se revisan en la vista de calificación. */
export const MESSAGES_RATING_MAX = 100
/** @deprecated Renombrado a `MESSAGES_RATING_MAX` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MENSAJES_CALIFICACION_MAXIMO = MESSAGES_RATING_MAX;
;

/** Días por defecto para calificar un mensaje. */
export const PLAZO_RATING_DAYS = 10
/** @deprecated Renombrado a `PLAZO_RATING_DAYS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const PLAZO_CALIFICACION_DIAS = PLAZO_RATING_DAYS;
;

/** Horas de la ventana de servicio de WhatsApp (fuera de ella solo plantillas). */
export const WINDOW_WA_HOURS = 24
/** @deprecated Renombrado a `WINDOW_WA_HOURS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VENTANA_WA_HORAS = WINDOW_WA_HOURS;
;

/** Canal. */
export type AttentionChannel = (typeof CHANNELS_ATTENTION)[number];

/** Tipo de mensaje. */
export type TipoMessage = (typeof TIPOS_MESSAGE)[number];
/** @deprecated Renombrado a `TipoMessage` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type TipoMensaje = TipoMessage;


/** Origen de un mensaje. */
export type OriginMessage = (typeof ORIGINS)[number];
/** @deprecated Renombrado a `OriginMessage` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type OrigenMensaje = OriginMessage;


/** Modo de atención. */
export type AttentionMode = (typeof MODES)[number];

/** Número o bot del negocio que atiende; (`canal`, `icuenta`) pertenece a UNA sola empresa. */
export type Channel = RowId & RowCreada & RowCompany & { canal: AttentionChannel; icuenta: string; nombre: string; cuenta: string | null; modo: AttentionMode; bactivo: boolean; jdata: unknown };
/** @deprecated Renombrado a `Channel` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Canal = Channel;


/** Cliente final tal como lo expone el canal. */
export type AttentionClient = RowId & RowCompany & { icanal: string; iexterno: string; nombre: string | null; username: string | null; idioma: string | null; jetiquetas: string[] | null; icontacto: string | null; jdata: unknown; fhprimero: string; fhultimo: string };

/** Chat = un cliente en un canal; `codigo` (4 dígitos) con el id da acceso al enlace de calificación. `modo` null hereda el del canal. */
export type AttentionChat = RowId & RowCreada & RowCompany & { icanal: string; icliente: string; modo: AttentionMode | null; codigo: string; estado: (typeof STATES_CHAT)[number]; fhventana: string | null; fhultimo: string };

/** Mensaje. `iexterno` = id del canal (wamid, message_id): idempotencia. `ireply` cita otro mensaje. `jcontenido` = lo propio del tipo (media, botones, ubicación…). */
export type AttentionMessage = RowId & RowCreada & RowCompany & { ichat: string; direccion: (typeof ADDRESSES)[number]; origen: OriginMessage; iusuario: string | null; tipo: TipoMessage; texto: string | null; jcontenido: unknown; ireply: string | null; iexterno: string | null; estado: string; error: string | null };

/**
 * Un mensaje SALIENTE que el canal ya envió (el bot respondió, o el CRM lo mandó): se registra con su
 * identificador externo (el wamid) para que después su estado (entregado, visto) se pegue a él.
 */
export type OutgoingInput = { canal: AttentionChannel; icuenta: string; cliente: { iexterno: string; nombre?: string | null; username?: string | null; idioma?: string | null}; mensaje: { iexterno: string; tipo?: TipoMessage; texto?: string | null; contenido?: unknown; origen?: OriginMessage; fh?: string} };
/** @deprecated Renombrado a `OutgoingInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type SalienteInput = OutgoingInput;


/** Propuesta del bot en modo entrenamiento. */
export type Draft = RowId & RowCreada & RowCompany & { ichat: string; tipo: TipoMessage; texto: string | null; jcontenido: unknown; estado: (typeof STATES_DRAFT)[number]; iusuario: string | null; fhresuelto: string | null };
/** @deprecated Renombrado a `Draft` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Borrador = Draft;


/** Ejemplo de entrenamiento: lo propuesto, lo corregido o el error reportado, con el contexto de la conversación. */
export type Training = RowId & RowCreada & RowCompany & RowAuthor & { ichat: string; iborrador: string; clase: (typeof CLASSES_TRAINING)[number]; propuesto: string | null; corregido: string | null; motivo: string | null; jcontexto: unknown };
/** @deprecated Renombrado a `Training` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Entrenamiento = Training;


/** Calificación del cliente final a un mensaje (1 a 5) con motivos. */
export type AttentionRating = RowId & RowCreada & RowCompany & { ichat: string; imensaje: string; valor: number; jmotivos: string[] | null; comentario: string | null };

/** Configuración del plugin. */
export type AttentionConfig = { plazoCalificacionDias?: number; ventanaHoras?: number; maxIntentosCodigo?: number; canales?: ChannelInput[]};

/** Alta de un canal del negocio. */
export type ChannelInput = RowCompany & { canal: AttentionChannel; icuenta: string; nombre: string; cuenta?: string | null; modo?: AttentionMode};
/** @deprecated Renombrado a `ChannelInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CanalInput = ChannelInput;


/** Un mensaje que llega del canal (lo entrega el gateway tras verificar la firma). */
export type IncomingInput = { canal: AttentionChannel; icuenta: string; cliente: { iexterno: string; nombre?: string | null; username?: string | null; idioma?: string | null}; mensaje: { iexterno: string; tipo?: TipoMessage; texto?: string | null; contenido?: unknown; ireply?: string | null; fh?: string} };
/** @deprecated Renombrado a `IncomingInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EntranteInput = IncomingInput;


/** Resultado de registrar un entrante: `canal` null si la cuenta no está vinculada (nada se guarda). */
export type IncomingResult = { nuevo: boolean; canal: Channel | null; chat: AttentionChat | null; mensaje: AttentionMessage | null; modo: AttentionMode | null };
/** @deprecated Renombrado a `IncomingResult` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EntranteResultado = IncomingResult;


/** Envío de un mensaje a un chat. `origen` `bot` solo en modo auto o al aprobar un borrador. */
export type SendAttentionInput = { ichat: string; tipo?: TipoMessage; texto?: string | null; contenido?: unknown; ireply?: string | null; origen?: (typeof ORIGINS_SEND)[number]; iusuario?: string | null};

/** Propuesta del bot: en `auto` se envía sola; en `entrenamiento` queda como borrador. */
export type ProposeInput = { ichat: string; tipo?: TipoMessage; texto?: string | null; contenido?: unknown };
/** @deprecated Renombrado a `ProposeInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ProponerInput = ProposeInput;


/** Cómo resuelve el humano un borrador. */
export type ResolveDraftInput = RowId & { accion: (typeof ACTIONS_DRAFT)[number]; texto?: string | null; motivo?: string | null};
/** @deprecated Renombrado a `ResolveDraftInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ResolverBorradorInput = ResolveDraftInput;


/** Cambio de modo por chat o por canal. */
export type ModeInput = { ichat?: string; icanal?: string; modo: AttentionMode | null };
/** @deprecated Renombrado a `ModeInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ModoInput = ModeInput;


/** Lo que ve el cliente final en el enlace de calificación. */
export type RatingView = { ichat: string; plazoDias: number; mensajes: { id: string; texto: string | null; tipo: TipoMessage; origen: OriginMessage; fhcre: string; calificacion: number | null; vigente: boolean }[] };

/** Calificación enviada por el cliente final. */
export type RateAttentionInput = { ichat: string; codigo: string; imensaje: string; valor: number; motivos?: string[]; comentario?: string | null};

/** Sesión aportada por el consumidor: quién es y en qué empresa actúa. */
export type AttentionContext = RowCompany & RowAuthor & { rol?: string};

/** El servicio `contexto`: resuelve la sesión HTTP (quién es y en qué empresa actúa). */
export type AttentionContextService = (req: Request, session: { id?: string } | null | undefined) => Promise<AttentionContext> | AttentionContext;
/** El servicio `entregar`: manda el mensaje al canal real y devuelve su identificador externo. */
export type AttentionDeliveryService = (canal: Channel, client: AttentionClient, mensaje: AttentionMessage) => Promise<{ iexterno?: string } | void> | { iexterno?: string } | void;
/** El servicio `alMensaje`: aviso de cada mensaje (la app hace lo que quiera con él). */
export type AttentionMessageService = (mensaje: AttentionMessage, chat: AttentionChat) => Promise<void> | void;
/** Servicios del consumidor: `contexto` resuelve la sesión HTTP; `entregar` manda al canal real (devuelve el id externo). */
export type AttentionServices = { contexto?: AttentionContextService; entregar?: AttentionDeliveryService; alMensaje?: AttentionMessageService };
/** Zod de los servicios del consumidor (los que falten, no se usan). */
export const ZAttentionServices = z.object({ contexto: z.custom<AttentionContextService>((v) => typeof v === "function").optional(), entregar: z.custom<AttentionDeliveryService>((v) => typeof v === "function").optional(), alMensaje: z.custom<AttentionMessageService>((v) => typeof v === "function").optional() });

/** Intentos fallidos de calificar un chat (bloqueo por fuerza bruta). */
export type IntentosCode = { n: number; hasta: number };
/** @deprecated Renombrado a `IntentosCode` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type IntentosCodigo = IntentosCode;

/** Los intentos por chat (lo guarda el plugin en su `state`). */
export type MapIntentos = Map<string, IntentosCode>;
/** @deprecated Renombrado a `MapIntentos` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type MapaIntentos = MapIntentos;


/**
 * Controlador de una entidad del plugin: el CONTRATO que usa la lógica (el server lo arma sobre su controller real).
 * Así `fns/logic.ts` no depende del servidor y la misma lógica sirve para cualquier motor.
 */
export type AttentionController = { get(clave: Record<string, unknown>): Promise<Record<string, unknown> | null>; post(fila: Record<string, unknown>): Promise<Record<string, unknown>>; put(fila: Record<string, unknown>): Promise<Record<string, unknown> | null>; delete(clave: Record<string, unknown>): Promise<Record<string, unknown> | null>; query(query: QuerySpecShape): Promise<Record<string, unknown>[]> };

/** Lo que la lógica necesita del servidor: los controllers de las entidades, el estado, la config y los servicios del consumidor. */
export type AttentionStore = { controllers: Record<string, AttentionController>; state: Record<string, unknown>; cfg: unknown; services: AttentionServices | undefined };

/** Verbos de servidor del plugin armado. */
export type AttentionVerbs = { registrarCanal(input: ChannelInput): Promise<Channel>; canalDe(canal: AttentionChannel, icuenta: string): Promise<Channel | null>; registrarEntrante(input: IncomingInput): Promise<IncomingResult>; registrarSaliente(input: OutgoingInput): Promise<{ nuevo: boolean; mensaje: AttentionMessage | null }>; enviar(iempresa: string, input: SendAttentionInput): Promise<AttentionMessage>; proponer(iempresa: string, input: ProposeInput): Promise<{ enviado: boolean; mensaje: AttentionMessage | null; borrador: Draft | null }>; resolverBorrador(iempresa: string, iusuario: string, input: ResolveDraftInput): Promise<{ borrador: Draft; mensaje: AttentionMessage | null; entrenamiento: Training | null }>; setModo(iempresa: string, input: ModeInput): Promise<{ actualizados: number }>; chats(iempresa: string, limite?: number): Promise<AttentionChat[]>; mensajes(iempresa: string, ichat: string, limite?: number, antes?: string): Promise<AttentionMessage[]>; borradores(iempresa: string, ichat?: string): Promise<Draft[]>; entrenamientos(iempresa: string, limite?: number): Promise<Training[]>; ratingView(ichat: string, code: string): Promise<RatingView>; calificar(input: RateAttentionInput): Promise<AttentionRating> };

const id = z.string().min(1).max(40);

/** Zod del alta de un canal. */
export const ZAttentionChannel = z.strictObject({ iempresa: z.string().min(1).max(40), canal: z.enum(CHANNELS_ATTENTION), icuenta: z.string().min(1).max(120), nombre: z.string().min(1).max(160), cuenta: z.string().max(160).nullish(), modo: z.enum(MODES).optional() });

/** Zod de la configuración. */
export const ZAttentionConfig = z.strictObject({ plazoCalificacionDias: z.number().int().min(1).max(365).optional(), ventanaHoras: z.number().int().min(1).max(168).optional(), maxIntentosCodigo: z.number().int().min(1).max(20).optional(), canales: z.array(ZAttentionChannel).optional() });

/** Zod del entrante. */
export const ZIncoming = z.strictObject({ canal: z.enum(CHANNELS_ATTENTION), icuenta: z.string().min(1).max(120), cliente: z.strictObject({ iexterno: z.string().min(1).max(120), nombre: z.string().max(160).nullish(), username: z.string().max(120).nullish(), idioma: z.string().max(20).nullish() }), mensaje: z.strictObject({ iexterno: z.string().min(1).max(200), tipo: z.enum(TIPOS_MESSAGE).optional(), texto: z.string().max(8000).nullish(), contenido: z.unknown().optional(), ireply: z.string().max(40).nullish(), fh: z.string().max(40).optional() }) })
/** @deprecated Renombrado a `ZIncoming` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZEntrante = ZIncoming;
;

/** Zod del saliente (un mensaje que el canal ya envió). */
export const ZOutgoing = z.strictObject({ canal: z.enum(CHANNELS_ATTENTION), icuenta: z.string().min(1).max(120), cliente: z.strictObject({ iexterno: z.string().min(1).max(120), nombre: z.string().max(160).nullish(), username: z.string().max(120).nullish(), idioma: z.string().max(20).nullish() }), mensaje: z.strictObject({ iexterno: z.string().min(1).max(200), tipo: z.enum(TIPOS_MESSAGE).optional(), texto: z.string().max(8000).nullish(), contenido: z.unknown().optional(), origen: z.enum(ORIGINS).optional(), fh: z.string().max(40).optional() }) })
/** @deprecated Renombrado a `ZOutgoing` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZSaliente = ZOutgoing;
;

/** Zod del envío. */
export const ZSendAttention = z.strictObject({ ichat: id, tipo: z.enum(TIPOS_MESSAGE).optional(), texto: z.string().max(8000).nullish(), contenido: z.unknown().optional(), ireply: z.string().max(40).nullish(), origen: z.enum(ORIGINS_SEND).optional(), iusuario: z.string().max(120).nullish() });

/** Zod de la propuesta del bot. */
export const ZPropose = z.strictObject({ ichat: id, tipo: z.enum(TIPOS_MESSAGE).optional(), texto: z.string().max(8000).nullish(), contenido: z.unknown().optional() })
/** @deprecated Renombrado a `ZPropose` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZProponer = ZPropose;
;

/** Zod de resolver un borrador. */
export const ZResolveDraft = z.strictObject({ id, accion: z.enum(ACTIONS_DRAFT), texto: z.string().max(8000).nullish(), motivo: z.string().max(2000).nullish() })
/** @deprecated Renombrado a `ZResolveDraft` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZResolverBorrador = ZResolveDraft;
;

/** Zod del cambio de modo. */
export const ZMode = z.strictObject({ ichat: id.optional(), icanal: id.optional(), modo: z.enum(MODES).nullable() })
/** @deprecated Renombrado a `ZMode` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZModo = ZMode;
;

/** Zod de la calificación del cliente final. */
export const ZRateAttention = z.strictObject({ ichat: id, codigo: z.string().regex(/^\d{4}$/), imensaje: id, valor: z.number().int().min(1).max(5), motivos: z.array(z.string().max(80)).max(10).optional(), comentario: z.string().max(1000).nullish() });

/** Contexto de lectura sin relaciones (la lógica del plugin trabaja con filas planas). */
export const WITHOUT_INCLUDE_ATTENTION = { include: {} }
/** @deprecated Renombrado a `WITHOUT_INCLUDE_ATTENTION` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const SIN_INCLUDE_ATENCION = WITHOUT_INCLUDE_ATTENTION;
;

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_ATTENTION: McpPluginDef = {
  entidades: [],
  acciones: [],
  procedimientos: ["capacidades", "chats", "mensajes", "enviar", "borradores", "resolver", "modo", "entrenamientos", "calificacion", "calificar"],
  descripciones: {
    capacidades: "La matriz canal x tipo de mensaje que permite cada canal.",
    chats: "Los chats de la empresa (con su canal, su cliente y su estado).",
    mensajes: "Los mensajes de los chats (entrantes y salientes).",
    enviar: "Envia un mensaje por un canal, con el tipo que ese canal permita.",
    borradores: "Los borradores de respuesta (lo que se puede corregir antes de enviar).",
    resolver: "Resuelve un borrador: enviar, corregir, reportar o descartar.",
    modo: "El modo de atencion de la empresa (entrenamiento o produccion).",
    entrenamientos: "Los ejemplos de entrenamiento (las respuestas buenas y las corregidas).",
    calificacion: "La calificacion de una conversacion (la nota y su comentario).",
    calificar: "Califica (o recalifica) una conversacion.",
  },
}
/** @deprecated Renombrado a `MCP_ATTENTION` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_ATENCION = MCP_ATTENTION;
;

/** Los renombres de las tablas de este plugin (los nombres viejos): los aplica el router al sembrar (idempotentes). */
export const RENAMES_ATTENTION: readonly TableRename[] = [
  { de: "atencion_canales", a: "com_atencion_canales" },
  { de: "atencion_clientes", a: "com_atencion_clientes" },
  { de: "atencion_chats", a: "com_atencion_chats" },
  { de: "atencion_mensajes", a: "com_atencion_mensajes" },
  { de: "atencion_borradores", a: "com_atencion_borradores" },
  { de: "atencion_entrenamientos", a: "com_atencion_entrenamientos" },
  { de: "atencion_calificaciones", a: "com_atencion_calificaciones" },
]
/** @deprecated Renombrado a `RENAMES_ATTENTION` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const RENOMBRES_ATENCION = RENAMES_ATTENTION;
;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `AttentionChannel` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ChannelAttention = AttentionChannel;
/** @deprecated Renombrado a `ChannelAttention` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CanalAtencion = ChannelAttention;

/** @deprecated Renombrado a `AttentionMode` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ModeAttention = AttentionMode;
/** @deprecated Renombrado a `ModeAttention` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ModoAtencion = ModeAttention;

/** @deprecated Renombrado a `AttentionClient` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ClientAttention = AttentionClient;
/** @deprecated Renombrado a `ClientAttention` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ClienteAtencion = ClientAttention;

/** @deprecated Renombrado a `AttentionChat` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ChatAttention = AttentionChat;
/** @deprecated Renombrado a `ChatAttention` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ChatAtencion = ChatAttention;

/** @deprecated Renombrado a `AttentionMessage` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type MessageAttention = AttentionMessage;
/** @deprecated Renombrado a `MessageAttention` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type MensajeAtencion = MessageAttention;

/** @deprecated Renombrado a `AttentionRating` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type RatingAttention = AttentionRating;
/** @deprecated Renombrado a `RatingAttention` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CalificacionAtencion = RatingAttention;

/** @deprecated Renombrado a `AttentionConfig` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AtencionConfig = AttentionConfig;
/** @deprecated Renombrado a `SendAttentionInput` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EnviarAtencionInput = SendAttentionInput;
/** @deprecated Renombrado a `RatingView` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ViewRating = RatingView;
/** @deprecated Renombrado a `ViewRating` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VistaCalificacion = ViewRating;

/** @deprecated Renombrado a `RateAttentionInput` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CalificarAtencionInput = RateAttentionInput;
/** @deprecated Renombrado a `AttentionContext` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ContextAttention = AttentionContext;
/** @deprecated Renombrado a `ContextAttention` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ContextoAtencion = ContextAttention;

/** @deprecated Renombrado a `AttentionContextService` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ServiceContextAttention = AttentionContextService;
/** @deprecated Renombrado a `ServiceContextAttention` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ServicioContextoAtencion = ServiceContextAttention;

/** @deprecated Renombrado a `AttentionDeliveryService` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ServiceDeliverAttention = AttentionDeliveryService;
/** @deprecated Renombrado a `ServiceDeliverAttention` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ServicioEntregarAtencion = ServiceDeliverAttention;

/** @deprecated Renombrado a `AttentionMessageService` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ServiceMessageAttention = AttentionMessageService;
/** @deprecated Renombrado a `ServiceMessageAttention` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ServicioMensajeAtencion = ServiceMessageAttention;

/** @deprecated Renombrado a `AttentionServices` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AtencionServicios = AttentionServices;
/** @deprecated Renombrado a `ZAttentionServices` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZAtencionServicios = ZAttentionServices;
/** @deprecated Renombrado a `AttentionController` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ControllerAttention = AttentionController;
/** @deprecated Renombrado a `ControllerAttention` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ControladorAtencion = ControllerAttention;

/** @deprecated Renombrado a `AttentionStore` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type StorageAttention = AttentionStore;
/** @deprecated Renombrado a `StorageAttention` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AlmacenAtencion = StorageAttention;

/** @deprecated Renombrado a `AttentionVerbs` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VerbsAttention = AttentionVerbs;
/** @deprecated Renombrado a `VerbsAttention` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VerbosAtencion = VerbsAttention;

/** @deprecated Renombrado a `ZAttentionChannel` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZChannelAttention = ZAttentionChannel
/** @deprecated Renombrado a `ZChannelAttention` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZCanalAtencion = ZChannelAttention;
;
/** @deprecated Renombrado a `ZAttentionConfig` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZAtencionConfig = ZAttentionConfig;
/** @deprecated Renombrado a `ZSendAttention` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZEnviarAtencion = ZSendAttention;
/** @deprecated Renombrado a `ZRateAttention` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZCalificarAtencion = ZRateAttention;
