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

import type { FilaAutor, FilaCreada, FilaId, McpPluginDef, QuerySpecShape, SessionInfo, TableRename, ZodOf } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Destinatario comodín: la notificación es para todos los usuarios. */
export const TODOS = "*";

/** Canales de push fuera de la app. */
export const CANALES_PUSH = ["webpush", "fcm"] as const;

/** De qué módulo viene el aviso (lo decide quien lo crea: tiquetes, pagos, errores, mensajes…). */
export const ORIGENES_AVISO = ["tiquete", "pago", "error", "mensaje", "sistema"] as const;

/** Canales de entrega de una notificación (la campana de la app es `inapp`). */
export const CANALES_AVISO = ["inapp", "email", "sms", "push"] as const;

/** Prioridad del aviso (la campana la ordena y la pinta según esta). */
export const PRIORIDADES_AVISO = ["baja", "normal", "alta"] as const;

/** Los tipos de aviso (lo que pasó): los de la app y los sociales (publicación, comentario, reacción, mención). */
export const TIPOS_AVISO = ["info", "exito", "alerta", "social", "post", "comentario", "reaccion", "mencion"] as const;

/** Los verbos de la notificación (lo que hizo el actor): el modelo tipo Facebook ("Ana-acting-sobre-tu-foto"). */
export const VERBOS_AVISO = ["comentó", "reaccionó", "publicó", "respondió", "mencionó", "asignó", "cambió", "solicitó", "invitó", "añadió"] as const;

/** Los estados del usuario ante una notificación. */
export const ESTADOS_AVISO = ["vista", "leida", "archivada"] as const;

/** Las acciones de estado que se piden sobre unos avisos (la campana: marcar vista, leída o archivada). */
export const ACCIONES_ESTADO = ["ver", "leer", "archivar"] as const;

/** Los periodos del digest (el resumen agrupado de lo que se acumuló). */
export const PERIODOS_DIGEST = ["diario", "semanal"] as const;

/** El tipo por defecto de un aviso. */
export const TIPO_AVISO_POR_DEFECTO = "info";

/** El evento en vivo de las notificaciones (el del WebSocket de DER). */
export const EVENTO_AVISO = "notificacion";

/** Cuántos actores se guardan agrupados (el resto va al resumen «y N más»). */
export const ACTORES_MAX = 5;

/** Cuántos días vive un aviso por defecto (la expiración). */
export const EXPIRACION_DIAS = 30;

/** Cuántos avisos entran en cada grupo del digest. */
export const DIGEST_MAX = 5;

/** Límite de notificaciones por defecto en la bandeja. */
export const LIMITE_BANDEJA_POR_DEFECTO = 50;

/** Límite de filas máximo en las listas del plugin. */
export const LIMITE_LISTAS_MAXIMO = 200;

/** Notificaciones perdidas por defecto en el resumen. */
export const PERDIDAS_POR_DEFECTO = 20;

/** Canal de push por defecto. */
export const CANAL_PUSH_POR_DEFECTO = "webpush";

/** Prioridad de un aviso por defecto. */
export const PRIORIDAD_AVISO_POR_DEFECTO = "normal";

/** Origen de un aviso por defecto. */
export const ORIGEN_AVISO_POR_DEFECTO = "sistema";

/** Periodo del digest por defecto. */
export const PERIODO_DIGEST_POR_DEFECTO = "diario";

/** El módulo del que viene un aviso. */
export type OrigenAviso = (typeof ORIGENES_AVISO)[number];

/** El canal de entrega de un aviso. */
export type CanalAviso = (typeof CANALES_AVISO)[number];

/** La prioridad de un aviso. */
export type PrioridadAviso = (typeof PRIORIDADES_AVISO)[number];

/** El tipo de un aviso (lo que pasó). */
export type TipoAviso = (typeof TIPOS_AVISO)[number];

/** El verbo de un aviso (lo que hizo el actor). */
export type VerboAviso = (typeof VERBOS_AVISO)[number];

/** El estado del usuario ante una notificación. */
export type EstadoAviso = (typeof ESTADOS_AVISO)[number];

/** La acción de estado que se pide sobre unos avisos. */
export type StateAction = (typeof ACCIONES_ESTADO)[number];

/** El periodo del digest. */
export type PeriodoDigest = (typeof PERIODOS_DIGEST)[number];

/** Un actor de una notificación (quién lo hizo: su id, su nombre y su avatar). */
export type ActorAviso = { iusuario: string; nombre: string | null; avatar: string | null };

