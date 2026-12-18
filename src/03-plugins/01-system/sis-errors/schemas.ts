/**
 * schemas.ts (plugin `errores`) — tipos, contratos Zod y TODAS las constantes: el SISTEMA GENÉRICO DE ERRORES de cualquier
 * app, atendido por personas o agentes.
 *
 * De dónde viene un error:
 * - `sistema`: lo capturó el MIDDLEWARE GLOBAL (una ruta devolvió 5xx o lanzó una excepción).
 * - `cliente`: lo reporta el cliente (UI/UX o comportamiento de la app en el navegador).
 * - `manual`: lo reporta una persona a mano.
 * - `test`: lo registró una prueba.
 *
 * Su ciclo de vida: `abierto` → `asignado` (a un humano o a un agente) → `resuelto`.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import { z } from "zod";

import type { BaseCtx, McpPluginDef, TableRename } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { FilePublic } from "@Jeff-Aporta/DER/src/03-plugins/04-data/dat-files/client.ts";
import type { StampAudit } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";

/** Un minuto en milisegundos (los límites del plugin van en minutos). */
export const MS_MINUTE = 60_000
/** @deprecated Renombrado a `MS_MINUTE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MS_MINUTO = MS_MINUTE;
;

/** Una hora en milisegundos (el bloqueo por abuso). */
export const MS_HOUR = 3_600_000
/** @deprecated Renombrado a `MS_HOUR` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MS_HORA = MS_HOUR;
;

/** Un día en milisegundos (la ventana de infracciones y la rotación de la llave). */
export const MS_DAY = 86_400_000
/** @deprecated Renombrado a `MS_DAY` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MS_DIA = MS_DAY;
;

/** Una semana en milisegundos (la ventana de bloqueos). */
export const MS_SEMANA = 7 * MS_DAY;

/** Cuántas líneas de bitácora guarda cada error (las más viejas se caen). */
export const MAX_BITACORA = 200;

/** Cuántas filas trae la cola como máximo (el tope de página del controller). */
export const MAX_ROWS_QUEUE = 1000
/** @deprecated Renombrado a `MAX_ROWS_QUEUE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MAX_FILAS_COLA = MAX_ROWS_QUEUE;
;

/** El estado `abierto`: nadie lo atiende todavía. */
export const STATE_OPEN = "abierto"
/** @deprecated Renombrado a `STATE_OPEN` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ESTADO_ABIERTO = STATE_OPEN;
;
/** El estado `asignado`: un humano o un agente lo tiene. */
export const STATE_ASSIGNED = "asignado"
/** @deprecated Renombrado a `STATE_ASSIGNED` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ESTADO_ASIGNADO = STATE_ASSIGNED;
;
/** El estado `resuelto`: cerrado (se puede reabrir). */
export const STATE_RESOLVED = "resuelto"
/** @deprecated Renombrado a `STATE_RESOLVED` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ESTADO_RESUELTO = STATE_RESOLVED;
;

/** El tipo `sistema`: lo capturó el middleware global. */
export const TIPO_SYSTEM = "sistema"
/** @deprecated Renombrado a `TIPO_SYSTEM` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const TIPO_SISTEMA = TIPO_SYSTEM;
;
/** El tipo `cliente`: lo reportó la UI/UX o el comportamiento de la app. */
export const TIPO_CLIENT = "cliente"
/** @deprecated Renombrado a `TIPO_CLIENT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const TIPO_CLIENTE = TIPO_CLIENT;
;
/** El tipo `manual`: lo reportó una persona a mano. */
export const TIPO_MANUAL = "manual";
/** El tipo `test`: lo registró una prueba. */
export const TIPO_TEST = "test";

