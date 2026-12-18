/**
 * schemas.ts (plugin de notificaciones) — los TIPOS (uno por línea), los CONTRATOS Zod y las CONSTANTES. Sin lógica de
 * negocio: aquí no hay reglas, sólo la forma de las cosas.
 *
 * - El modelo es el de una red social (tipo Facebook): el destinatario, los ACTORES agrupados ("Ana y 3 más"), el
 *   VERBO (lo que hizo), el OBJETO (`tdespacio` + `iref`), el enlace profundo, y el estado del usuario ante el aviso
 *   (vista / leída / archivada). El contador de no leídas, las preferencias por tipo y por canal, el silencio de un
 *   objeto, el digest, el tiempo real (el evento del WebSocket) y la expiración.
 * - Avisos para un usuario (o para todos) con contador de no leídas: quién lo hizo (`iactor` + `actor`, para el
 *   avatar), qué pasó, cuándo, visto o no, y a dónde lleva.
 * - Una notificación tiene destinatario (`iusuario`, o `*` = todos), título, texto, tipo, un enlace libre que
 *   interpreta el front y, opcional, la entidad de origen (`tdespacio` + `iref`). Las de `*` se marcan leídas POR USUARIO.
 * - Push fuera de la app: suscripciones por usuario y canal (`webpush` del navegador con VAPID; `fcm` de Android con
 *   Capacitor). DER guarda las suscripciones y llama a `services.enviarPush`; el envío real lo pone el consumidor.
 * - La campana (`avisos`): una fila por usuario, con su estado de lectura propio, su empresa/app, su origen y sus
 *   datos, y sus preferencias por canal.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/notificaciones.md
 */
import { z } from "zod";

import type { RowAuthor, RowCreada, RowId, McpPluginDef, QuerySpecShape, SessionInfo, TableRename, ZodOf } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Destinatario comodín: la notificación es para todos los usuarios. */
export const TODOS = "*";

/** Canales de push fuera de la app. */
export const CHANNELS_PUSH = ["webpush", "fcm"] as const
/** @deprecated Renombrado a `CHANNELS_PUSH` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CANALES_PUSH = CHANNELS_PUSH;
;

/** De qué módulo viene el aviso (lo decide quien lo crea: tiquetes, pagos, errores, mensajes…). */
export const ORIGINS_NOTICE = ["tiquete", "pago", "error", "mensaje", "sistema"] as const
/** @deprecated Renombrado a `ORIGINS_NOTICE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ORIGENES_AVISO = ORIGINS_NOTICE;
;

/** Canales de entrega de una notificación (la campana de la app es `inapp`). */
export const CHANNELS_NOTICE = ["inapp", "email", "sms", "push"] as const
/** @deprecated Renombrado a `CHANNELS_NOTICE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CANALES_AVISO = CHANNELS_NOTICE;
;

/** Prioridad del aviso (la campana la ordena y la pinta según esta). */
export const PRIORITIES_NOTICE = ["baja", "normal", "alta"] as const
/** @deprecated Renombrado a `PRIORITIES_NOTICE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const PRIORIDADES_AVISO = PRIORITIES_NOTICE;
;

/** Los tipos de aviso (lo que pasó): los de la app y los sociales (publicación, comentario, reacción, mención). */
export const TIPOS_AVISO = ["info", "exito", "alerta", "social", "post", "comentario", "reaccion", "mencion"] as const;