/** El objeto al que apunta la notificación (la entidad y su fila: el `RefDespacio` del aviso). */
export type ObjetoAviso = { tdespacio: string | null; iref: string | null };

/** Fila de una notificación. */
export type Notification = FilaId & FilaCreada & FilaAutor & { iactor: string | null; actor: string | null; actores: ActorAviso[] | null; resumen: string | null; titulo: string; texto: string | null; tipo: string; verbo: string | null; enlace: string | null; tdespacio: string | null; iref: string | null; leida: string | null; vista_en: string | null; archivada_en: string | null; expira_en: string | null };

/** Fila de lectura de una notificación para todos (`*`): el estado del usuario ante ella. */
export type NotificationRead = FilaCreada & FilaAutor & { inotificacion: string; vista_en: string | null; leida_en: string | null; archivada_en: string | null };

/** El estado del usuario ante una notificación (vista, leída o archivada, con su fecha). */
export type EstadoUsuario = { vista_en: string | null; leida_en: string | null; archivada_en: string | null };

/** Un silencio: el usuario no quiere avisos de ese objeto (la entidad y su fila). */
export type SilencioAviso = FilaId & FilaCreada & FilaAutor & { tdespacio: string; iref: string };

/** Datos para crear notificaciones (a uno o varios destinatarios). `iactor`/`actor` = quién lo hizo (avatar y nombre). */
export type NotificarInput = { destinatarios: string[]; titulo: string; texto?: string | null; tipo?: string; verbo?: string | null; actores?: ActorAviso[] | null; enlace?: string | null; tdespacio?: string | null; iref?: string | null; iactor?: string | null; actor?: string | null; expiraEn?: string | null };

/** Marcar leídas: unas (`ids`) o todas de la sesión (`todas`). */
export type LeerInput = { ids?: string[]; todas?: boolean };

/** El estado que se pide sobre unos avisos (ver, leer o archivar). */
export type EstadoAvisoInput = { ids: string[]; accion: StateAction };

/** Silenciar (o quitar el silencio de) un objeto. */
export type SilencioInput = { tdespacio: string; iref: string };

/** Bandeja de un usuario: las últimas notificaciones (con `leida` resuelta para él) y el contador. */
export type Bandeja = { items: Notification[]; noLeidas: number };

/** Cuántas se marcaron (la respuesta de `leer`, `leerAvisos`, `leerTodasAvisos` y `marcarEstado`). */
export type Marcadas = { marcadas: number };

/** Cuántas suscripciones se dieron de baja (la respuesta de `desuscribir`). */
export type Bajas = { bajas: number };

/** Cuántas preferencias se borraron (la respuesta de `borrarPreferencia`). */
export type Borradas = { borradas: number };

/** Cuántas no leídas tiene la sesión (la respuesta de `contadorAvisos`). */
export type NoLeidas = { noLeidas: number };

/** Suscripción de push de un usuario (una por dispositivo/navegador). `claves` = p256dh/auth de Web Push. */
export type PushSubscription = FilaId & FilaCreada & FilaAutor & { canal: (typeof CANALES_PUSH)[number]; endpoint: string; claves: Record<string, string> | null; agente: string | null; activa: boolean };

/** Alta de una suscripción: `webpush` trae `endpoint` + `claves` (de `PushSubscription.toJSON()`); `fcm` trae el token en `endpoint`. */
export type SuscribirInput = { canal: (typeof CANALES_PUSH)[number]; endpoint: string; claves?: Record<string, string> | null; agente?: string | null };

/** Envío de push que implementa el consumidor (Web Push con VAPID, FCM…). DER no envía nada por su cuenta. */
export type EnviarPush = (suscripcion: PushSubscription, notificacion: Notification) => Promise<"ok" | "caducada" | "error"> | "ok" | "caducada" | "error";

/** Un aviso: la notificación de UN usuario (la campana). `enlace` lo interpreta el front (puede llevar `?s=`). */
export type Aviso = FilaId & FilaAutor & { iempresa: string | null; iapp: string | null; tipo: string; verbo: string | null; titulo: string; cuerpo: string | null; enlace: string | null; icono: string | null; actores: ActorAviso[] | null; resumen: string | null; tdespacio: string | null; iref: string | null; prioridad: PrioridadAviso; leida_en: string | null; vista_en: string | null; archivada_en: string | null; creada_en: string; origen: OrigenAviso; datos: Record<string, unknown> | null; silenciada: boolean; expira_en: string | null };