/** Quien atiende el error asignado es una persona. */
export const ASSIGNED_HUMANO = "humano"
/** @deprecated Renombrado a `ASSIGNED_HUMANO` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ASIGNADO_HUMANO = ASSIGNED_HUMANO;
;
/** Quien atiende el error asignado es un agente. */
export const ASSIGNED_AGENTE = "agente"
/** @deprecated Renombrado a `ASSIGNED_AGENTE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ASIGNADO_AGENTE = ASSIGNED_AGENTE;
;

/** La severidad `baja`. */
export const SEVERITY_DROP = "baja"
/** @deprecated Renombrado a `SEVERITY_DROP` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const SEVERIDAD_BAJA = SEVERITY_DROP;
;
/** La severidad `media` (la de un reporte sin severidad). */
export const SEVERITY_MEDIA = "media"
/** @deprecated Renombrado a `SEVERITY_MEDIA` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const SEVERIDAD_MEDIA = SEVERITY_MEDIA;
;
/** La severidad `alta` (la de un fallo del server). */
export const SEVERITY_SIGNUP = "alta"
/** @deprecated Renombrado a `SEVERITY_SIGNUP` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const SEVERIDAD_ALTA = SEVERITY_SIGNUP;
;
/** La severidad `critica`. */
export const SEVERITY_CRITICA = "critica"
/** @deprecated Renombrado a `SEVERITY_CRITICA` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const SEVERIDAD_CRITICA = SEVERITY_CRITICA;
;

/** La categoría `ui`: lo que se ve. */
export const CATEGORY_UI = "ui"
/** @deprecated Renombrado a `CATEGORY_UI` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CATEGORIA_UI = CATEGORY_UI;
;
/** La categoría `ux`: lo que se siente. */
export const CATEGORY_UX = "ux"
/** @deprecated Renombrado a `CATEGORY_UX` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CATEGORIA_UX = CATEGORY_UX;
;
/** La categoría `comportamiento`: lo que hace. */
export const CATEGORY_BEHAVIOR = "comportamiento"
/** @deprecated Renombrado a `CATEGORY_BEHAVIOR` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CATEGORIA_COMPORTAMIENTO = CATEGORY_BEHAVIOR;
;

/** El origen `server`: el fallo lo pasó el server. */
export const ORIGIN_SERVER = "server"
/** @deprecated Renombrado a `ORIGIN_SERVER` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ORIGEN_SERVER = ORIGIN_SERVER;
;
/** El origen `client`: el fallo lo pasó el navegador. */
export const ORIGIN_CLIENT = "client"
/** @deprecated Renombrado a `ORIGIN_CLIENT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ORIGEN_CLIENT = ORIGIN_CLIENT;
;

/** La columna `ierror` (la clave de la tabla de errores). */
export const COL_ERROR = "ierror";
/** La columna `estado`. */
export const COL_STATE = "estado"
/** @deprecated Renombrado a `COL_STATE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const COL_ESTADO = COL_STATE;
;
/** La columna `tipo`. */
export const COL_TIPO = "tipo";
/** La columna `asignado_a`. */
export const COL_ASSIGNED_A = "asignado_a"
/** @deprecated Renombrado a `COL_ASSIGNED_A` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const COL_ASIGNADO_A = COL_ASSIGNED_A;
;
/** La columna `asignado_tipo`. */
export const COL_ASSIGNED_TIPO = "asignado_tipo"
/** @deprecated Renombrado a `COL_ASSIGNED_TIPO` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const COL_ASIGNADO_TIPO = COL_ASSIGNED_TIPO;
;
/** La columna `fasignado`. */
export const COL_FASIGNADO = "fasignado";
/** La columna `fhmod` (la última modificación). */
export const COL_FHMOD = "fhmod";
/** La columna `fhcre` (la creación). */
export const COL_FHCRE = "fhcre";
/** La columna `repeticiones`. */
export const COL_REPETITIONS = "repeticiones"
/** @deprecated Renombrado a `COL_REPETITIONS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const COL_REPETICIONES = COL_REPETITIONS;
;
/** La columna `html` (el HTML del fallo; no se lista en la cola). */
export const COL_HTML = "html";
/** La columna `huella` (la que deduplica los fallos). */
export const COL_HUELLA = "huella";

