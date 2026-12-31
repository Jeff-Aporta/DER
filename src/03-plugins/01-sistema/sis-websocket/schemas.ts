/**
 * schemas.ts — el CONTRATO del WebSocket de DER: las constantes, los tipos y el Zod que comparten el servidor y el
 * cliente.
 *
 * Este archivo es la fuente unica de verdad: el servidor (el que publica) y el cliente (el que recibe) leen las
 * MISMAS definiciones, asi que nunca puede haber una violacion del contrato entre los dos lados.
 *
 * - El socket solo transporta **avisos** (el servidor -> cliente): el estado de un puesto, una notificacion, un
 *   cambio en la escuadra. Nada de esto muta datos.
 * - El cliente puede pedir una **lectura** («pedir»), que el servidor responde por el mismo socket: la peticion
 *   entra al MISMO Router que una HTTP (sesion, permiso, Zod y ganchos). Lo que muta datos SIEMPRE va por HTTP
 *   (POST con token y CSRF), nunca por el socket.
 * - El cliente puede **entrar** y **salir** de una sala («entrar» / «salir»): solo entra quien puede leer lo que
 *   la sala mira, y el permiso se vuelve a comprobar mientras esta dentro.
 * - Todo mensaje pasa por Zod en los dos lados: lo que no encaja en el contrato se rechaza.
 *
 * La version 2 del protocolo (`VERSION_PROTOCOLO`) sigue admitiendo las peticiones de la version 1 («suscribir» y
 * «consultar»): el DER no rompe a quien todavia habla el contrato viejo.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { z } from "zod";
import type { CanalCliente, PeticionCanal, RespuestaCanal } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Version del contrato (cambia cuando cambia la forma de los mensajes). */
export const VERSION_PROTOCOLO = "2.0.0";

/** Tamano maximo de un mensaje (bytes). Por encima, el servidor cierra el socket. */
export const MAX_BYTES = 64 * 1024;

/** Mensajes por minuto que acepta un socket (anti-abuso). */
export const MAX_POR_MINUTO = 120;

/** Segundos que puede estar callado un socket antes de que el servidor lo cierre. */
export const TIMEOUT_SILENCIO_MS = 60_000;

/** Cada cuanto el servidor manda el latido (para que los proxies no cierren la conexion). */
export const INTERVALO_LATIDO_MS = 25_000;

/** Cada cuanto el servidor revisa en vivo la sesion y los permisos de quien esta conectado (ms). */
export const INTERVALO_REVISION_MS = 1_000;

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

/** El nombre de la capacidad que dice QUIEN puede que (la ofrece `id-permisos`; el canal la pide por el nombre). */
export const NOMBRE_CAPACIDAD_PERMISOS = "permisos.quienes";

// ===================================================== el canal en vivo del NAVEGADOR (el socket unico)

/** Los estados del canal en vivo (LISTA CERRADA: el autor la fija). */
export const ESTADOS_CANAL = ["desconectado", "conectando", "conectado", "reintentando"] as const;

/** El estado del canal en vivo (lo que dice el punto de la cabecera). */
export type EstadoCanal = (typeof ESTADOS_CANAL)[number];

/** El estado de un socket del navegador: `OPEN` (1) y `CONNECTING` (0) (los de la plataforma). */
export const ESTADO_ABIERTO = 1;
/** El estado de un socket del navegador que todavia no esta abierto. */
export const ESTADO_CONECTANDO = 0;

/** La ventana (ms) en la que las peticiones iguales se junnan: 50 cambios en 200 ms son UNA sola peticion. */
export const VENTANA_RAFTA_MS = 200;

/** La espera minima entre reconexiones (la que crece hasta el maximo). */
export const ESPERA_MIN_MS = 500;

/** La espera maxima entre reconexiones (no se martillea al servidor). */
export const ESPERA_MAX_MS = 30_000;

/** Sin oir nada al servidor en este tiempo, el canal esta roto aunque parezca abierto (el servidor late cada 25 s). */
export const SILENCIO_CANAL_MS = 40_000;

/** El objetivo de un oyente del entorno: la ventana o el documento. */
export type ObjetivoVivo = "ventana" | "documento";

/** El socket del navegador (lo que el entorno entrega): los mismos avisos que el `WebSocket` de la plataforma. */
export type SocketVivo = { send(datos: string): void; close(): void; readonly readyState: number; alAbrir(fn: () => void): void; alMensaje(fn: (texto: string) => void): void; alCerrar(fn: () => void): void; alError(fn: () => void): void };

/** El motivo de la puesta al dia: el canal volvio, o falta un numero de mensaje. */
export type MotivoPuesta = "reconexion" | "numero";

/** El objeto que oye los eventos del entorno (la ventana o el documento). */
export type EscuchaVivo = { addEventListener(tipo: string, fn: () => void): void; removeEventListener(tipo: string, fn: () => void): void };

/** El entorno del canal (el navegador, o el de las pruebas): el reloj, el socket, si la pestana se ve y los oyentes de la ventana. */
export type EntornoVivo = { ahora(): number; socket(url: string): SocketVivo; visible(): boolean; alEvento(objetivo: ObjetivoVivo, tipo: string, fn: () => void): () => void };