/** Preferencia de un usuario en un canal: qué orígenes y qué tipos quiere, y si el canal está activo. */
export type PreferenciaAviso = FilaAutor & { id: string | null; iempresa: string | null; canal: string; origenes: string[] | null; tipos: string[] | null; bactivo: boolean; fhcre: string | null; fhmod: string | null };

/** Las preferencias de un usuario: lo efectivo (lo guardado manda sobre lo configurado) y los canales. */
export type PreferenciasAviso = { items: PreferenciaAviso[]; canales: string[] };

/** Página de avisos: los más recientes primero, con el cursor de la página siguiente. */
export type PaginaAvisos = { items: Aviso[]; cursor: string | null; hayMas: boolean; noLeidas: number };

/** Lo que recibe quien se conecta: cuántas no leídas y las que se perdió mientras no estaba. */
export type ResumenAvisos = { noLeidas: number; perdidas: Aviso[] };

/** Filtros del listado de avisos. */
export type FiltroAvisos = { cursor?: string; limite?: number; noLeidas?: boolean; origen?: string; tipo?: string; iempresa?: string | null };

/** Alta de un aviso (la hacen los servicios internos: tiquetes, pagos, errores, mensajes…). */
export type CrearAvisoInput = FilaAutor & { iempresa?: string | null; iapp?: string | null; tipo?: string; verbo?: string | null; titulo: string; cuerpo?: string | null; enlace?: string | null; icono?: string | null; actores?: ActorAviso[] | null; tdespacio?: string | null; iref?: string | null; prioridad?: PrioridadAviso; origen?: OrigenAviso; datos?: Record<string, unknown> | null; expiraEn?: string | null };

/** Cambio de la preferencia de un canal (`origenes`: los que se aceptan; vacío o `null`: todos). */
export type PreferenciaInput = { origenes?: string[] | null; tipos?: string[] | null; bactivo?: boolean };

/** Un grupo del digest: los avisos del mismo tipo y origen, con su cuenta. */
export type DigestGrupo = { tipo: string; origen: OrigenAviso; total: number; titulo: string; items: Aviso[] };

/** El digest: lo que se acumuló en el periodo, agrupado (el resumen que se envía en vez de N avisos). */
export type DigestAvisos = { periodo: PeriodoDigest; desde: string; hasta: string; total: number; noLeidas: number; grupos: DigestGrupo[] };

/** La sala de avisos en vivo (el WebSocket de DER): sólo la forma que el plugin necesita (`publicar`). */
export type SalaAvisos = { publicar(d: { tipo: string; para?: string[] | "todos"; datos: Record<string, unknown> }): void };

/** El evento en vivo de un aviso nuevo (evento WS «notificacion»). */
export type EventoAviso = { evento: "nueva"; aviso: Aviso };

/** El evento en vivo de quien se conecta (evento WS «notificacion»). */
export type EventoResumen = { evento: "resumen"; noLeidas: number; perdidas: Aviso[] };

/** Los servicios vivos que el consumidor puede dar al plugin (`services`): los usa la lógica de `fns/logic.ts`. */
export type NotificationServices = { alNotificar?: (filas: Notification[]) => unknown; enviarPush?: EnviarPush; alAviso?: (aviso: Aviso) => unknown; sala?: SalaAvisos; contexto?: (request: Request, sesion: SessionInfo | null) => Promise<{ iempresa?: string | null } | null> };

/**
 * Lo que la lógica del plugin necesita de un controller (el server se lo pasa): consultar, escribir y borrar. Es un
 * contrato propio: así `fns/logic.ts` no depende del servidor y la misma lógica sirve para cualquier motor.
 */
export type NotificationsController = { get(clave: Record<string, unknown>): Promise<Record<string, unknown> | null>; post(datos: Record<string, unknown>): Promise<Record<string, unknown>>; put(datos: Record<string, unknown>): Promise<Record<string, unknown> | null>; delete(clave: Record<string, unknown>): Promise<Record<string, unknown> | null>; query(consulta: QuerySpecShape): Promise<Record<string, unknown>[]> };

/** Los controllers de las tablas del plugin (los que el server cablea y le pasa a la lógica). */
export type NotificationsControllers = { notificaciones: NotificationsController; lecturas: NotificationsController; suscripciones: NotificationsController; avisos: NotificationsController; preferencias: NotificationsController; silencios: NotificationsController };

/** El contexto de la lógica: los controllers del plugin, su configuración y sus servicios. */
export type NotificationsContext = { controllers: NotificationsControllers; cfg: NotificationsConfig; servicios: NotificationServices };