/** Un kilobyte en bytes (los recortes de tamaño van en KB). */
export const KB = 1024;
/** El margen que se acepta de más en el tamaño de un adjunto (bytes de cabecera y borde). */
export const MARGIN_ATTACHMENT_KB = 64
/** @deprecated Renombrado a `MARGIN_ATTACHMENT_KB` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MARGEN_ADJUNTO_KB = MARGIN_ATTACHMENT_KB;
;
/** Cuántos segundos tiene un minuto (los mensajes de espera y los recortes). */
export const SECONDS_POR_MINUTE = 60
/** @deprecated Renombrado a `SECONDS_POR_MINUTE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const SEGUNDOS_POR_MINUTO = SECONDS_POR_MINUTE;
;
/** El estado HTTP con el que empieza a ser un fallo del servidor (5xx). */
export const HTTP_SERVER = 500
/** @deprecated Renombrado a `HTTP_SERVER` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const HTTP_SERVIDOR = HTTP_SERVER;
;
/** El estado HTTP de una petición sin sesión o sin token válido (401). */
export const HTTP_NO_AUTHORIZED = 401
/** @deprecated Renombrado a `HTTP_NO_AUTHORIZED` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const HTTP_NO_AUTORIZADO = HTTP_NO_AUTHORIZED;
;
/** El estado HTTP de una petición sin permiso (403). */
export const HTTP_WITHOUT_PERMISSION = 403
/** @deprecated Renombrado a `HTTP_WITHOUT_PERMISSION` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const HTTP_SIN_PERMISO = HTTP_WITHOUT_PERMISSION;
;
/** El estado HTTP de un recurso que no existe (404). */
export const HTTP_NO_FOUND = 404
/** @deprecated Renombrado a `HTTP_NO_FOUND` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const HTTP_NO_ENCONTRADO = HTTP_NO_FOUND;
;
/** El estado HTTP de un conflicto de estado (409). */
export const HTTP_CONFLICT = 409
/** @deprecated Renombrado a `HTTP_CONFLICT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const HTTP_CONFLICTO = HTTP_CONFLICT;
;
/** El estado HTTP de un cuerpo o adjunto demasiado grande (413). */
export const HTTP_SIZE = 413
/** @deprecated Renombrado a `HTTP_SIZE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const HTTP_TAMANO = HTTP_SIZE;
;
/** El estado HTTP de una dependencia que no está (503). */
export const HTTP_NO_AVAILABLE = 503
/** @deprecated Renombrado a `HTTP_NO_AVAILABLE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const HTTP_NO_DISPONIBLE = HTTP_NO_AVAILABLE;
;
/** El largo máximo del título de un error. */
export const MAX_TITLE = 200
/** @deprecated Renombrado a `MAX_TITLE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MAX_TITULO = MAX_TITLE;
;
/** El largo máximo de la ruta de un error. */
export const MAX_ROUTE = 1000
/** @deprecated Renombrado a `MAX_ROUTE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MAX_RUTA = MAX_ROUTE;
;
/** El largo máximo de la URL de un error. */
export const MAX_URL = 2000;
/** El largo máximo del mensaje de un error. */
export const MAX_MESSAGE = 4000
/** @deprecated Renombrado a `MAX_MESSAGE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MAX_MENSAJE = MAX_MESSAGE;
;
/** El largo máximo del nombre de un agente o de un usuario. */
export const MAX_ACTOR = 120;
/** El largo máximo de la descripción de un reporte. */
export const MAX_DESCRIPTION = 20_000
/** @deprecated Renombrado a `MAX_DESCRIPTION` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MAX_DESCRIPCION = MAX_DESCRIPTION;
;
/** El largo máximo del mensaje normalizado (para comparar fallos). */
export const MAX_MESSAGE_NORMALIZED = 300
/** @deprecated Renombrado a `MAX_MESSAGE_NORMALIZED` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MAX_MENSAJE_NORMALIZADO = MAX_MESSAGE_NORMALIZED;
;
/** El largo máximo de la línea de stack que se guarda. */
export const MAX_LINE_STACK = 200
/** @deprecated Renombrado a `MAX_LINE_STACK` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MAX_LINEA_STACK = MAX_LINE_STACK;
;
/** Cuántas causas se encadenan en el mensaje de un fallo. */
export const MAX_CAUSES = 5
/** @deprecated Renombrado a `MAX_CAUSES` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MAX_CAUSAS = MAX_CAUSES;
;
/** El largo de la huella de un fallo (los primeros dígitos del hash). */
export const LONG_HUELLA = 40
/** @deprecated Renombrado a `LONG_HUELLA` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const LARGO_HUELLA = LONG_HUELLA;
;
/** El largo de la llave pública del día. */
export const LONG_LLAVE = 24
/** @deprecated Renombrado a `LONG_LLAVE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const LARGO_LLAVE = LONG_LLAVE;
;
/** Cuántos reportes anónimos se permiten por minuto y por clave. */
export const MAX_REPORTS_POR_MINUTE = 5
/** @deprecated Renombrado a `MAX_REPORTS_POR_MINUTE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MAX_REPORTES_POR_MINUTO = MAX_REPORTS_POR_MINUTE;
;
/** La cabecera con el token del reporte (`<exp>.<firma>`). */
export const HEADER_TOKEN_REPORT = "x-reporte-token"
/** @deprecated Renombrado a `HEADER_TOKEN_REPORT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CABECERA_TOKEN_REPORTE = HEADER_TOKEN_REPORT;
;
/** La cabecera con el nombre del archivo adjunto. */
export const HEADER_NAME_FILE = "x-archivo-nombre"
/** @deprecated Renombrado a `HEADER_NAME_FILE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CABECERA_NOMBRE_ARCHIVO = HEADER_NAME_FILE;
;
/** La cabecera con la huella del equipo (la que cuenta para el límite de reportes anónimos). */
export const HEADER_HUELLA = "x-huella"
/** @deprecated Renombrado a `HEADER_HUELLA` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CABECERA_HUELLA = HEADER_HUELLA;
;
/** La cabecera con el largo del cuerpo (el tope del adjunto). */
export const HEADER_CONTENT_LENGTH = "content-length"
/** @deprecated Renombrado a `HEADER_CONTENT_LENGTH` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CABECERA_CONTENT_LENGTH = HEADER_CONTENT_LENGTH;
;
/** El propietario `usuario` (la fila es de una persona con sesión). */
export const OWNER_USUARIO = "usuario"
/** @deprecated Renombrado a `OWNER_USUARIO` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const PROPIETARIO_USUARIO = OWNER_USUARIO;
;
/** El estado HTTP de demasiadas peticiones (el límite de los reportes anónimos). */
export const HTTP_MANY_SOLICITUDES = 429
/** @deprecated Renombrado a `HTTP_MANY_SOLICITUDES` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const HTTP_MUCHAS_SOLICITUDES = HTTP_MANY_SOLICITUDES;
;
/** El largo mínimo del código de reportes (el que el consumidor comparte). */
export const MIN_CODE = 8
/** @deprecated Renombrado a `MIN_CODE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MIN_CODIGO = MIN_CODE;
;
/** Un segundo en milisegundos (la caducidad del token del reporte). */
export const MS_SEGUNDO = 1000;
/** El nombre de la tarea programada que purga lo resuelto. */
export const TASK_PURGE = "errores:purgar-resueltos"
/** @deprecated Renombrado a `TASK_PURGE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const TAREA_PURGA = TASK_PURGE;
;

/** A qué estados se puede pasar un error desde cada estado. */
export const TRANSITIONS: Record<StateError, readonly StateError[]> = { [STATE_OPEN]: [STATE_ASSIGNED], [STATE_ASSIGNED]: [STATE_RESOLVED, STATE_OPEN], [STATE_RESOLVED]: [STATE_OPEN] }
/** @deprecated Renombrado a `TRANSITIONS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const TRANSICIONES = TRANSITIONS;
;
/** Los estados de un error: `abierto` (nadie lo atiende), `asignado` (un humano o un agente lo tiene) y `resuelto`. */
export const STATES_ERROR = [STATE_OPEN, STATE_ASSIGNED, STATE_RESOLVED] as const
/** @deprecated Renombrado a `STATES_ERROR` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ESTADOS_ERROR = STATES_ERROR;
;
/** Estado de un error. */
export type StateError = (typeof STATES_ERROR)[number];
/** @deprecated Renombrado a `StateError` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EstadoError = StateError;


/** De dónde viene un error: `sistema` (el middleware global), `cliente` (la UI/UX), `manual` (una persona) o `test`. */
export const TIPOS_ERROR = [TIPO_SYSTEM, TIPO_CLIENT, TIPO_MANUAL, TIPO_TEST] as const;
/** Tipo de un error. */
export type TipoError = (typeof TIPOS_ERROR)[number];

