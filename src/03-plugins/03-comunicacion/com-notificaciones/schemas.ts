/**
 * schemas.ts (plugin de notificaciones) — los TIPOS (uno por línea), los CONTRATOS Zod y las CONSTANTES. Sin lógica de
 * negocio: aquí no hay reglas, sólo la forma de las cosas.
 *
 * - Avisos para un usuario (o para todos) con contador de no leídas, al estilo de una red social: quién lo hizo
 *   (`iactor` + `actor`, para el avatar), qué pasó, cuándo, visto o no, y a dónde lleva.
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
import type { FilaAutor, FilaCreada, FilaId, QuerySpecShape, SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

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

/** El módulo del que viene un aviso. */
export type OrigenAviso = (typeof ORIGENES_AVISO)[number];

/** El canal de entrega de un aviso. */
export type CanalAviso = (typeof CANALES_AVISO)[number];

/** La prioridad de un aviso. */
export type PrioridadAviso = (typeof PRIORIDADES_AVISO)[number];

/** Fila de una notificación. */
export type Notificacion = FilaId & FilaCreada & FilaAutor & { iactor: string | null; actor: string | null; titulo: string; texto: string | null; tipo: string; enlace: string | null; tdespacio: string | null; iref: string | null; leida: string | null };

/** Fila de lectura de una notificación para todos (`*`). */
export type LecturaNotificacion = FilaCreada & FilaAutor & { inotificacion: string };

/** Datos para crear notificaciones (a uno o varios destinatarios). `iactor`/`actor` = quién lo hizo (avatar y nombre). */
export type NotificarInput = { destinatarios: string[]; titulo: string; texto?: string | null; tipo?: string; enlace?: string | null; tdespacio?: string | null; iref?: string | null; iactor?: string | null; actor?: string | null};

/** Marcar leídas: unas (`ids`) o todas de la sesión (`todas`). */
export type LeerInput = { ids?: string[]; todas?: boolean};

/** Bandeja de un usuario: las últimas notificaciones (con `leida` resuelta para él) y el contador. */
export type Bandeja = { items: Notificacion[]; noLeidas: number };

/** Cuántas se marcaron (la respuesta de `leer`, `leerAvisos` y `leerTodasAvisos`). */
export type Marcadas = { marcadas: number };

/** Cuántas suscripciones se dieron de baja (la respuesta de `desuscribir`). */
export type Bajas = { bajas: number };

/** Cuántas preferencias se borraron (la respuesta de `borrarPreferencia`). */
export type Borradas = { borradas: number };

/** Cuántas no leídas tiene la sesión (la respuesta de `contadorAvisos`). */
export type NoLeidas = { noLeidas: number };

/** Suscripción de push de un usuario (una por dispositivo/navegador). `claves` = p256dh/auth de Web Push. */
export type SuscripcionPush = FilaId & FilaCreada & FilaAutor & { canal: "webpush" | "fcm"; endpoint: string; claves: Record<string, string> | null; agente: string | null; activa: boolean };

/** Alta de una suscripción: `webpush` trae `endpoint` + `claves` (de `PushSubscription.toJSON()`); `fcm` trae el token en `endpoint`. */
export type SuscribirInput = { canal: "webpush" | "fcm"; endpoint: string; claves?: Record<string, string> | null; agente?: string | null};

/** Envío de push que implementa el consumidor (Web Push con VAPID, FCM…). DER no envía nada por su cuenta. */
export type EnviarPush = (suscripcion: SuscripcionPush, notificacion: Notificacion) => Promise<"ok" | "caducada" | "error"> | "ok" | "caducada" | "error";

/** Un aviso: la notificación de UN usuario (la campana). `enlace` lo interpreta el front (puede llevar `?s=`). */
export type Aviso = FilaId & FilaAutor & { iempresa: string | null; iapp: string | null; tipo: string; titulo: string; cuerpo: string | null; enlace: string | null; icono: string | null; prioridad: PrioridadAviso; leida_en: string | null; creada_en: string; origen: OrigenAviso; datos: Record<string, unknown> | null };