/** Los verbos de la notificación (lo que hizo el actor): el modelo tipo Facebook ("Ana-acting-sobre-tu-foto"). */
export const VERBS_NOTICE = ["comentó", "reaccionó", "publicó", "respondió", "mencionó", "asignó", "cambió", "solicitó", "invitó", "añadió"] as const
/** @deprecated Renombrado a `VERBS_NOTICE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VERBOS_AVISO = VERBS_NOTICE;
;

/** Los estados del usuario ante una notificación. */
export const STATES_NOTICE = ["vista", "leida", "archivada"] as const
/** @deprecated Renombrado a `STATES_NOTICE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ESTADOS_AVISO = STATES_NOTICE;
;

/** Las acciones de estado que se piden sobre unos avisos (la campana: marcar vista, leída o archivada). */
export const ACTIONS_STATE = ["ver", "leer", "archivar"] as const
/** @deprecated Renombrado a `ACTIONS_STATE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ACCIONES_ESTADO = ACTIONS_STATE;
;

/** Los periodos del digest (el resumen agrupado de lo que se acumuló). */
export const PERIODS_DIGEST = ["diario", "semanal"] as const
/** @deprecated Renombrado a `PERIODS_DIGEST` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const PERIODOS_DIGEST = PERIODS_DIGEST;
;

/** El tipo por defecto de un aviso. */
export const TIPO_NOTICE_POR_DEFAULT = "info"
/** @deprecated Renombrado a `TIPO_NOTICE_POR_DEFAULT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const TIPO_AVISO_POR_DEFECTO = TIPO_NOTICE_POR_DEFAULT;
;

/** El evento en vivo de las notificaciones (el del WebSocket de DER). */
export const EVENT_NOTICE = "notificacion"
/** @deprecated Renombrado a `EVENT_NOTICE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const EVENTO_AVISO = EVENT_NOTICE;
;

/** Cuántos actores se guardan agrupados (el resto va al resumen «y N más»). */
export const ACTORS_MAX = 5
/** @deprecated Renombrado a `ACTORS_MAX` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ACTORES_MAX = ACTORS_MAX;
;

/** Cuántos días vive un aviso por defecto (la expiración). */
export const EXPIRATION_DAYS = 30
/** @deprecated Renombrado a `EXPIRATION_DAYS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const EXPIRACION_DIAS = EXPIRATION_DAYS;
;

/** Cuántos avisos entran en cada grupo del digest. */
export const DIGEST_MAX = 5;

/** Límite de notificaciones por defecto en la bandeja. */
export const LIMIT_INBOX_POR_DEFAULT = 50
/** @deprecated Renombrado a `LIMIT_INBOX_POR_DEFAULT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const LIMITE_BANDEJA_POR_DEFECTO = LIMIT_INBOX_POR_DEFAULT;
;

/** Límite de filas máximo en las listas del plugin. */
export const LIMIT_LISTS_MAX = 200
/** @deprecated Renombrado a `LIMIT_LISTS_MAX` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const LIMITE_LISTAS_MAXIMO = LIMIT_LISTS_MAX;
;

/** Notificaciones perdidas por defecto en el resumen. */
export const LOST_POR_DEFAULT = 20
/** @deprecated Renombrado a `LOST_POR_DEFAULT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const PERDIDAS_POR_DEFECTO = LOST_POR_DEFAULT;
;

/** Canal de push por defecto. */
export const CHANNEL_PUSH_POR_DEFAULT = "webpush"
/** @deprecated Renombrado a `CHANNEL_PUSH_POR_DEFAULT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CANAL_PUSH_POR_DEFECTO = CHANNEL_PUSH_POR_DEFAULT;
;

/** Prioridad de un aviso por defecto. */
export const PRIORITY_NOTICE_POR_DEFAULT = "normal"
/** @deprecated Renombrado a `PRIORITY_NOTICE_POR_DEFAULT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const PRIORIDAD_AVISO_POR_DEFECTO = PRIORITY_NOTICE_POR_DEFAULT;
;

/** Origen de un aviso por defecto. */
export const ORIGIN_NOTICE_POR_DEFAULT = "sistema"
/** @deprecated Renombrado a `ORIGIN_NOTICE_POR_DEFAULT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ORIGEN_AVISO_POR_DEFECTO = ORIGIN_NOTICE_POR_DEFAULT;
;

/** Periodo del digest por defecto. */
export const PERIOD_DIGEST_POR_DEFAULT = "diario"
/** @deprecated Renombrado a `PERIOD_DIGEST_POR_DEFAULT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const PERIODO_DIGEST_POR_DEFECTO = PERIOD_DIGEST_POR_DEFAULT;
;

/** El módulo del que viene un aviso. */
export type OriginNotice = (typeof ORIGINS_NOTICE)[number];
/** @deprecated Renombrado a `OriginNotice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type OrigenAviso = OriginNotice;


/** El canal de entrega de un aviso. */
export type ChannelNotice = (typeof CHANNELS_NOTICE)[number];
/** @deprecated Renombrado a `ChannelNotice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CanalAviso = ChannelNotice;


/** La prioridad de un aviso. */
export type PriorityNotice = (typeof PRIORITIES_NOTICE)[number];
/** @deprecated Renombrado a `PriorityNotice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PrioridadAviso = PriorityNotice;


/** El tipo de un aviso (lo que pasó). */
export type TipoNotice = (typeof TIPOS_AVISO)[number];
/** @deprecated Renombrado a `TipoNotice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type TipoAviso = TipoNotice;


/** El verbo de un aviso (lo que hizo el actor). */
export type VerbNotice = (typeof VERBS_NOTICE)[number];
/** @deprecated Renombrado a `VerbNotice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VerboAviso = VerbNotice;


/** El estado del usuario ante una notificación. */
export type StateNotice = (typeof STATES_NOTICE)[number];
/** @deprecated Renombrado a `StateNotice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EstadoAviso = StateNotice;


/** La acción de estado que se pide sobre unos avisos. */
export type StateAction = (typeof ACTIONS_STATE)[number];