/** La categoría de un reporte del cliente: `ui` (lo que se ve), `ux` (lo que se siente) o `comportamiento` (lo que hace). */
export const CATEGORIES_CLIENT = [CATEGORY_UI, CATEGORY_UX, CATEGORY_BEHAVIOR] as const
/** @deprecated Renombrado a `CATEGORIES_CLIENT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CATEGORIAS_CLIENTE = CATEGORIES_CLIENT;
;
/** Categoría de un reporte del cliente. */
export type CategoryClient = (typeof CATEGORIES_CLIENT)[number];
/** @deprecated Renombrado a `CategoryClient` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CategoriaCliente = CategoryClient;


/** Quién atiende un error asignado: un `humano` o un `agente`. */
export const TIPOS_ASSIGNED = [ASSIGNED_HUMANO, ASSIGNED_AGENTE] as const
/** @deprecated Renombrado a `TIPOS_ASSIGNED` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const TIPOS_ASIGNADO = TIPOS_ASSIGNED;
;
/** Quién atiende un error asignado. */
export type TipoAssigned = (typeof TIPOS_ASSIGNED)[number];
/** @deprecated Renombrado a `TipoAssigned` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type TipoAsignado = TipoAssigned;


/** La gravedad de un error. */
export const SEVERITIES_ERROR = [SEVERITY_DROP, SEVERITY_MEDIA, SEVERITY_SIGNUP, SEVERITY_CRITICA] as const
/** @deprecated Renombrado a `SEVERITIES_ERROR` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const SEVERIDADES_ERROR = SEVERITIES_ERROR;
;
/** Gravedad de un error. */
export type SeverityError = (typeof SEVERITIES_ERROR)[number];
/** @deprecated Renombrado a `SeverityError` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type SeveridadError = SeverityError;


/** Los eventos que disparan los triggers: al crear un reporte y al dejarlo listo. */
export const EVENTS_TRIGGER = ["creado", "listo"] as const
/** @deprecated Renombrado a `EVENTS_TRIGGER` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const EVENTOS_TRIGGER = EVENTS_TRIGGER;
;
/** Evento que dispara un trigger. */
export type EventTrigger = (typeof EVENTS_TRIGGER)[number];
/** @deprecated Renombrado a `EventTrigger` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EventoTrigger = EventTrigger;


/** Configuración: secreto de los tokens, código de los reportes sin sesión, vida de una toma y límites. */
export const ZErrorsConfig = z.strictObject({ secret: z.string().min(1), codigo: z.string().min(1).optional(), app: z.string().max(MAX_ACTOR).optional(), tomaMin: z.number().positive().default(SECONDS_POR_MINUTE), maxHtmlKb: z.number().positive().default(512), maxAdjuntoMb: z.number().positive().default(20), maxAdjuntos: z.number().int().positive().default(10), tokenSeg: z.number().int().positive().default(3600), anonimoPorMin: z.number().int().positive().default(MAX_REPORTS_POR_MINUTE), infraccionesParaBloqueo: z.number().int().positive().default(3), bloqueoHoras: z.number().positive().default(24), bloqueoPersistenteHoras: z.number().positive().default(48), purgaResueltosCron: z.string().min(9).default("0 0 * * *"), ignore: z.array(z.string()).default([]), triggers: z.array(z.custom<Trigger>((v) => esTrigger(v))).optional().default([]) })
/** @deprecated Renombrado a `ZErrorsConfig` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZErroresConfig = ZErrorsConfig;
;
/** Configuración ya validada. */
export type ErrorsConfig = z.infer<typeof ZErrorsConfig>;
/** @deprecated Renombrado a `ErrorsConfig` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ErroresConfig = ErrorsConfig;


/** Lo que el middleware necesita del plugin armado: su nombre y la nomenclatura que declara su def. */
export type NamingErrors = { name: string; def: { singular?: string; plural?: string } };
/** @deprecated Renombrado a `NamingErrors` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type NomenclaturaErrores = NamingErrors;

/** Cuerpo de `POST errores/reportar`. */
export const ZReportInput = z.strictObject({ titulo: z.string().trim().min(1).max(MAX_TITLE).optional(), descripcion: z.string().max(MAX_DESCRIPTION).default(""), severidad: z.enum(SEVERITIES_ERROR).optional(), tipo: z.enum(TIPOS_ERROR).optional(), categoria: z.enum(CATEGORIES_CLIENT).optional(), ruta: z.string().max(MAX_ROUTE).optional(), url: z.string().max(MAX_URL).optional(), html: z.string().optional(), contexto: z.record(z.string(), z.unknown()).optional(), apporigin: z.string().max(MAX_ACTOR).optional(), adjuntos: z.number().int().nonnegative().optional(), codigo: z.string().max(MAX_TITLE).optional(), llave: z.string().max(MAX_TITLE).optional() })
/** @deprecated Renombrado a `ZReportInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZReportarInput = ZReportInput;
;
/** Datos de un reporte. */
export type ReportInput = z.input<typeof ZReportInput>;
/** @deprecated Renombrado a `ReportInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ReportarInput = ReportInput;

/** Cuerpo de `POST error/{id}/tomar` (el agente toma el error y se lo asigna). */
export const ZTakeInput = z.strictObject({ agente: z.string().trim().min(1).max(MAX_ACTOR) })
/** @deprecated Renombrado a `ZTakeInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZTomarInput = ZTakeInput;
;
/** Datos de una toma. */
export type TakeInput = z.infer<typeof ZTakeInput>;
/** @deprecated Renombrado a `TakeInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type TomarInput = TakeInput;

/** Cuerpo de `POST error/{id}/asignar` (asignar a un humano o a un agente). */
export const ZAssignInput = z.strictObject({ asignado_a: z.string().trim().min(1).max(MAX_ACTOR), tipo: z.enum(TIPOS_ASSIGNED).default(ASSIGNED_AGENTE), texto: z.string().trim().max(MAX_MESSAGE).optional() })
/** @deprecated Renombrado a `ZAssignInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZAsignarInput = ZAssignInput;
;
/** Datos de una asignación. */
export type AssignErrorInput = z.infer<typeof ZAssignInput>;
/** @deprecated Renombrado a `AssignErrorInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AsignarErrorInput = AssignErrorInput;

/** Cuerpo de `POST error/{id}/avance`, `.../soltar` y `.../resolver`. */
export const ZProgressInput = z.strictObject({ agente: z.string().trim().min(1).max(MAX_ACTOR), texto: z.string().trim().min(1).max(MAX_MESSAGE) })
/** @deprecated Renombrado a `ZProgressInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZAvanceInput = ZProgressInput;
;
/** Datos de un avance. */
export type ProgressInput = z.infer<typeof ZProgressInput>;
/** @deprecated Renombrado a `ProgressInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AvanceInput = ProgressInput;


/** Una línea de la bitácora del error. */
export type LineProgress = { fh: string; agente: string; texto: string };
/** @deprecated Renombrado a `LineProgress` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type LineaAvance = LineProgress;

/** Fila de error. */
export type ErrorReport = StampAudit & { ierror: string; titulo: string; descripcion: string | null; transcripcion: string | null; tipo: TipoError; categoria: CategoryClient | null; severidad: SeverityError | null; estado: StateError; ruta: string | null; url: string | null; html: string | null; contexto: Record<string, unknown> | null; huella: string | null; repeticiones: number; asignado_a: string | null; asignado_tipo: TipoAssigned | null; fasignado: Date | null; resuelto_por: string | null; fhresuelto: Date | null; avance: LineProgress[] | null };
/** @deprecated Renombrado a `ErrorReport` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ErrorReporte = ErrorReport;

/** Respuesta de un reporte: el id y el token de corta vida para adjuntar y seguirlo. */
export type ReportCreado = { ierror: string; estado: StateError; token: string };
/** @deprecated Renombrado a `ReportCreado` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ReporteCreado = ReportCreado;

/** Resultado de un adjunto: el texto si se transcribió, el archivo si se conservó. */
export type AttachmentResult = { texto: string | null; archivo: FilePublic | null };
/** @deprecated Renombrado a `AttachmentResult` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AdjuntoResultado = AttachmentResult;

/** Error completo para quien lo atiende: la fila y sus archivos con URL. */
export type DetailError = ErrorReport & { archivos: FilePublic[] };
/** @deprecated Renombrado a `DetailError` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type DetalleError = DetailError;

/** Lo que ve quien reportó: estado y bitácora (`resuelto` cuando la fila ya no existe). */
export type SeguimientoError = { estado: StateError | "resuelto"; avance: LineProgress[] };
/** Los filtros de la consulta de la cola (los usa el vigilante y los agentes). */
export type FiltersQueue = { estado?: StateError; tipo?: TipoError; categoria?: CategoryClient; asignado_a?: string; severidad?: SeverityError; limite?: number };
/** @deprecated Renombrado a `FiltersQueue` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type FiltrosCola = FiltersQueue;

/** El resumen que mira el vigilante: cuántos hay por estado, por tipo y por severidad, y cuántas repeticiones suman. */
export type SummaryErrors = { total: number; abiertos: number; asignados: number; resueltos: number; repeticiones: number; por_tipo: Record<string, number>; por_severidad: Record<string, number> };
/** @deprecated Renombrado a `SummaryErrors` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ResumenErrores = SummaryErrors;

/** Lo que reporta el cliente: un fallo de UI, de UX o de comportamiento. */
export type ReportClient = { titulo: string; descripcion?: string; categoria?: CategoryClient; severidad?: SeverityError; ruta?: string; url?: string; contexto?: Record<string, unknown> };
/** @deprecated Renombrado a `ReportClient` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ReporteCliente = ReportClient;


/** Enlaces del consumidor: quién reporta sin código y qué hacer al recibir un reporte. Todo opcional. */
export type EnlacesErrors = { reportanteConfiable?(ctx: BaseCtx): Promise<boolean> | boolean; alReportar?(error: ErrorReport, ctx: BaseCtx): Promise<void> | void ; esAuditor?(ctx: BaseCtx): Promise<boolean> | boolean; alSolicitarSolucion?(error: ErrorReport, ctx: BaseCtx): Promise<void> | void };
/** @deprecated Renombrado a `EnlacesErrors` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EnlacesErrores = EnlacesErrors;


/** Un fallo que se registra en la tabla: la causa, el stack, la ruta, el método y la sesión que lo Zul. */
export type FailureRegisterable = { metodo: string; ruta: string; status: number; mensaje: string; causa?: string | null; stack?: string | null; apporigin?: string; detalle?: string; controller?: string | null; schema?: string | null; entrada?: unknown; usuario?: string | null; version?: string | null; nodo?: string | null };
/** @deprecated Renombrado a `FailureRegisterable` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type FalloRegistrable = FailureRegisterable;

/** Llave pública del día: la que exigen los reportes anónimos (seguridad débil, rota cada día UTC). */
export type LlaveOfDay = { llave: string; dia: string; expira: string };
/** @deprecated Renombrado a `LlaveOfDay` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type LlaveDelDia = LlaveOfDay;


/** El estado de abuso de una clave (IP o huella): marcas del último minuto, infracciones y bloqueos pasados. */
export type StateAbuse = { marcas: number[]; infracciones: number[]; bloqueos: number[]; hasta: number };
/** @deprecated Renombrado a `StateAbuse` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EstadoAbuso = StateAbuse;


/** El estado de abuso de todas las claves (lo guarda el server en memoria). */
export type StatesAbuse = Map<string, StateAbuse>;
/** @deprecated Renombrado a `StatesAbuse` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EstadosAbuso = StatesAbuse;


/** El rechazo de un reporte anónimo: el motivo y los segundos que hay que esperar. */
export type RejectionAnonymous = { motivo: string; segundos: number };
/** @deprecated Renombrado a `RejectionAnonymous` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type RechazoAnonimo = RejectionAnonymous;


/** El controller de la tabla de errores, como lo ve la lógica: filas tipadas y sin relaciones. */
export type ControllerErrors = { get(pk: Record<string, unknown>, ctx?: unknown): Promise<ErrorReport | null>; post(fila: Record<string, unknown>, ctx?: unknown): Promise<ErrorReport>; put(fila: Record<string, unknown>, ctx?: unknown): Promise<ErrorReport>; delete(pk: Record<string, unknown>, ctx?: unknown): Promise<void>; deleteList(list: Record<string, unknown>[], ctx?: unknown): Promise<void>; query(query: Record<string, unknown>, ctx?: unknown): Promise<ErrorReport[]> };
/** @deprecated Renombrado a `ControllerErrors` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ControladorErrores = ControllerErrors;


/** Lo que hace falta para registrar un fallo del server (el server lo pasa ya armado). */
export type LogOptions = { tabla: ControllerErrors; enVuelo: Map<string, Promise<ErrorReport | null>>; cuentaRepeticion: (ierror: string) => Promise<boolean>; disparaTriggers: (evento: EventTrigger, extra?: Partial<CtxTrigger>) => Promise<void>; fallo: FailureRegisterable };