/** Lo que el canal necesita para abrirse (la direccion, la credencial y el entorno). */
export type OpcionesVivo = { url: string; token?: string; pase?: (() => Promise<string>); empresa?: string; ventanaRafta?: number; esperaMin?: number; esperaMax?: number; entorno?: EntornoVivo; alAbrir?: (() => void); alCerrar?: (() => void); alEstado?: ((estado: EstadoCanal) => void) };

/** Lo que queda vivo del canal (para comprobar que al cerrar no queda socket, temporizador ni oyente). */
export type DiagnosticoVivo = { sockets: number; temporizadores: number; oyentes: number; salas: number };

/**
 * El canal en vivo del navegador: UN socket para todas las entidades.
 *
 * - `oir`: oye un tipo de aviso (`cambio`, `presencia`, `permisos`, `puesta`…).
 * - `entrar` / `salir`: la sala (solo entra quien puede mirar lo que la sala mira).
 * - `pedir`: la MISMA lectura que por HTTP (el Router la ve igual), con las rafagas juntadas y las respuestas
 *   iguales compartidas.
 * - `estado` / `abierto`: en que punto esta la conexion.
 * - `despertar`: vuelve al instante (la red vuelve o la pestana se ve otra vez).
 * - `cerrar`: no deja ni socket, ni temporizador, ni oyente.
 */
export type Vivo = CanalCliente & { oir(tipo: string, fn: (datos: Record<string, unknown>) => void): () => void; entrar(sala: string): Promise<boolean>; salir(sala: string): Promise<boolean>; pedir(ruta: string, peticion?: PeticionCanal): Promise<RespuestaCanal | null>; enviar(datos: Record<string, unknown>): boolean; readonly estado: EstadoCanal; despertar(): void; diagnostico(): DiagnosticoVivo; cerrar(): void };

/** La cabecera con la empresa activa (la misma que usa HTTP: el consumidor puede cambiarle el nombre). */
export const CABECERA_EMPRESA = "x-empresa";

/** El origen que se pone a las peticiones internas del canal (la URL solo se lee por su camino y su consulta). */
export const ORIGEN_CANAL = "http://canal.invalid";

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
  "respuesta",
  "presencia",
  "permisos",
] as const;

/** Los tipos de peticion que el cliente puede hacer (LISTA CERRADA: el autor la fija). */
export const TIPOS_PETICION = ["suscribir", "consultar"] as const;

/** Los tipos de peticion del protocolo v2 (LISTA CERRADA: el autor la fija). */
export const TIPOS_PETICION_V2 = ["pedir", "entrar", "salir"] as const;

/** Los metodos HTTP que el canal admite en una peticion «pedir» (solo lectura: escribir va por HTTP). */
const METODOS_CANAL = ["GET", "POST", "PUT", "DELETE", "PATCH"] as const;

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
export type AdjuntoSocket = { id: string; identidad: Identidad; claims: Record<string, unknown>; cabeceras: Credenciales; filtro: Filtro; desde: string; ultimoLatido: number; ventana: number; cuenta: number; n: number; salas: string[]; socket: Socket };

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
export type AlmacenDePases = { crear: (claims: ClaimsPase, cabeceras?: Credenciales) => Pase | null; gastar: (pase: string) => ClaimsPase | null; canjear?: (pase: string) => CanjeDePase | null };

/** El cliente: los sockets que oyen un tipo de aviso. */
export type ClienteWebSocket = { alRecibir(tipo: string, fn: (datos: Record<string, unknown>) => void): () => void; pedir(datos: Record<string, unknown>): void; cerrar(): void; readonly conectado: boolean };

/**
 * Las cabeceras de HTTP que identifican a quien abrio el canal (las de la peticion que pidio el pase: `authorization`,
 * `cookie`…). El servidor las guarda con el pase y nunca vuelven al navegador.
 */
export type Credenciales = Record<string, string>;

/** Lo que entrega un pase al gastarlo: los claims y, si se guardaron, las cabeceras de la sesion. */
export type CanjeDePase = { claims: ClaimsPase; cabeceras: Credenciales };

/** El contexto de una lectura por el canal (las credenciales, la empresa pedida y el enrutador). */
export type ContextoCanal = { enrutador: Enrutador; cabeceras: Credenciales; claims: Record<string, unknown>; empresa: string | null; cabeceraEmpresa: string; origen: string };

/** La ruta que el enrutador devuelve al mirar una peticion (lo que el canal necesita saber de ella). */
export type RutaViva = { id: string; method: string; path: string; name: string; entity?: string; sse: boolean };

/** Lo que el canal necesita del enrutador (el Router de DER, o cualquiera con el mismo contrato). */
type Enrutador = { readonly basePathStr: string; match(method: string, pathname: string): { route: RutaViva; params: Record<string, string> } | null; handle(req: Request): Promise<Response | null>; autoriza(req: Request): Promise<{ autorizada: boolean; status: number; state: Record<string, unknown> }> };