/** El periodo del digest. */
export type PeriodDigest = (typeof PERIODS_DIGEST)[number];
/** @deprecated Renombrado a `PeriodDigest` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PeriodoDigest = PeriodDigest;


/** Un actor de una notificación (quién lo hizo: su id, su nombre y su avatar). */
export type ActorNotice = { iusuario: string; nombre: string | null; avatar: string | null };
/** @deprecated Renombrado a `ActorNotice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ActorAviso = ActorNotice;


/** El objeto al que apunta la notificación (la entidad y su fila: el `RefDespacio` del aviso). */
export type ObjectNotice = { tdespacio: string | null; iref: string | null };
/** @deprecated Renombrado a `ObjectNotice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ObjetoAviso = ObjectNotice;


/** Fila de una notificación. */
export type Notification = RowId & RowCreada & RowAuthor & { iactor: string | null; actor: string | null; actores: ActorNotice[] | null; resumen: string | null; titulo: string; texto: string | null; tipo: string; verbo: string | null; enlace: string | null; tdespacio: string | null; iref: string | null; leida: string | null; vista_en: string | null; archivada_en: string | null; expira_en: string | null };

/** Fila de lectura de una notificación para todos (`*`): el estado del usuario ante ella. */
export type NotificationRead = RowCreada & RowAuthor & { inotificacion: string; vista_en: string | null; leida_en: string | null; archivada_en: string | null };

/** El estado del usuario ante una notificación (vista, leída o archivada, con su fecha). */
export type StateUsuario = { vista_en: string | null; leida_en: string | null; archivada_en: string | null };
/** @deprecated Renombrado a `StateUsuario` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EstadoUsuario = StateUsuario;


/** Un silencio: el usuario no quiere avisos de ese objeto (la entidad y su fila). */
export type SilenceNotice = RowId & RowCreada & RowAuthor & { tdespacio: string; iref: string };
/** @deprecated Renombrado a `SilenceNotice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type SilencioAviso = SilenceNotice;


/** Datos para crear notificaciones (a uno o varios destinatarios). `iactor`/`actor` = quién lo hizo (avatar y nombre). */
export type NotificarInput = { destinatarios: string[]; titulo: string; texto?: string | null; tipo?: string; verbo?: string | null; actores?: ActorNotice[] | null; enlace?: string | null; tdespacio?: string | null; iref?: string | null; iactor?: string | null; actor?: string | null; expiraEn?: string | null };

/** Marcar leídas: unas (`ids`) o todas de la sesión (`todas`). */
export type ReadInput = { ids?: string[]; todas?: boolean };
/** @deprecated Renombrado a `ReadInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type LeerInput = ReadInput;


/** El estado que se pide sobre unos avisos (ver, leer o archivar). */
export type StateNoticeInput = { ids: string[]; accion: StateAction };
/** @deprecated Renombrado a `StateNoticeInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EstadoAvisoInput = StateNoticeInput;


/** Silenciar (o quitar el silencio de) un objeto. */
export type SilenceInput = { tdespacio: string; iref: string };
/** @deprecated Renombrado a `SilenceInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type SilencioInput = SilenceInput;


/** Bandeja de un usuario: las últimas notificaciones (con `leida` resuelta para él) y el contador. */
export type Inbox = { items: Notification[]; noLeidas: number };
/** @deprecated Renombrado a `Inbox` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Bandeja = Inbox;


/** Cuántas se marcaron (la respuesta de `leer`, `leerAvisos`, `leerTodasAvisos` y `marcarEstado`). */
export type Marked = { marcadas: number };
/** @deprecated Renombrado a `Marked` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Marcadas = Marked;


/** Cuántas suscripciones se dieron de baja (la respuesta de `desuscribir`). */
export type Drops = { bajas: number };
/** @deprecated Renombrado a `Drops` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Bajas = Drops;


/** Cuántas preferencias se borraron (la respuesta de `borrarPreferencia`). */
export type Deleted = { borradas: number };
/** @deprecated Renombrado a `Deleted` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Borradas = Deleted;


/** Cuántas no leídas tiene la sesión (la respuesta de `contadorAvisos`). */
export type NoRead = { noLeidas: number };
/** @deprecated Renombrado a `NoRead` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type NoLeidas = NoRead;


/** Suscripción de push de un usuario (una por dispositivo/navegador). `claves` = p256dh/auth de Web Push. */
export type PushSubscription = RowId & RowCreada & RowAuthor & { canal: (typeof CHANNELS_PUSH)[number]; endpoint: string; claves: Record<string, string> | null; agente: string | null; activa: boolean };

