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
export const VERSION_PROTOCOLO = "1.0.0";

/** Tamano maximo de un mensaje (bytes). Por encima, el servidor cierra el socket. */
export const MAX_BYTES = 64 * 1024;

/** Mensajes por minuto que acepta un socket (anti-abuso). */
export const MAX_POR_MINUTO = 120;

/** Segundos que puede estar callado un socket antes de que el servidor lo cierre. */
export const TIMEOUT_SILENCIO_MS = 60_000;

/** Cada cuanto el servidor manda el latido (para que los proxies no cierren la conexion). */
export const INTERVALO_LATIDO_MS = 25_000;

/** Como se filtra lo que le llega a cada socket (LISTA CERRADA). */
export const FILTROS = ["todos", "para", "mencion"] as const;

/** El filtro por defecto (el que ve todo) y el destinatario "todos" de una difusion. */
export const FILTRO_TODOS = FILTROS[0];
/** El destinatario "todos" de una difusion (o la lista vacia). */
export const PARA_TODOS = "todos" as const;

/** Ventana (en ms) del contador anti-abuso: al pasar, el contador se reinicia. */
export const VENTANA_LIMITE_MS = 60_000;

/** Cuanto vive un pase (ms): vale una vez y poco. */
export const TTL_PASE_MS = 30_000;

/** Tope de pases vivos a la vez (el tope frena el abuse sin que la memoria crezca). */
export const TOPE_PASES = 5_000;

/** El nombre del parametro de la direccion que lleva el pase. */
export const PARAM_PASE = "pase";

/** El nombre del parametro de la direccion que llevaba el token (OBSOLETO: usa el pase). */
export const PARAM_TOKEN = "token";

/** Los tipos de aviso que el servidor puede mandar (LISTA CERRADA: el autor la fija). */
export const TIPOS_AVISO = [
  "hola",
  "latido",
  "cambio",
  "notificacion",
  "puesto",
  "consulta",
  "error",
  "cerrado",
] as const;

/** Los tipos de peticion que el cliente puede hacer (LISTA CERRADA: el autor la fija). */
export const TIPOS_PETICION = ["suscribir", "consultar"] as const;

/** Quien es el socket (lo que el servidor deduce del token, nunca lo que dice el cliente). */
type Identidad = { sub: string; rol: string; ref: string | null };

/** Como se filtra lo que le llega a cada socket (LISTA CERRADA, la de `FILTROS`). */
export type Filtro = (typeof FILTROS)[number];

/** Los tipos de aviso del servidor (LISTA CERRADA, la de `TIPOS_AVISO`). */
type TipoAviso = (typeof TIPOS_AVISO)[number];

/** Un aviso del servidor al cliente. `para` = a quien va; vacio = a todos los que pueden verlo. */
export type Aviso = { tipo: TipoAviso; ts: string; version: string; para: string[]; datos: Record<string, unknown> };

/** Una peticion del cliente al servidor. `suscribir` cambia el filtro; `consultar` es de solo lectura. */
type Peticion = z.infer<typeof ZPeticion>;

/** Lo que el socket puede hacer (lo que el servidor le entrega). Transport-agnostico: sirve para Deno y para Workers. */
export type Socket = { enviar(texto: string): void; cerrar(codigo?: number, motivo?: string): void };

/** El WebSocket del transporte (Deno o Workers): lo que el consumidor entrega ya abierto al plugin. */
export type WebSocketLike = { send(datos: string): void; close(codigo?: number, motivo?: string): void };

/** Lo que el servidor guarda de cada socket conectado. */
export type AdjuntoSocket = { id: string; identidad: Identidad; filtro: Filtro; desde: string; ultimoLatido: number; ventana: number; cuenta: number; socket: Socket };

/** Avisos que el servidor difunde (lo pone el consumidor: `publicar`). */
export type Difusion = { tipo: string; para?: string[] | typeof PARA_TODOS; datos: Record<string, unknown> };

/** Lo que el cliente necesita para conectar. */
export type OpcionesCliente = { url: string; token?: string; pase?: (() => Promise<string>); alAbrir?: (() => void); alCerrar?: (() => void)};

/** Los claims de la sesion que transporta el pase (los del JWT). */
export type ClaimsPase = Record<string, unknown>;

/** El pase que el servidor entrega al cliente (lo que el consumidor responde por HTTP). */
export type Pase = { pase: string; segundos: number };

/** Como se crea el almacen de pases (tope, vida y reloj: el reloj se cambia en las pruebas). */
export type OpcionesAlmacenPases = { tope?: number; ttlMs?: number; ahora?: (() => number) };

/** El almacen de pases que usa la sala (lo que la sala necesita de el: gastar un pase). */
export type AlmacenDePases = { crear: (claims: ClaimsPase) => Pase | null; gastar: (pase: string) => ClaimsPase | null };

/** El cliente: los sockets que oyen un tipo de aviso. */
export type ClienteWebSocket = { alRecibir(tipo: string, fn: (datos: Record<string, unknown>) => void): () => void; pedir(datos: Record<string, unknown>): void; cerrar(): void; readonly conectado: boolean };

/** Lo que el consumidor le da al servidor. */
export type ConfigServidor = { secreto: string; emisor?: string; sesionValida?: ((claims: Record<string, unknown>) => boolean | Promise<boolean>); identidad?: ((claims: Record<string, unknown>) => Identidad); consultar?: ((p: Peticion, identidad: Identidad) => Promise<Record<string, unknown>>); pases?: AlmacenDePases; soloPase?: boolean };

/**
 * La peticion del cliente. Estricta (`strictObject`): un campo de mas se rechaza, no se ignora en silencio.
 * El `ref` es una referencia publica (la que la app ya usa para pedir las personas), nunca la cedula.
 */
export const ZPeticion = z.strictObject({
  tipo: z.enum(TIPOS_PETICION),
  id: z.string().min(1).max(64),
  ts: z.string().max(40),
  filtro: z.enum(FILTROS).optional(),
  ref: z.string().min(1).max(64).optional(),
});

/** El aviso que el servidor manda. Estricto tambien. */
export const ZAviso = z.strictObject({
  tipo: z.enum(TIPOS_AVISO),
  ts: z.string().max(40),
  version: z.string().max(20),
  para: z.array(z.string().min(1).max(64)).max(200),
  datos: z.record(z.string(), z.unknown()),
});