/** Verbos de servidor de las notificaciones (sin HTTP): el aviso para todos y el push. */
export type NotificationsVerbs = { notificar(input: NotificarInput): Promise<Notification[]>; bandeja(usuario: string, limite?: number): Promise<Bandeja>; leer(usuario: string, input: LeerInput): Promise<Marcadas>; noLeidas(usuario: string): Promise<number>; suscribir(usuario: string, input: SuscribirInput): Promise<PushSubscription>; desuscribir(usuario: string, endpoint: string): Promise<Bajas>; suscripciones(usuario: string): Promise<PushSubscription[]> };

/** Verbos de servidor de los avisos (sin HTTP): la campana por usuario. */
export type VerbosAvisos = { crearAviso(input: CrearAvisoInput): Promise<Aviso>; avisos(usuario: string, filtro?: FiltroAvisos): Promise<PaginaAvisos>; contadorAvisos(usuario: string, filtro?: FiltroAvisos): Promise<number>; leerAvisos(usuario: string, ids: string[]): Promise<Marcadas>; leerTodasAvisos(usuario: string): Promise<Marcadas>; marcarEstado(usuario: string, input: EstadoAvisoInput): Promise<Marcadas>; resumenAvisos(usuario: string, limite?: number): Promise<ResumenAvisos>; digestAvisos(usuario: string, periodo?: PeriodoDigest): Promise<DigestAvisos>; preferencias(usuario: string, iempresa?: string | null): Promise<PreferenciasAviso>; guardarPreferencia(usuario: string, canal: string, input: PreferenciaInput, iempresa?: string | null): Promise<PreferenciaAviso>; borrarPreferencia(usuario: string, canal: string): Promise<Borradas>; silenciar(usuario: string, input: SilencioInput): Promise<SilencioAviso>; quitarSilencio(usuario: string, input: SilencioInput): Promise<Borradas>; silencios(usuario: string): Promise<SilencioAviso[]>; purgarExpirados(): Promise<{ notificaciones: number; avisos: number }> };

/** Zod de un actor de la notificación. */
export const ZActorAviso = z.strictObject({ iusuario: z.string().min(1).max(120), nombre: z.string().max(160).nullable().default(null), avatar: z.string().max(300).nullable().default(null) });

/** Zod de la creación. */
export const ZNotificar = z.strictObject({
  destinatarios: z.array(z.string().min(1).max(120)).min(1).max(500),
  titulo: z.string().min(1).max(160),
  texto: z.string().max(2000).nullish(),
  tipo: z.string().min(1).max(40).optional(),
  verbo: z.enum(VERBOS_AVISO).nullish(),
  actores: z.array(ZActorAviso).max(50).nullish(),
  enlace: z.string().max(300).nullish(),
  tdespacio: z.string().max(60).nullish(),
  iref: z.string().max(120).nullish(),
  iactor: z.string().max(120).nullish(),
  actor: z.string().max(120).nullish(),
  expiraEn: z.string().max(40).nullish(),
});

/** Zod de marcar leídas. */
export const ZLeer = z.strictObject({ ids: z.array(z.string().min(1).max(40)).max(500).optional(), todas: z.boolean().optional() });

/** Zod del estado que se pide sobre unos avisos (ver, leer o archivar). */
export const ZEstadoAviso = z.strictObject({ ids: z.array(z.string().min(1).max(40)).min(1).max(100), accion: z.enum(ACCIONES_ESTADO) });

/** Zod del silencio de un objeto. */
export const ZSilencio = z.strictObject({ tdespacio: z.string().min(1).max(60), iref: z.string().min(1).max(120) });

/** Zod del alta de una suscripción de push. */
export const ZSuscribir = z.strictObject({
  canal: z.enum(CANALES_PUSH),
  endpoint: z.string().min(8).max(1000),
  claves: z.record(z.string(), z.string().max(400)).nullish(),
  agente: z.string().max(200).nullish(),
});

/** Zod de la baja de una suscripción. */
export const ZDesuscribir = z.strictObject({ endpoint: z.string().min(8).max(1000) });