/** Alta de una suscripción: `webpush` trae `endpoint` + `claves` (de `PushSubscription.toJSON()`); `fcm` trae el token en `endpoint`. */
export type SubscribeInput = { canal: (typeof CHANNELS_PUSH)[number]; endpoint: string; claves?: Record<string, string> | null; agente?: string | null };
/** @deprecated Renombrado a `SubscribeInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type SuscribirInput = SubscribeInput;


/** Envío de push que implementa el consumidor (Web Push con VAPID, FCM…). DER no envía nada por su cuenta. */
export type SendPush = (subscription: PushSubscription, notificacion: Notification) => Promise<"ok" | "caducada" | "error"> | "ok" | "caducada" | "error";
/** @deprecated Renombrado a `SendPush` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EnviarPush = SendPush;


/** Un aviso: la notificación de UN usuario (la campana). `enlace` lo interpreta el front (puede llevar `?s=`). */
export type Aviso = RowId & RowAuthor & { iempresa: string | null; iapp: string | null; tipo: string; verbo: string | null; titulo: string; cuerpo: string | null; enlace: string | null; icono: string | null; actores: ActorNotice[] | null; resumen: string | null; tdespacio: string | null; iref: string | null; prioridad: PriorityNotice; leida_en: string | null; vista_en: string | null; archivada_en: string | null; creada_en: string; origen: OriginNotice; datos: Record<string, unknown> | null; silenciada: boolean; expira_en: string | null };

