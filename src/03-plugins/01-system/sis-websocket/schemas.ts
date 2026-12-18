/**
 * schemas.ts — el CONTRATO del WebSocket de DER: las constantes, los tipos y el Zod que comparten el servidor y el
 * cliente.
 *
 * Este archivo es la fuente unica de verdad: el servidor (el que publica) y el cliente (el que recibe) leen las
 * MISMAS definiciones, asi que nunca puede haber una violacion del contrato entre los dos lados.
 *
 * - El socket solo transporta **avisos** (el servidor -> cliente): el estado de un puesto, una notificacion, un
 *   cambio en la escuadra. Nada de esto muta datos.
 * - El cliente puede pedir una consulta **de solo lectura** («consulta»), que el servidor responde por el mismo
 *   socket. Lo que muta datos SIEMPRE va por HTTP (POST con token y CSRF), nunca por el socket.
 * - Todo mensaje pasa por Zod en los dos lados: lo que no encaja en el contrato se rechaza.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { z } from "zod";

/** Version del contrato (cambia cuando cambia la forma de los mensajes). */
export const VERSION_PROTOCOL = "1.0.0"
/** @deprecated Renombrado a `VERSION_PROTOCOL` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VERSION_PROTOCOLO = VERSION_PROTOCOL;
;

/** Tamano maximo de un mensaje (bytes). Por encima, el servidor cierra el socket. */
export const MAX_BYTES = 64 * 1024;

/** Mensajes por minuto que acepta un socket (anti-abuso). */
export const MAX_POR_MINUTE = 120
/** @deprecated Renombrado a `MAX_POR_MINUTE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MAX_POR_MINUTO = MAX_POR_MINUTE;
;

/** Segundos que puede estar callado un socket antes de que el servidor lo cierre. */
export const TIMEOUT_SILENCE_MS = 60_000
/** @deprecated Renombrado a `TIMEOUT_SILENCE_MS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const TIMEOUT_SILENCIO_MS = TIMEOUT_SILENCE_MS;
;

/** Cada cuanto el servidor manda el latido (para que los proxies no cierren la conexion). */
export const INTERVAL_LATIDO_MS = 25_000
/** @deprecated Renombrado a `INTERVAL_LATIDO_MS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const INTERVALO_LATIDO_MS = INTERVAL_LATIDO_MS;
;

/** Como se filtra lo que le llega a cada socket (LISTA CERRADA). */
export const FILTERS = ["todos", "para", "mencion"] as const
/** @deprecated Renombrado a `FILTERS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const FILTROS = FILTERS;
;

/** El filtro por defecto (el que ve todo) y el destinatario "todos" de una difusion. */
export const FILTER_TODOS = FILTERS[0]
/** @deprecated Renombrado a `FILTER_TODOS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const FILTRO_TODOS = FILTER_TODOS;
;
/** El destinatario "todos" de una difusion (o la lista vacia). */
export const PARA_TODOS = "todos" as const;

/** Ventana (en ms) del contador anti-abuso: al pasar, el contador se reinicia. */
export const WINDOW_LIMIT_MS = 60_000
/** @deprecated Renombrado a `WINDOW_LIMIT_MS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VENTANA_LIMITE_MS = WINDOW_LIMIT_MS;
;

/** Los tipos de aviso que el servidor puede mandar (LISTA CERRADA: el autor la fija). */
export const TIPOS_NOTICE = [
  "hola",
  "latido",
  "cambio",
  "notificacion",
  "puesto",
  "consulta",
  "error",
  "cerrado",
] as const
/** @deprecated Renombrado a `TIPOS_NOTICE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const TIPOS_AVISO = TIPOS_NOTICE;
;

/** Los tipos de peticion que el cliente puede hacer (LISTA CERRADA: el autor la fija). */
export const TIPOS_REQUEST = ["suscribir", "consultar"] as const
/** @deprecated Renombrado a `TIPOS_REQUEST` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const TIPOS_PETICION = TIPOS_REQUEST;
;

/** Quien es el socket (lo que el servidor deduce del token, nunca lo que dice el cliente). */
type Identity = { sub: string; rol: string; ref: string | null };