/** Un evento del bus: el mensaje (el sobre que ve el cliente) y a quien va. */
export type EventoBus = { destino: "todos" | "personas" | "sala"; personas?: string[]; sala?: string; empresa?: string; mensaje: { tipo: string; ts: string; version: string; para: string[]; datos: Record<string, unknown> } };

/** El bus: como viajan los avisos (hoy, en memoria; manana, el que sea: la interfaz es la misma). */
export type Bus = { publicar(evento: EventoBus): void; suscribir(fn: (evento: EventoBus) => void): () => void };

/** Un socket dentro de una sala: la sala, su empresa y la empresa que pidio (con la que se vuelve a comprobar). */
export type EntradaSala = { sala: string; empresa: string; pedida: string | null };

/** La presencia de una sala: las personas que estan dentro (una por persona, no por pestana). */
export type Presencia = { sala: string; total: number; personas: string[] };

/** Quien puede que (la capacidad `permisos.quienes`): el canal lo usa para revisar en vivo, sin sondeos. */
export type ProveedorPermisosVivo = { alCambiar(fn: (suceso: { empresa?: string | null; iusuario?: string | null }) => void): () => void };

/**
 * Lo que el consumidor le da al servidor.
 *
 * - `enrutador`: el Router de DER. Sin el, el canal no puede leer (`pedir`) ni autorizar las salas.
 * - `bus`: donde viajan los avisos (por defecto, uno en memoria).
 * - `revisionMs`: cada cuanto se revisa en vivo la sesion y los permisos de quien esta conectado.
 * - `cabeceraEmpresa`: la cabecera con la empresa activa (la misma que usa HTTP).
 */
export type ConfigServidor = { secreto: string; emisor?: string; sesionValida?: ((claims: Record<string, unknown>) => boolean | Promise<boolean>); identidad?: ((claims: Record<string, unknown>) => Identidad); consultar?: ((p: Peticion, identidad: Identidad) => Promise<Record<string, unknown>>); pases?: AlmacenDePases; soloPase?: boolean; enrutador?: Enrutador; bus?: Bus; revisionMs?: number; cabeceraEmpresa?: string; origen?: string };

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

/**
 * El sobre de un aviso de la APP (el que publica el consumidor: «carrito», «cambio» de su entidad…). El `tipo` es
 * el de la app (el cliente lo oye por su nombre), pero la forma del sobre es la misma que la del protocolo.
 */
export const ZSobre = z.strictObject({
  tipo: z.string().min(1).max(64),
  ts: z.string().max(40),
  version: z.string().max(20),
  para: z.array(z.string().min(1).max(64)).max(200),
  datos: z.record(z.string(), z.unknown()),
});

/** La peticion v2 de leer: la ruta y el metodo (el servidor la pasa al Router, igual que una HTTP). */
const ZPeticionPedir = z.strictObject({
  tipo: z.literal("pedir"),
  id: z.string().min(1).max(64),
  ts: z.string().max(40),
  accion: z.enum(METODOS_CANAL),
  ruta: z.string().min(1).max(300),
  empresa: z.string().min(1).max(64).optional(),
});

/** La peticion v2 de entrar en una sala (la ruta de lo que la sala mira). */
const ZPeticionEntrar = z.strictObject({
  tipo: z.literal("entrar"),
  id: z.string().min(1).max(64),
  ts: z.string().max(40),
  sala: z.string().min(1).max(200),
  empresa: z.string().min(1).max(64).optional(),
});

/** La peticion v2 de salir de una sala. */
const ZPeticionSalir = z.strictObject({
  tipo: z.literal("salir"),
  id: z.string().min(1).max(64),
  ts: z.string().max(40),
  sala: z.string().min(1).max(200),
});

/** Las peticiones del protocolo v2 (la 1 sigue entrando: se comprueba con `ZEntrada`). */
const ZPeticionV2 = z.union([ZPeticionPedir, ZPeticionEntrar, ZPeticionSalir]);

/** Todo lo que puede llegar del cliente: la version 2 y la version 1. */
export const ZEntrada = z.union([ZPeticionV2, ZPeticion]);

/** La respuesta a una peticion del socket: lo mismo que contestaria la HTTP (el estado y sus datos). */
export const ZRespuesta = z.strictObject({
  id: z.string().max(64),
  estado: z.number().int().min(100).max(599),
  datos: z.unknown(),
});

/** La presencia de una sala: quien esta dentro (una vez por persona). */
export const ZPresencia = z.strictObject({
  sala: z.string().max(200),
  total: z.number().int().min(0),
  personas: z.array(z.string().min(1).max(64)).max(1000),
});

/** El aviso de que cambio lo que puedes hacer: el navegador vuelve a pedir lo que tiene en pantalla. */
export const ZPermisos = z.strictObject({});

/** La peticion v2 de leer (el tipo, para quien la consume). */
export type PeticionPedir = z.infer<typeof ZPeticionPedir>;
/** La peticion v2 de entrar en una sala (el tipo). */
export type PeticionEntrar = z.infer<typeof ZPeticionEntrar>;
/** La peticion v2 de salir de una sala (el tipo). */
export type PeticionSalir = z.infer<typeof ZPeticionSalir>;