/** Preferencia de un usuario en un canal: qué orígenes y qué tipos quiere, y si el canal está activo. */
export type PreferenceNotice = RowAuthor & { id: string | null; iempresa: string | null; canal: string; origenes: string[] | null; tipos: string[] | null; bactivo: boolean; fhcre: string | null; fhmod: string | null };
/** @deprecated Renombrado a `PreferenceNotice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PreferenciaAviso = PreferenceNotice;


/** Las preferencias de un usuario: lo efectivo (lo guardado manda sobre lo configurado) y los canales. */
export type PreferencesNotice = { items: PreferenceNotice[]; canales: string[] };
/** @deprecated Renombrado a `PreferencesNotice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PreferenciasAviso = PreferencesNotice;


/** Página de avisos: los más recientes primero, con el cursor de la página siguiente. */
export type PageNotices = { items: Aviso[]; cursor: string | null; hayMas: boolean; noLeidas: number };
/** @deprecated Renombrado a `PageNotices` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PaginaAvisos = PageNotices;


/** Lo que recibe quien se conecta: cuántas no leídas y las que se perdió mientras no estaba. */
export type SummaryNotices = { noLeidas: number; perdidas: Aviso[] };
/** @deprecated Renombrado a `SummaryNotices` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ResumenAvisos = SummaryNotices;


/** Filtros del listado de avisos. */
export type FilterNotices = { cursor?: string; limite?: number; noLeidas?: boolean; origen?: string; tipo?: string; iempresa?: string | null };
/** @deprecated Renombrado a `FilterNotices` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type FiltroAvisos = FilterNotices;


/** Alta de un aviso (la hacen los servicios internos: tiquetes, pagos, errores, mensajes…). */
export type CreateNoticeInput = RowAuthor & { iempresa?: string | null; iapp?: string | null; tipo?: string; verbo?: string | null; titulo: string; cuerpo?: string | null; enlace?: string | null; icono?: string | null; actores?: ActorNotice[] | null; tdespacio?: string | null; iref?: string | null; prioridad?: PriorityNotice; origen?: OriginNotice; datos?: Record<string, unknown> | null; expiraEn?: string | null };
/** @deprecated Renombrado a `CreateNoticeInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CrearAvisoInput = CreateNoticeInput;


/** Cambio de la preferencia de un canal (`origenes`: los que se aceptan; vacío o `null`: todos). */
export type PreferenceInput = { origenes?: string[] | null; tipos?: string[] | null; bactivo?: boolean };
/** @deprecated Renombrado a `PreferenceInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PreferenciaInput = PreferenceInput;


/** Un grupo del digest: los avisos del mismo tipo y origen, con su cuenta. */
export type DigestGroup = { tipo: string; origen: OriginNotice; total: number; titulo: string; items: Aviso[] };
/** @deprecated Renombrado a `DigestGroup` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type DigestGrupo = DigestGroup;


/** El digest: lo que se acumuló en el periodo, agrupado (el resumen que se envía en vez de N avisos). */
export type DigestNotices = { periodo: PeriodDigest; desde: string; hasta: string; total: number; noLeidas: number; grupos: DigestGroup[] };
/** @deprecated Renombrado a `DigestNotices` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type DigestAvisos = DigestNotices;


/** La sala de avisos en vivo (el WebSocket de DER): sólo la forma que el plugin necesita (`publicar`). */
export type RoomNotices = { publicar(d: { tipo: string; para?: string[] | "todos"; datos: Record<string, unknown> }): void };
/** @deprecated Renombrado a `RoomNotices` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type SalaAvisos = RoomNotices;


/** El evento en vivo de un aviso nuevo (evento WS «notificacion»). */
export type EventNotice = { evento: "nueva"; aviso: Aviso };
/** @deprecated Renombrado a `EventNotice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EventoAviso = EventNotice;


/** El evento en vivo de quien se conecta (evento WS «notificacion»). */
export type EventSummary = { evento: "resumen"; noLeidas: number; perdidas: Aviso[] };
/** @deprecated Renombrado a `EventSummary` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EventoResumen = EventSummary;


/** Los servicios vivos que el consumidor puede dar al plugin (`services`): los usa la lógica de `fns/logic.ts`. */
export type NotificationServices = { alNotificar?: (rows: Notification[]) => unknown; enviarPush?: SendPush; alAviso?: (notice: Aviso) => unknown; sala?: RoomNotices; contexto?: (request: Request, session: SessionInfo | null) => Promise<{ iempresa?: string | null } | null> };

/**
 * Lo que la lógica del plugin necesita de un controller (el server se lo pasa): consultar, escribir y borrar. Es un
 * contrato propio: así `fns/logic.ts` no depende del servidor y la misma lógica sirve para cualquier motor.
 */
export type NotificationsController = { get(clave: Record<string, unknown>): Promise<Record<string, unknown> | null>; post(datos: Record<string, unknown>): Promise<Record<string, unknown>>; put(datos: Record<string, unknown>): Promise<Record<string, unknown> | null>; delete(clave: Record<string, unknown>): Promise<Record<string, unknown> | null>; query(query: QuerySpecShape): Promise<Record<string, unknown>[]> };

/** Los controllers de las tablas del plugin (los que el server cablea y le pasa a la lógica). */
export type NotificationsControllers = { notificaciones: NotificationsController; lecturas: NotificationsController; suscripciones: NotificationsController; avisos: NotificationsController; preferencias: NotificationsController; silencios: NotificationsController };

/** El contexto de la lógica: los controllers del plugin, su configuración y sus servicios. */
export type NotificationsContext = { controllers: NotificationsControllers; cfg: NotificationsConfig; servicios: NotificationServices };

/** Verbos de servidor de las notificaciones (sin HTTP): el aviso para todos y el push. */
export type NotificationsVerbs = { notificar(input: NotificarInput): Promise<Notification[]>; bandeja(usuario: string, limite?: number): Promise<Inbox>; leer(usuario: string, input: ReadInput): Promise<Marked>; noLeidas(usuario: string): Promise<number>; suscribir(usuario: string, input: SubscribeInput): Promise<PushSubscription>; desuscribir(usuario: string, endpoint: string): Promise<Drops>; suscripciones(usuario: string): Promise<PushSubscription[]> };