/** Preferencia de un usuario en un canal: qué orígenes quiere y si el canal está activo. */
export type PreferenciaAviso = FilaAutor & { id: string | null; iempresa: string | null; canal: string; origenes: string[] | null; bactivo: boolean; fhcre: string | null; fhmod: string | null };

/** Las preferencias de un usuario: lo efectivo (lo guardado manda sobre lo configurado) y los canales. */
export type PreferenciasAviso = { items: PreferenciaAviso[]; canales: string[] };

/** Página de avisos: los más recientes primero, con el cursor de la página siguiente. */
export type PaginaAvisos = { items: Aviso[]; cursor: string | null; hayMas: boolean; noLeidas: number };

/** Lo que recibe quien se conecta: cuántas no leídas y las que se perdió mientras no estaba. */
export type ResumenAvisos = { noLeidas: number; perdidas: Aviso[] };

/** Filtros del listado de avisos. */
export type FiltroAvisos = { cursor?: string; limite?: number; noLeidas?: boolean; origen?: string; tipo?: string; iempresa?: string | null};

/** Alta de un aviso (la hacen los servicios internos: tiquetes, pagos, errores, mensajes…). */
export type CrearAvisoInput = FilaAutor & { iempresa?: string | null; iapp?: string | null; tipo?: string; titulo: string; cuerpo?: string | null; enlace?: string | null; icono?: string | null; prioridad?: PrioridadAviso; origen?: OrigenAviso; datos?: Record<string, unknown> | null };

/** Cambio de la preferencia de un canal (`origenes`: los que se aceptan; vacío o `null`: todos). */
export type PreferenciaInput = { origenes?: string[] | null; bactivo?: boolean};

/** La sala de avisos en vivo (el WebSocket de DER): sólo la forma que el plugin necesita (`publicar`). */
export type SalaAvisos = { publicar(d: { tipo: string; para?: string[] | "todos"; datos: Record<string, unknown> }): void };

/** El evento en vivo de un aviso nuevo (evento WS «notificacion»). */
export type EventoAviso = { evento: "nueva"; aviso: Aviso };

/** El evento en vivo de quien se conecta (evento WS «notificacion»). */
export type EventoResumen = { evento: "resumen"; noLeidas: number; perdidas: Aviso[] };

/** Los servicios vivos que el consumidor puede dar al plugin (`services`): los usa la lógica de `lu.ts`. */
export type ServiciosNotificaciones = { alNotificar?: (filas: Notificacion[]) => unknown; enviarPush?: EnviarPush; alAviso?: (aviso: Aviso) => unknown; sala?: SalaAvisos; contexto?: (request: Request, sesion: SessionInfo | null) => Promise<{ iempresa?: string | null } | null> };

/**
 * Lo que la lógica del plugin necesita de un controller (el server se lo pasa): consultar, escribir y borrar. Es un
 * contrato propio: así `lu.ts` no depende del servidor y la misma lógica sirve para cualquier motor.
 */
export type ControladorNotificaciones = { get(clave: Record<string, unknown>): Promise<Record<string, unknown> | null>; post(datos: Record<string, unknown>): Promise<Record<string, unknown>>; put(datos: Record<string, unknown>): Promise<Record<string, unknown> | null>; delete(clave: Record<string, unknown>): Promise<Record<string, unknown> | null>; query(consulta: QuerySpecShape): Promise<Record<string, unknown>[]> };

/** Los controllers de las tablas del plugin (los que el server cablea y le pasa a la lógica). */
export type ControllersNotificaciones = { notificaciones: ControladorNotificaciones; lecturas: ControladorNotificaciones; suscripciones: ControladorNotificaciones; avisos: ControladorNotificaciones; preferencias: ControladorNotificaciones };

/** El contexto de la lógica: los controllers del plugin, su configuración y sus servicios. */
export type ContextoNotificaciones = { controllers: ControllersNotificaciones; cfg: CfgNotificaciones; servicios: ServiciosNotificaciones };