/** Los datos con los que se crea un error en la tabla. */
export type DataReport = { titulo: string; descripcion: string | null; tipo: TipoError; categoria: CategoryClient | null; severidad: SeverityError | null; ruta: string | null; url: string | null; html: string | null; contexto: Record<string, unknown> | null; huella: string | null; repeticiones: number };
/** @deprecated Renombrado a `DataReport` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type DatosReporte = DataReport;

/** Lo que hace falta para dejar un error en la tabla (el server lo pasa ya armado). */
export type ReportOptions = { tabla: ControllerErrors; enVuelo: Map<string, Promise<ErrorReport | null>>; cuentaRepeticion: (ierror: string) => Promise<boolean>; disparaTriggers: (evento: EventTrigger, extra?: Partial<CtxTrigger>) => Promise<unknown>; datos: DataReport; sello: Record<string, unknown> };
/** El resultado de dejar un error en la tabla: la fila y si fue una repetición de otra. */
export type ResultReport = { fila: ErrorReport; repetido: boolean };
/** @deprecated Renombrado a `ResultReport` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ResultadoReporte = ResultReport;

/** Un cambio de estado: el estado nuevo, los campos que deja y la línea de bitácora. */
export type ChangeState = { estado: StateError; cambios: Record<string, unknown>; linea: LineProgress };
/** @deprecated Renombrado a `ChangeState` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CambioEstado = ChangeState;


/** Contexto que recibe un trigger: el evento, la app, el error y la hora. */
export type CtxTrigger = { evento: EventTrigger; app: string | undefined; cfg: ErrorsConfig; error?: ErrorReport | null; ahora: Date };