/** Verbos de servidor de los avisos (sin HTTP): la campana por usuario. */
export type VerbsNotices = { crearAviso(input: CreateNoticeInput): Promise<Aviso>; avisos(usuario: string, filtro?: FilterNotices): Promise<PageNotices>; contadorAvisos(usuario: string, filtro?: FilterNotices): Promise<number>; leerAvisos(usuario: string, ids: string[]): Promise<Marked>; leerTodasAvisos(usuario: string): Promise<Marked>; marcarEstado(usuario: string, input: StateNoticeInput): Promise<Marked>; resumenAvisos(usuario: string, limite?: number): Promise<SummaryNotices>; digestAvisos(usuario: string, period?: PeriodDigest): Promise<DigestNotices>; preferencias(usuario: string, iempresa?: string | null): Promise<PreferencesNotice>; guardarPreferencia(usuario: string, canal: string, input: PreferenceInput, iempresa?: string | null): Promise<PreferenceNotice>; borrarPreferencia(usuario: string, canal: string): Promise<Deleted>; silenciar(usuario: string, input: SilenceInput): Promise<SilenceNotice>; quitarSilencio(usuario: string, input: SilenceInput): Promise<Deleted>; silencios(usuario: string): Promise<SilenceNotice[]>; purgarExpirados(): Promise<{ notificaciones: number; avisos: number }> };
/** @deprecated Renombrado a `VerbsNotices` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VerbosAvisos = VerbsNotices;


/** Zod de un actor de la notificación. */
export const ZActorNotice = z.strictObject({ iusuario: z.string().min(1).max(120), nombre: z.string().max(160).nullable().default(null), avatar: z.string().max(300).nullable().default(null) })
/** @deprecated Renombrado a `ZActorNotice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZActorAviso = ZActorNotice;
;

/** Zod de la creación. */
export const ZNotificar = z.strictObject({
  destinatarios: z.array(z.string().min(1).max(120)).min(1).max(500),
  titulo: z.string().min(1).max(160),
  texto: z.string().max(2000).nullish(),
  tipo: z.string().min(1).max(40).optional(),
  verbo: z.enum(VERBS_NOTICE).nullish(),
  actores: z.array(ZActorNotice).max(50).nullish(),
  enlace: z.string().max(300).nullish(),
  tdespacio: z.string().max(60).nullish(),
  iref: z.string().max(120).nullish(),
  iactor: z.string().max(120).nullish(),
  actor: z.string().max(120).nullish(),
  expiraEn: z.string().max(40).nullish(),
});