/** Verbos de servidor de las notificaciones (sin HTTP): el aviso para todos y el push. */
export type VerbosNotificaciones = { notificar(input: NotificarInput): Promise<Notificacion[]>; bandeja(usuario: string, limite?: number): Promise<Bandeja>; leer(usuario: string, input: LeerInput): Promise<Marcadas>; noLeidas(usuario: string): Promise<number>; suscribir(usuario: string, input: SuscribirInput): Promise<SuscripcionPush>; desuscribir(usuario: string, endpoint: string): Promise<Bajas>; suscripciones(usuario: string): Promise<SuscripcionPush[]> };

/** Verbos de servidor de los avisos (sin HTTP): la campana por usuario. */
export type VerbosAvisos = { crearAviso(input: CrearAvisoInput): Promise<Aviso>; avisos(usuario: string, filtro?: FiltroAvisos): Promise<PaginaAvisos>; contadorAvisos(usuario: string, filtro?: FiltroAvisos): Promise<number>; leerAvisos(usuario: string, ids: string[]): Promise<Marcadas>; leerTodasAvisos(usuario: string): Promise<Marcadas>; resumenAvisos(usuario: string, limite?: number): Promise<ResumenAvisos>; preferencias(usuario: string, iempresa?: string | null): Promise<PreferenciasAviso>; guardarPreferencia(usuario: string, canal: string, input: PreferenciaInput, iempresa?: string | null): Promise<PreferenciaAviso>; borrarPreferencia(usuario: string, canal: string): Promise<Borradas> };

/** Zod de la creación. */
export const ZNotificar = z.strictObject({
  destinatarios: z.array(z.string().min(1).max(120)).min(1).max(500),
  titulo: z.string().min(1).max(160),
  texto: z.string().max(2000).nullish(),
  tipo: z.string().min(1).max(40).optional(),
  enlace: z.string().max(300).nullish(),
  tdespacio: z.string().max(60).nullish(),
  iref: z.string().max(120).nullish(),
  iactor: z.string().max(120).nullish(),
  actor: z.string().max(120).nullish(),
});

/** Zod de marcar leídas. */
export const ZLeer = z.strictObject({ ids: z.array(z.string().min(1).max(40)).max(500).optional(), todas: z.boolean().optional() });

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
export const ZCrearAviso: z.ZodType<CrearAvisoInput> = z.strictObject({
  iusuario: z.string().min(1).max(120),
  iempresa: z.string().min(1).max(120).nullish(),
  iapp: z.string().min(1).max(120).nullish(),
  tipo: z.string().min(1).max(40).optional(),
  titulo: z.string().min(1).max(160),
  cuerpo: z.string().max(4000).nullish(),
  enlace: z.string().max(500).nullish(),
  icono: z.string().max(120).nullish(),
  prioridad: z.enum(PRIORIDADES_AVISO).optional(),
  origen: z.enum(ORIGENES_AVISO).optional(),
  datos: z.record(z.string(), z.unknown()).nullish(),
});

/** Zod del cambio de una preferencia de canal. */
export const ZPreferenciaAviso: z.ZodType<PreferenciaInput> = z.strictObject({
  origenes: z.array(z.enum(ORIGENES_AVISO)).max(ORIGENES_AVISO.length).nullish(),
  bactivo: z.boolean().optional(),
});

/** Zod de marcar leídos unos avisos (tope 100: un `IN` con más no cabe en D1). */
export const ZLeerAvisos: z.ZodType<{ ids: string[] }> = z.strictObject({
  ids: z.array(z.string().min(1).max(40)).min(1).max(100),
});

/** Zod de la configuración del plugin (los canales y sus preferencias por defecto). */
export const ZCfgNotificaciones = z.strictObject({
  canales: z.array(z.string().min(1).max(40)).max(20).default(["inapp", "email", "sms", "push"]),
  preferencias: z.record(z.string().min(1).max(40), ZPreferenciaAviso).default({}),
  limite: z.number().int().min(1).max(200).default(50),
  perdidas: z.number().int().min(1).max(200).default(20),
});

/** Configuración del plugin: los canales de la app y sus preferencias por defecto (la configuración actual). */
export type CfgNotificaciones = z.infer<typeof ZCfgNotificaciones>;