/** Como se filtra lo que le llega a cada socket (LISTA CERRADA, la de `FILTROS`). */
export type Filter = (typeof FILTERS)[number];
/** @deprecated Renombrado a `Filter` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Filtro = Filter;


/** Los tipos de aviso del servidor (LISTA CERRADA, la de `TIPOS_AVISO`). */
type TipoNotice = (typeof TIPOS_NOTICE)[number];

/** Un aviso del servidor al cliente. `para` = a quien va; vacio = a todos los que pueden verlo. */
export type Notice = { tipo: TipoNotice; ts: string; version: string; para: string[]; datos: Record<string, unknown> };
/** @deprecated Renombrado a `Notice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Aviso = Notice;


/** Una peticion del cliente al servidor. `suscribir` cambia el filtro; `consultar` es de solo lectura. */
type Peticion = z.infer<typeof ZRequest>;

/** Lo que el socket puede hacer (lo que el servidor le entrega). Transport-agnostico: sirve para Deno y para Workers. */
export type Socket = { enviar(text: string): void; cerrar(codigo?: number, motivo?: string): void };

/** El WebSocket del transporte (Deno o Workers): lo que el consumidor entrega ya abierto al plugin. */
export type WebSocketLike = { send(datos: string): void; close(codigo?: number, motivo?: string): void };

/** Lo que el servidor guarda de cada socket conectado. */
export type AttachmentSocket = { id: string; identidad: Identity; filtro: Filter; desde: string; ultimoLatido: number; ventana: number; cuenta: number; socket: Socket };
/** @deprecated Renombrado a `AttachmentSocket` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AdjuntoSocket = AttachmentSocket;


/** Avisos que el servidor difunde (lo pone el consumidor: `publicar`). */
export type Diffusion = { tipo: string; para?: string[] | typeof PARA_TODOS; datos: Record<string, unknown> };

/** Lo que el cliente necesita para conectar. */
export type ClientOptions = { url: string; token: string; alAbrir?: (() => void); alCerrar?: (() => void)};

/** El cliente: los sockets que oyen un tipo de aviso. */
export type ClientWebSocket = { alRecibir(tipo: string, fn: (datos: Record<string, unknown>) => void): () => void; pedir(datos: Record<string, unknown>): void; cerrar(): void; readonly conectado: boolean };
/** @deprecated Renombrado a `ClientWebSocket` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ClienteWebSocket = ClientWebSocket;


/** Lo que el consumidor le da al servidor. */
export type ConfigServer = { secreto: string; emisor?: string; sesionValida?: ((claims: Record<string, unknown>) => boolean | Promise<boolean>); identidad?: ((claims: Record<string, unknown>) => Identity); consultar?: ((p: Peticion, identity: Identity) => Promise<Record<string, unknown>>)};
/** @deprecated Renombrado a `ConfigServer` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ConfigServidor = ConfigServer;


/**
 * La peticion del cliente. Estricta (`strictObject`): un campo de mas se rechaza, no se ignora en silencio.
 * El `ref` es una referencia publica (la que la app ya usa para pedir las personas), nunca la cedula.
 */
export const ZRequest = z.strictObject({
  tipo: z.enum(TIPOS_REQUEST),
  id: z.string().min(1).max(64),
  ts: z.string().max(40),
  filtro: z.enum(FILTERS).optional(),
  ref: z.string().min(1).max(64).optional(),
});

/** El aviso que el servidor manda. Estricto tambien. */
export const ZNotice = z.strictObject({
  tipo: z.enum(TIPOS_NOTICE),
  ts: z.string().max(40),
  version: z.string().max(20),
  para: z.array(z.string().min(1).max(64)).max(200),
  datos: z.record(z.string(), z.unknown()),
})
/** @deprecated Renombrado a `ZNotice` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZAviso = ZNotice;
;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `Diffusion` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Difusion = Diffusion;
/** @deprecated Renombrado a `ClientOptions` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type OptionsClient = ClientOptions;
/** @deprecated Renombrado a `OptionsClient` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type OpcionesCliente = OptionsClient;

/** @deprecated Renombrado a `ZRequest` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZPeticion = ZRequest;