/** Zod de marcar leídas. */
export const ZRead = z.strictObject({ ids: z.array(z.string().min(1).max(40)).max(500).optional(), todas: z.boolean().optional() })
/** @deprecated Renombrado a `ZRead` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZLeer = ZRead;
;

/** Zod del estado que se pide sobre unos avisos (ver, leer o archivar). */
export const ZStateNotice = z.strictObject({ ids: z.array(z.string().min(1).max(40)).min(1).max(100), accion: z.enum(ACTIONS_STATE) })
/** @deprecated Renombrado a `ZStateNotice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZEstadoAviso = ZStateNotice;
;

/** Zod del silencio de un objeto. */
export const ZSilence = z.strictObject({ tdespacio: z.string().min(1).max(60), iref: z.string().min(1).max(120) })
/** @deprecated Renombrado a `ZSilence` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZSilencio = ZSilence;
;

/** Zod del alta de una suscripción de push. */
export const ZSubscribe = z.strictObject({
  canal: z.enum(CHANNELS_PUSH),
  endpoint: z.string().min(8).max(1000),
  claves: z.record(z.string(), z.string().max(400)).nullish(),
  agente: z.string().max(200).nullish(),
})
/** @deprecated Renombrado a `ZSubscribe` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZSuscribir = ZSubscribe;
;

/** Zod de la baja de una suscripción. */
export const ZUnsubscribe = z.strictObject({ endpoint: z.string().min(8).max(1000) })
/** @deprecated Renombrado a `ZUnsubscribe` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZDesuscribir = ZUnsubscribe;
;

/** Zod del alta de un aviso (lo crean los servicios internos). */
export const ZCreateNotice: ZodOf<CreateNoticeInput> = z.strictObject({
  iusuario: z.string().min(1).max(120),
  iempresa: z.string().min(1).max(120).nullish(),
  iapp: z.string().min(1).max(120).nullish(),
  tipo: z.string().min(1).max(40).optional(),
  verbo: z.enum(VERBS_NOTICE).nullish(),
  titulo: z.string().min(1).max(160),
  cuerpo: z.string().max(4000).nullish(),
  enlace: z.string().max(500).nullish(),
  icono: z.string().max(120).nullish(),
  actores: z.array(ZActorNotice).max(50).nullish(),
  tdespacio: z.string().max(60).nullish(),
  iref: z.string().max(120).nullish(),
  prioridad: z.enum(PRIORITIES_NOTICE).optional(),
  origen: z.enum(ORIGINS_NOTICE).optional(),
  datos: z.record(z.string(), z.unknown()).nullish(),
  expiraEn: z.string().max(40).nullish(),
})
/** @deprecated Renombrado a `ZCreateNotice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZCrearAviso = ZCreateNotice;
;

/** Zod del cambio de una preferencia de canal. */
export const ZPreferenceNotice: ZodOf<PreferenceInput> = z.strictObject({
  origenes: z.array(z.enum(ORIGINS_NOTICE)).max(ORIGINS_NOTICE.length).nullish(),
  tipos: z.array(z.enum(TIPOS_AVISO)).max(TIPOS_AVISO.length).nullish(),
  bactivo: z.boolean().optional(),
})
/** @deprecated Renombrado a `ZPreferenceNotice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZPreferenciaAviso = ZPreferenceNotice;
;

/** Zod de marcar leídos unos avisos (tope 100: un `IN` con más no cabe en D1). */
export const ZReadNotices: z.ZodType<{ ids: string[] }> = z.strictObject({
  ids: z.array(z.string().min(1).max(40)).min(1).max(100),
})
/** @deprecated Renombrado a `ZReadNotices` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZLeerAvisos = ZReadNotices;
;

/** Zod de la configuración del plugin (los canales y sus preferencias por defecto). */
export const ZNotificationsConfig = z.strictObject({
  canales: z.array(z.string().min(1).max(40)).max(20).default([...CHANNELS_NOTICE]),
  preferencias: z.record(z.string().min(1).max(40), ZPreferenceNotice).default({}),
  limite: z.number().int().min(1).max(LIMIT_LISTS_MAX).default(LIMIT_INBOX_POR_DEFAULT),
  perdidas: z.number().int().min(1).max(LIMIT_LISTS_MAX).default(LOST_POR_DEFAULT),
  expiracion: z.strictObject({ activo: z.boolean().default(true), dias: z.number().int().min(1).max(365).default(EXPIRATION_DAYS) }).default({ activo: true, dias: EXPIRATION_DAYS }),
  digest: z.strictObject({ activo: z.boolean().default(true), periodo: z.enum(PERIODS_DIGEST).default(PERIOD_DIGEST_POR_DEFAULT), max: z.number().int().min(1).max(50).default(DIGEST_MAX) }).default({ activo: true, periodo: PERIOD_DIGEST_POR_DEFAULT, max: DIGEST_MAX }),
});