/** Zod del alta de un aviso (lo crean los servicios internos). */
export const ZCrearAviso: ZodOf<CrearAvisoInput> = z.strictObject({
  iusuario: z.string().min(1).max(120),
  iempresa: z.string().min(1).max(120).nullish(),
  iapp: z.string().min(1).max(120).nullish(),
  tipo: z.string().min(1).max(40).optional(),
  verbo: z.enum(VERBOS_AVISO).nullish(),
  titulo: z.string().min(1).max(160),
  cuerpo: z.string().max(4000).nullish(),
  enlace: z.string().max(500).nullish(),
  icono: z.string().max(120).nullish(),
  actores: z.array(ZActorAviso).max(50).nullish(),
  tdespacio: z.string().max(60).nullish(),
  iref: z.string().max(120).nullish(),
  prioridad: z.enum(PRIORIDADES_AVISO).optional(),
  origen: z.enum(ORIGENES_AVISO).optional(),
  datos: z.record(z.string(), z.unknown()).nullish(),
  expiraEn: z.string().max(40).nullish(),
});

/** Zod del cambio de una preferencia de canal. */
export const ZPreferenciaAviso: ZodOf<PreferenciaInput> = z.strictObject({
  origenes: z.array(z.enum(ORIGENES_AVISO)).max(ORIGENES_AVISO.length).nullish(),
  tipos: z.array(z.enum(TIPOS_AVISO)).max(TIPOS_AVISO.length).nullish(),
  bactivo: z.boolean().optional(),
});

/** Zod de marcar leídos unos avisos (tope 100: un `IN` con más no cabe en D1). */
export const ZLeerAvisos: z.ZodType<{ ids: string[] }> = z.strictObject({
  ids: z.array(z.string().min(1).max(40)).min(1).max(100),
});

/** Zod de la configuración del plugin (los canales y sus preferencias por defecto). */
export const ZNotificationsConfig = z.strictObject({
  canales: z.array(z.string().min(1).max(40)).max(20).default([...CANALES_AVISO]),
  preferencias: z.record(z.string().min(1).max(40), ZPreferenciaAviso).default({}),
  limite: z.number().int().min(1).max(LIMITE_LISTAS_MAXIMO).default(LIMITE_BANDEJA_POR_DEFECTO),
  perdidas: z.number().int().min(1).max(LIMITE_LISTAS_MAXIMO).default(PERDIDAS_POR_DEFECTO),
  expiracion: z.strictObject({ activo: z.boolean().default(true), dias: z.number().int().min(1).max(365).default(EXPIRACION_DIAS) }).default({ activo: true, dias: EXPIRACION_DIAS }),
  digest: z.strictObject({ activo: z.boolean().default(true), periodo: z.enum(PERIODOS_DIGEST).default(PERIODO_DIGEST_POR_DEFECTO), max: z.number().int().min(1).max(50).default(DIGEST_MAX) }).default({ activo: true, periodo: PERIODO_DIGEST_POR_DEFECTO, max: DIGEST_MAX }),
});

/** Configuración del plugin: los canales de la app y sus preferencias por defecto (la configuración actual). */
export type NotificationsConfig = z.infer<typeof ZNotificationsConfig>;

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_NOTIFICACIONES: McpPluginDef = {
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
};

/** Los renombres de las tablas de este plugin (los nombres viejos): los aplica el router al sembrar (idempotentes). */
export const RENOMBRES_NOTIFICACIONES: readonly TableRename[] = [
  { de: "notificaciones_notificaciones", a: "com_notificaciones" },
  { de: "notificaciones_lecturas", a: "com_lecturas" },
  { de: "notificaciones_suscripciones", a: "com_suscripciones" },
  { de: "notificaciones_avisos", a: "com_avisos" },
  { de: "notificaciones_preferencias", a: "com_preferencias" },
];

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `StateAction` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AccionEstado = StateAction;
/** @deprecated Renombrado a `Notification` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Notificacion = Notification;
/** @deprecated Renombrado a `NotificationRead` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type LecturaNotificacion = NotificationRead;
/** @deprecated Renombrado a `PushSubscription` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type SuscripcionPush = PushSubscription;
/** @deprecated Renombrado a `NotificationServices` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ServiciosNotificaciones = NotificationServices;
/** @deprecated Renombrado a `NotificationsController` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ControladorNotificaciones = NotificationsController;
/** @deprecated Renombrado a `NotificationsControllers` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ControllersNotificaciones = NotificationsControllers;
/** @deprecated Renombrado a `NotificationsContext` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ContextoNotificaciones = NotificationsContext;
/** @deprecated Renombrado a `NotificationsVerbs` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VerbosNotificaciones = NotificationsVerbs;
/** @deprecated Renombrado a `ZNotificationsConfig` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZCfgNotificaciones = ZNotificationsConfig;
/** @deprecated Renombrado a `NotificationsConfig` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CfgNotificaciones = NotificationsConfig;