/** Un trigger: qué eventos mira, si aplica y qué hace. Un trigger que falla NUNCA rompe el reporte. */
export type Trigger = { nombre: string; en: EventTrigger[]; cuando?(evt: EventTrigger, ctx: CtxTrigger): boolean; ejecutar(evt: EventTrigger, ctx: CtxTrigger): Promise<void> };

/** ¿Esto es un trigger bien formado? (lo usa el Zod de la configuración). */
export function esTrigger(v: unknown): v is Trigger {
  if (!v || typeof v !== "object") return false;
  const t = v as Trigger;
  return typeof t.nombre === "string" && t.nombre.length > 0 && Array.isArray(t.en) && t.en.length > 0 && typeof t.ejecutar === "function";
}

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_ERRORS: McpPluginDef = {
  entidades: true,
  acciones: ["listar", "ver", "crear", "editar", "borrar"],
  procedimientos: ["reportarError", "colaErrores", "vigilanteErrores", "detalleError", "tomarError", "asignarError", "avanceError", "soltarError", "resolverError", "openError", "seguimientoError", "errorListo", "solicitarSolucion", "llaveReportes"],
  descripciones: {
    reportarError: "Reporta un error; con sesion confiable pasa directo y sin ella exige la llave del dia.",
    colaErrores: "Lo que se puede atender ahora (filtros por estado, tipo, categoria, severidad y asignado).",
    vigilanteErrores: "El resumen con los contadores y la lista de lo que hay que atender.",
    detalleError: "La fila completa del error (HTML incluido) y sus archivos con URL.",
    tomarError: "Toma el error de forma atomica (si otro lo tiene, responde 409).",
    asignarError: "Asigna el error a un humano o a un agente (pasa a `asignado`).",
    avanceError: "Agrega una nota a la bitacora y renueva la asignacion (latido del agente).",
    soltarError: "No se pudo resolver: vuelve a `abierto` con la nota en la bitacora.",
    resolverError: "Resuelve el error (pasa a `resuelto`) y deja la nota en la bitacora.",
    openError: "Reabre el error (vuelve a `abierto`) con la nota en la bitacora.",
    seguimientoError: "El estado y la bitacora del error, para quien lo reporto.",
    errorListo: "Marca el reporte como listo: entra en la cola.",
    solicitarSolucion: "Pide que se solucione (solo el rol auditor) y lanza el agente del consumidor.",
    llaveReportes: "La llave publica del dia que exigen los reportes anonimos (rota a medianoche UTC).",
  },
}
/** @deprecated Renombrado a `MCP_ERRORS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_ERRORES = MCP_ERRORS;
;

/** Los renombres de las tablas de este plugin (los nombres viejos): los aplica el router al sembrar (idempotentes). */
export const RENAMES_ERRORS: readonly TableRename[] = [
  { de: "errores", a: "ops_errores" },
  { de: "ops_errores", a: "sis_errores" },
]
/** @deprecated Renombrado a `RENAMES_ERRORS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const RENOMBRES_ERRORES = RENAMES_ERRORS;
;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `LogOptions` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type OptionsRecord = LogOptions;
/** @deprecated Renombrado a `OptionsRecord` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type OpcionesRegistro = OptionsRecord;

/** @deprecated Renombrado a `ReportOptions` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type OptionsReport = ReportOptions;
/** @deprecated Renombrado a `OptionsReport` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type OpcionesReporte = OptionsReport;