/** Configuración del plugin: los canales de la app y sus preferencias por defecto (la configuración actual). */
export type NotificationsConfig = z.infer<typeof ZNotificationsConfig>;

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_NOTIFICATIONS: McpPluginDef = {
  entidades: ["notificaciones", "lecturas", "suscripciones", "avisos", "preferencias", "silencios"],
  acciones: [],
  procedimientos: ["bandeja", "leer", "notificar", "suscribir", "desuscribir", "avisos", "contadorAvisos", "resumenAvisos", "digestAvisos", "leerAvisos", "leerTodasAvisos", "marcarEstado", "crearAviso", "purgar", "preferencias", "guardarPreferencia", "borrarPreferencia", "silencios", "silenciar", "quitarSilencio"],
  descripciones: {
    bandeja: "Las ultimas notificaciones de la sesion (propias y para todos) y cuantas no ha leido.",
    leer: "Marca leidas unas notificaciones (`ids`) o todas (`todas: true`).",
    notificar: "Crea una notificacion por destinatario (`*` = todos).",
    suscribir: "Guarda la suscripcion de push de este navegador o dispositivo.",
    desuscribir: "Da de baja la suscripcion de ese `endpoint`.",
    avisos: "Los avisos de la sesion, filtrables por origen, tipo y no leidos.",
    contadorAvisos: "Cuantas notificaciones y avisos sin leer tiene la sesion.",
    resumenAvisos: "El conteo y las perdidas (para cuando el cliente se conecta).",
    digestAvisos: "Lo acumulado en el periodo, agrupado por tipo y origen.",
    leerAvisos: "Marca leidos unos avisos (`ids`).",
    leerTodasAvisos: "Marca leidos todos los avisos de la sesion.",
    marcarEstado: "Marca unos avisos como vistos, leidos o archivados.",
    crearAviso: "Crea un aviso (lo usan los servicios internos).",
    purgar: "Borra lo que ya caduco (la expiracion).",
    preferencias: "Las preferencias de aviso del usuario, por canal y por tipo.",
    guardarPreferencia: "Guarda la preferencia de un canal (origenes y tipos).",
    borrarPreferencia: "Borra la preferencia de un canal.",
    silencios: "Los objetos que el usuario silencia (de ellos no llegan avisos).",
    silenciar: "Silencia un objeto (de el no llegan avisos).",
    quitarSilencio: "Quita el silencio de un objeto.",
  },
}
/** @deprecated Renombrado a `MCP_NOTIFICATIONS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_NOTIFICACIONES = MCP_NOTIFICATIONS;
;

/** Los renombres de las tablas de este plugin (los nombres viejos): los aplica el router al sembrar (idempotentes). */
export const RENAMES_NOTIFICATIONS: readonly TableRename[] = [
  { de: "notificaciones_notificaciones", a: "com_notificaciones" },
  { de: "notificaciones_lecturas", a: "com_lecturas" },
  { de: "notificaciones_suscripciones", a: "com_suscripciones" },
  { de: "notificaciones_avisos", a: "com_avisos" },
  { de: "notificaciones_preferencias", a: "com_preferencias" },
]
/** @deprecated Renombrado a `RENAMES_NOTIFICATIONS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const RENOMBRES_NOTIFICACIONES = RENAMES_NOTIFICATIONS;
;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `StateAction` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ActionState = StateAction;
/** @deprecated Renombrado a `ActionState` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AccionEstado = ActionState;

/** @deprecated Renombrado a `Notification` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Notificacion = Notification;
/** @deprecated Renombrado a `NotificationRead` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ReadNotificacion = NotificationRead;
/** @deprecated Renombrado a `ReadNotificacion` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type LecturaNotificacion = ReadNotificacion;

/** @deprecated Renombrado a `PushSubscription` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type SubscriptionPush = PushSubscription;
/** @deprecated Renombrado a `SubscriptionPush` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type SuscripcionPush = SubscriptionPush;

/** @deprecated Renombrado a `NotificationServices` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ServicesNotifications = NotificationServices;
/** @deprecated Renombrado a `ServicesNotifications` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ServiciosNotificaciones = ServicesNotifications;

/** @deprecated Renombrado a `NotificationsController` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ControllerNotifications = NotificationsController;
/** @deprecated Renombrado a `ControllerNotifications` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ControladorNotificaciones = ControllerNotifications;

/** @deprecated Renombrado a `NotificationsControllers` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ControllersNotifications = NotificationsControllers;
/** @deprecated Renombrado a `ControllersNotifications` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ControllersNotificaciones = ControllersNotifications;

/** @deprecated Renombrado a `NotificationsContext` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ContextNotifications = NotificationsContext;
/** @deprecated Renombrado a `ContextNotifications` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ContextoNotificaciones = ContextNotifications;

/** @deprecated Renombrado a `NotificationsVerbs` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VerbsNotifications = NotificationsVerbs;
/** @deprecated Renombrado a `VerbsNotifications` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VerbosNotificaciones = VerbsNotifications;

/** @deprecated Renombrado a `ZNotificationsConfig` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZCfgNotifications = ZNotificationsConfig
/** @deprecated Renombrado a `ZCfgNotifications` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZCfgNotificaciones = ZCfgNotifications;
;
/** @deprecated Renombrado a `NotificationsConfig` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CfgNotifications = NotificationsConfig;
/** @deprecated Renombrado a `CfgNotifications` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CfgNotificaciones = CfgNotifications;

