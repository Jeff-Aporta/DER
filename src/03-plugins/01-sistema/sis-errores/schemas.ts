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

import type { BaseCtx, McpPluginDef, RenombreTabla } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ArchivoPublico } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/client.ts";
import type { SelloAuditoria } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";

/** Un minuto en milisegundos (los límites del plugin van en minutos). */
export const MS_MINUTO = 60_000;

/** Una hora en milisegundos (el bloqueo por abuso). */
export const MS_HORA = 3_600_000;

/** Un día en milisegundos (la ventana de infracciones y la rotación de la llave). */
export const MS_DIA = 86_400_000;

/** Una semana en milisegundos (la ventana de bloqueos). */
export const MS_SEMANA = 7 * MS_DIA;

/** Cuántas líneas de bitácora guarda cada error (las más viejas se caen). */
export const MAX_BITACORA = 200;

/** Cuántas filas trae la cola como máximo (el tope de página del controller). */
export const MAX_FILAS_COLA = 1000;

/** El estado `abierto`: nadie lo atiende todavía. */
export const ESTADO_ABIERTO = "abierto";
/** El estado `asignado`: un humano o un agente lo tiene. */
export const ESTADO_ASIGNADO = "asignado";
/** El estado `resuelto`: cerrado (se puede reabrir). */
export const ESTADO_RESUELTO = "resuelto";

/** El tipo `sistema`: lo capturó el middleware global. */
export const TIPO_SISTEMA = "sistema";
/** El tipo `cliente`: lo reportó la UI/UX o el comportamiento de la app. */
export const TIPO_CLIENTE = "cliente";
/** El tipo `manual`: lo reportó una persona a mano. */
export const TIPO_MANUAL = "manual";
/** El tipo `test`: lo registró una prueba. */
export const TIPO_TEST = "test";

/** Quien atiende el error asignado es una persona. */
export const ASIGNADO_HUMANO = "humano";
/** Quien atiende el error asignado es un agente. */
export const ASIGNADO_AGENTE = "agente";

/** La severidad `baja`. */
export const SEVERIDAD_BAJA = "baja";
/** La severidad `media` (la de un reporte sin severidad). */
export const SEVERIDAD_MEDIA = "media";
/** La severidad `alta` (la de un fallo del server). */
export const SEVERIDAD_ALTA = "alta";
/** La severidad `critica`. */
export const SEVERIDAD_CRITICA = "critica";

/** La categoría `ui`: lo que se ve. */
export const CATEGORIA_UI = "ui";
/** La categoría `ux`: lo que se siente. */
export const CATEGORIA_UX = "ux";
/** La categoría `comportamiento`: lo que hace. */
export const CATEGORIA_COMPORTAMIENTO = "comportamiento";

/** El origen `server`: el fallo lo pasó el server. */
export const ORIGEN_SERVER = "server";
/** El origen `client`: el fallo lo pasó el navegador. */
export const ORIGEN_CLIENT = "client";

/** La columna `ierror` (la clave de la tabla de errores). */
export const COL_ERROR = "ierror";
/** La columna `estado`. */
export const COL_ESTADO = "estado";
/** La columna `tipo`. */
export const COL_TIPO = "tipo";
/** La columna `asignado_a`. */
export const COL_ASIGNADO_A = "asignado_a";
/** La columna `asignado_tipo`. */
export const COL_ASIGNADO_TIPO = "asignado_tipo";
/** La columna `fasignado`. */
export const COL_FASIGNADO = "fasignado";
/** La columna `fhmod` (la última modificación). */
export const COL_FHMOD = "fhmod";
/** La columna `fhcre` (la creación). */
export const COL_FHCRE = "fhcre";
/** La columna `repeticiones`. */
export const COL_REPETICIONES = "repeticiones";
/** La columna `html` (el HTML del fallo; no se lista en la cola). */
export const COL_HTML = "html";
/** La columna `huella` (la que deduplica los fallos). */
export const COL_HUELLA = "huella";

/** Un kilobyte en bytes (los recortes de tamaño van en KB). */
export const KB = 1024;
/** El margen que se acepta de más en el tamaño de un adjunto (bytes de cabecera y borde). */
export const MARGEN_ADJUNTO_KB = 64;
/** Cuántos errores toma un lote si el consumidor no dice (tope de `tomar-lote`). */
export const LIMITE_TOMA_LOTE = 100;
/** Cuántos segundos tiene un minuto (los mensajes de espera y los recortes). */
export const SEGUNDOS_POR_MINUTO = 60;
/** El estado HTTP con el que empieza a ser un fallo del servidor (5xx). */
export const HTTP_SERVIDOR = 500;
/** El estado HTTP de una petición sin sesión o sin token válido (401). */
export const HTTP_NO_AUTORIZADO = 401;
/** El estado HTTP de una petición sin permiso (403). */
export const HTTP_SIN_PERMISO = 403;
/** El estado HTTP de un recurso que no existe (404). */
export const HTTP_NO_ENCONTRADO = 404;
/** El estado HTTP de un conflicto de estado (409). */
export const HTTP_CONFLICTO = 409;
/** El estado HTTP de un cuerpo o adjunto demasiado grande (413). */
export const HTTP_TAMANO = 413;
/** El estado HTTP de una dependencia que no está (503). */
export const HTTP_NO_DISPONIBLE = 503;
/** El largo máximo del título de un error. */
export const MAX_TITULO = 200;
/** El largo máximo de la ruta de un error. */
export const MAX_RUTA = 1000;
/** El largo máximo de la URL de un error. */
export const MAX_URL = 2000;
/** El largo máximo del mensaje de un error. */
export const MAX_MENSAJE = 4000;
/** El largo máximo del nombre de un agente o de un usuario. */
export const MAX_ACTOR = 120;
/** El largo máximo de la descripción de un reporte. */
export const MAX_DESCRIPCION = 20_000;
/** El largo máximo del mensaje normalizado (para comparar fallos). */
export const MAX_MENSAJE_NORMALIZADO = 300;
/** El largo máximo de la línea de stack que se guarda. */
export const MAX_LINEA_STACK = 200;
/** Cuántas causas se encadenan en el mensaje de un fallo. */
export const MAX_CAUSAS = 5;
/** El largo de la huella de un fallo (los primeros dígitos del hash). */
export const LARGO_HUELLA = 40;
/** El largo de la llave pública del día. */
export const LARGO_LLAVE = 24;
/** Cuántos reportes anónimos se permiten por minuto y por clave. */
export const MAX_REPORTES_POR_MINUTO = 5;
/** Cuántos tipos de error se pueden pedir en una toma de lote. */
export const MAX_TIPOS_ERROR = 4;
/** El tope del lote de errores que se puede pedir de una vez. */
export const MAX_LIMITE_LOTE = 500;
/** La cabecera con el token del reporte (`<exp>.<firma>`). */
export const CABECERA_TOKEN_REPORTE = "x-reporte-token";
/** La cabecera con el nombre del archivo adjunto. */
export const CABECERA_NOMBRE_ARCHIVO = "x-archivo-nombre";
/** La cabecera con la huella del equipo (la que cuenta para el límite de reportes anónimos). */
export const CABECERA_HUELLA = "x-huella";
/** La cabecera con el largo del cuerpo (el tope del adjunto). */
export const CABECERA_CONTENT_LENGTH = "content-length";
/** El valor del parámetro `todos` de la cola: todo lo que sigue abierto, no sólo lo tomable. */
export const PARAM_TODOS = "1";
/** El propietario `usuario` (la fila es de una persona con sesión). */
export const PROPIETARIO_USUARIO = "usuario";
/** El estado HTTP de demasiadas peticiones (el límite de los reportes anónimos). */
export const HTTP_MUCHAS_SOLICITUDES = 429;
/** El largo mínimo del código de reportes (el que el consumidor comparte). */
export const MIN_CODIGO = 8;
/** Un segundo en milisegundos (la caducidad del token del reporte). */
export const MS_SEGUNDO = 1000;
/** El nombre de la tarea programada que purga lo resuelto. */
export const TAREA_PURGA = "errores:purgar-resueltos";
/** El nombre de la tarea programada de medianoche (los triggers). */
export const TAREA_MEDIANOCHE = "errores:medianoche";

/** A qué estados se puede pasar un error desde cada estado. */
export const TRANSICIONES: Record<EstadoError, readonly EstadoError[]> = { [ESTADO_ABIERTO]: [ESTADO_ASIGNADO], [ESTADO_ASIGNADO]: [ESTADO_RESUELTO, ESTADO_ABIERTO], [ESTADO_RESUELTO]: [ESTADO_ABIERTO] };
/** Los estados de un error: `abierto` (nadie lo atiende), `asignado` (un humano o un agente lo tiene) y `resuelto`. */
export const ESTADOS_ERROR = [ESTADO_ABIERTO, ESTADO_ASIGNADO, ESTADO_RESUELTO] as const;
/** Estado de un error. */
export type EstadoError = (typeof ESTADOS_ERROR)[number];

/** De dónde viene un error: `sistema` (el middleware global), `cliente` (la UI/UX), `manual` (una persona) o `test`. */
export const TIPOS_ERROR = [TIPO_SISTEMA, TIPO_CLIENTE, TIPO_MANUAL, TIPO_TEST] as const;
/** Tipo de un error. */
export type TipoError = (typeof TIPOS_ERROR)[number];

/** La categoría de un reporte del cliente: `ui` (lo que se ve), `ux` (lo que se siente) o `comportamiento` (lo que hace). */
export const CATEGORIAS_CLIENTE = [CATEGORIA_UI, CATEGORIA_UX, CATEGORIA_COMPORTAMIENTO] as const;
/** Categoría de un reporte del cliente. */
export type CategoriaCliente = (typeof CATEGORIAS_CLIENTE)[number];

/** Quién atiende un error asignado: un `humano` o un `agente`. */
export const TIPOS_ASIGNADO = [ASIGNADO_HUMANO, ASIGNADO_AGENTE] as const;
/** Quién atiende un error asignado. */
export type TipoAsignado = (typeof TIPOS_ASIGNADO)[number];

/** La gravedad de un error. */
export const SEVERIDADES_ERROR = [SEVERIDAD_BAJA, SEVERIDAD_MEDIA, SEVERIDAD_ALTA, SEVERIDAD_CRITICA] as const;
/** Gravedad de un error. */
export type SeveridadError = (typeof SEVERIDADES_ERROR)[number];

/** Los eventos que disparan los triggers: al crear un reporte, al dejarlo listo, al cruzar el umbral y a medianoche. */
export const EVENTOS_TRIGGER = ["creado", "listo", "umbral", "medianoche"] as const;
/** Evento que dispara un trigger. */
export type EventoTrigger = (typeof EVENTOS_TRIGGER)[number];

/** Configuración: secreto de los tokens, código de los reportes sin sesión, vida de una toma y límites. */
export const ZErroresConfig = z.strictObject({ secret: z.string().min(1), codigo: z.string().min(1).optional(), app: z.string().max(MAX_ACTOR).optional(), tomaMin: z.number().positive().default(SEGUNDOS_POR_MINUTO), maxHtmlKb: z.number().positive().default(512), maxAdjuntoMb: z.number().positive().default(20), maxAdjuntos: z.number().int().positive().default(10), tokenSeg: z.number().int().positive().default(3600), anonimoPorMin: z.number().int().positive().default(MAX_REPORTES_POR_MINUTO), infraccionesParaBloqueo: z.number().int().positive().default(3), bloqueoHoras: z.number().positive().default(24), bloqueoPersistenteHoras: z.number().positive().default(48), purgaResueltosCron: z.string().min(9).default("0 0 * * *"), medianocheCron: z.string().min(9).default("0 5 * * *"), umbral: z.number().int().positive().default(5), ignore: z.array(z.string()).default([]), triggers: z.array(z.custom<Trigger>((v) => esTrigger(v))).optional().default([]) });
/** Configuración ya validada. */
export type ErroresConfig = z.infer<typeof ZErroresConfig>;

/** Lo que el middleware necesita del plugin armado: su nombre y la nomenclatura que declara su def. */
export type NomenclaturaErrores = { name: string; def: { singular?: string; plural?: string } };
/** Cuerpo de `POST errores/reportar`. */
export const ZReportarInput = z.strictObject({ titulo: z.string().trim().min(1).max(MAX_TITULO).optional(), descripcion: z.string().max(MAX_DESCRIPCION).default(""), severidad: z.enum(SEVERIDADES_ERROR).optional(), tipo: z.enum(TIPOS_ERROR).optional(), categoria: z.enum(CATEGORIAS_CLIENTE).optional(), ruta: z.string().max(MAX_RUTA).optional(), url: z.string().max(MAX_URL).optional(), html: z.string().optional(), contexto: z.record(z.string(), z.unknown()).optional(), apporigin: z.string().max(MAX_ACTOR).optional(), adjuntos: z.number().int().nonnegative().optional(), codigo: z.string().max(MAX_TITULO).optional(), llave: z.string().max(MAX_TITULO).optional() });
/** Datos de un reporte. */
export type ReportarInput = z.input<typeof ZReportarInput>;
/** Cuerpo de `POST error/{id}/tomar` (el agente toma el error y se lo asigna). */
export const ZTomarInput = z.strictObject({ agente: z.string().trim().min(1).max(MAX_ACTOR) });
/** Datos de una toma. */
export type TomarInput = z.infer<typeof ZTomarInput>;
/** Cuerpo de `POST error/{id}/asignar` (asignar a un humano o a un agente). */
export const ZAsignarInput = z.strictObject({ asignado_a: z.string().trim().min(1).max(MAX_ACTOR), tipo: z.enum(TIPOS_ASIGNADO).default(ASIGNADO_AGENTE), texto: z.string().trim().max(MAX_MENSAJE).optional() });
/** Datos de una asignación. */
export type AsignarErrorInput = z.infer<typeof ZAsignarInput>;
/** Cuerpo de `POST error/{id}/avance`, `.../soltar` y `.../resolver`. */
export const ZAvanceInput = z.strictObject({ agente: z.string().trim().min(1).max(MAX_ACTOR), texto: z.string().trim().min(1).max(MAX_MENSAJE) });
/** Datos de un avance. */
export type AvanceInput = z.infer<typeof ZAvanceInput>;
/** Cuerpo de `POST errores/tomar-lote`: el agente, los tipos que mira y el tope de errores que toma. */
export const ZTomarLoteInput = z.strictObject({ agente: z.string().trim().min(1).max(MAX_ACTOR), tipos: z.array(z.enum(TIPOS_ERROR)).max(MAX_TIPOS_ERROR).optional(), limite: z.number().int().positive().max(MAX_LIMITE_LOTE).optional() });
/** Datos de una toma de lote. */
export type TomarLoteInput = z.infer<typeof ZTomarLoteInput>;

/** Una línea de la bitácora del error. */
export type LineaAvance = { fh: string; agente: string; texto: string };
/** Fila de error. */
export type ErrorReporte = SelloAuditoria & { ierror: string; titulo: string; descripcion: string | null; transcripcion: string | null; tipo: TipoError; categoria: CategoriaCliente | null; severidad: SeveridadError | null; estado: EstadoError; ruta: string | null; url: string | null; html: string | null; contexto: Record<string, unknown> | null; huella: string | null; repeticiones: number; asignado_a: string | null; asignado_tipo: TipoAsignado | null; fasignado: Date | null; resuelto_por: string | null; fhresuelto: Date | null; avance: LineaAvance[] | null };
/** Respuesta de un reporte: el id y el token de corta vida para adjuntar y seguirlo. */
export type ReporteCreado = { ierror: string; estado: EstadoError; token: string };
/** Resultado de un adjunto: el texto si se transcribió, el archivo si se conservó. */
export type AdjuntoResultado = { texto: string | null; archivo: ArchivoPublico | null };
/** Error completo para quien lo atiende: la fila y sus archivos con URL. */
export type DetalleError = ErrorReporte & { archivos: ArchivoPublico[] };
/** Lo que ve quien reportó: estado y bitácora (`resuelto` cuando la fila ya no existe). */
export type SeguimientoError = { estado: EstadoError | "resuelto"; avance: LineaAvance[] };
/** Los filtros de la consulta de la cola (los usa el vigilante y los agentes). */
export type FiltrosCola = { estado?: EstadoError; tipo?: TipoError; categoria?: CategoriaCliente; asignado_a?: string; severidad?: SeveridadError; limite?: number };
/** El resumen que mira el vigilante: cuántos hay por estado, por tipo y por severidad, y cuántas repeticiones suman. */
export type ResumenErrores = { total: number; abiertos: number; asignados: number; resueltos: number; repeticiones: number; por_tipo: Record<string, number>; por_severidad: Record<string, number> };
/** Lo que reporta el cliente: un fallo de UI, de UX o de comportamiento. */
export type ReporteCliente = { titulo: string; descripcion?: string; categoria?: CategoriaCliente; severidad?: SeveridadError; ruta?: string; url?: string; contexto?: Record<string, unknown> };

/** Enlaces del consumidor: quién reporta sin código y qué hacer al recibir un reporte. Todo opcional. */
export type EnlacesErrores = { reportanteConfiable?(ctx: BaseCtx): Promise<boolean> | boolean; alReportar?(error: ErrorReporte, ctx: BaseCtx): Promise<void> | void ; esAuditor?(ctx: BaseCtx): Promise<boolean> | boolean; alSolicitarSolucion?(error: ErrorReporte, ctx: BaseCtx): Promise<void> | void };

/** Un fallo que se registra en la tabla: la causa, el stack, la ruta, el método y la sesión que lo Zul. */
export type FalloRegistrable = { metodo: string; ruta: string; status: number; mensaje: string; causa?: string | null; stack?: string | null; apporigin?: string; detalle?: string; controller?: string | null; schema?: string | null; entrada?: unknown; usuario?: string | null; version?: string | null; nodo?: string | null };
/** Llave pública del día: la que exigen los reportes anónimos (seguridad débil, rota cada día UTC). */
export type LlaveDelDia = { llave: string; dia: string; expira: string };

/** El estado de abuso de una clave (IP o huella): marcas del último minuto, infracciones y bloqueos pasados. */
export type EstadoAbuso = { marcas: number[]; infracciones: number[]; bloqueos: number[]; hasta: number };

/** El estado de abuso de todas las claves (lo guarda el server en memoria). */
export type EstadosAbuso = Map<string, EstadoAbuso>;

/** El rechazo de un reporte anónimo: el motivo y los segundos que hay que esperar. */
export type RechazoAnonimo = { motivo: string; segundos: number };

/** El controller de la tabla de errores, como lo ve la lógica: filas tipadas y sin relaciones. */
export type ControladorErrores = { get(pk: Record<string, unknown>, ctx?: unknown): Promise<ErrorReporte | null>; post(fila: Record<string, unknown>, ctx?: unknown): Promise<ErrorReporte>; put(fila: Record<string, unknown>, ctx?: unknown): Promise<ErrorReporte>; delete(pk: Record<string, unknown>, ctx?: unknown): Promise<void>; deleteList(lista: Record<string, unknown>[], ctx?: unknown): Promise<void>; query(consulta: Record<string, unknown>, ctx?: unknown): Promise<ErrorReporte[]> };

/** Lo que hace falta para registrar un fallo del server (el server lo pasa ya armado). */
export type OpcionesRegistro = { tabla: ControladorErrores; enVuelo: Map<string, Promise<ErrorReporte | null>>; cuentaRepeticion: (ierror: string) => Promise<boolean>; disparaTriggers: (evento: EventoTrigger, extra?: Partial<CtxTrigger>) => Promise<void>; disparaUmbral: () => Promise<void>; fallo: FalloRegistrable };

/** Los datos con los que se crea un error en la tabla. */
export type DatosReporte = { titulo: string; descripcion: string | null; tipo: TipoError; categoria: CategoriaCliente | null; severidad: SeveridadError | null; ruta: string | null; url: string | null; html: string | null; contexto: Record<string, unknown> | null; huella: string | null; repeticiones: number };
/** Lo que hace falta para dejar un error en la tabla (el server lo pasa ya armado). */
export type OpcionesReporte = { tabla: ControladorErrores; enVuelo: Map<string, Promise<ErrorReporte | null>>; cuentaRepeticion: (ierror: string) => Promise<boolean>; disparaTriggers: (evento: EventoTrigger, extra?: Partial<CtxTrigger>) => Promise<unknown>; disparaUmbral: () => Promise<void>; datos: DatosReporte; sello: Record<string, unknown> };
/** El resultado de dejar un error en la tabla: la fila y si fue una repetición de otra. */
export type ResultadoReporte = { fila: ErrorReporte; repetido: boolean };
/** Un cambio de estado: el estado nuevo, los campos que deja y la línea de bitácora. */
export type CambioEstado = { estado: EstadoError; cambios: Record<string, unknown>; linea: LineaAvance };

/** Operaciones sobre la cola que un trigger necesita (las da el server; en el cliente, la API). */
export type ColaOperaciones = { pendientes(tipos: string[]): Promise<ErrorReporte[]>; tomar(opts: { agente: string; tipos: string[]; limite: number }): Promise<ErrorReporte[]>; soltar(opts: { agente: string; ids: string[]; nota: string }): Promise<void> };

/** Contexto que recibe un trigger: el evento, la app, el error o el lote, y las operaciones sobre la cola. */
export type CtxTrigger = { evento: EventoTrigger; app: string | undefined; cfg: ErroresConfig; error?: ErrorReporte | null; errores?: ErrorReporte[]; pendientes?: number; ahora: Date; cola: ColaOperaciones };

/** Un trigger: qué eventos mira, si aplica y qué hace. Un trigger que falla NUNCA rompe el reporte. */
export type Trigger = { nombre: string; en: EventoTrigger[]; cuando?(evt: EventoTrigger, ctx: CtxTrigger): boolean; ejecutar(evt: EventoTrigger, ctx: CtxTrigger): Promise<void> };

/** ¿Esto es un trigger bien formado? (lo usa el Zod de la configuración). */
export function esTrigger(v: unknown): v is Trigger {
  if (!v || typeof v !== "object") return false;
  const t = v as Trigger;
  return typeof t.nombre === "string" && t.nombre.length > 0 && Array.isArray(t.en) && t.en.length > 0 && typeof t.ejecutar === "function";
}

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_ERRORES: McpPluginDef = {
  entidades: true,
  acciones: ["listar", "ver", "crear", "editar", "borrar"],
  procedimientos: ["reportarError", "colaErrores", "vigilanteErrores", "detalleError", "tomarError", "tomarLoteErrores", "asignarError", "avanceError", "soltarError", "resolverError", "abrirError", "seguimientoError", "errorListo", "solicitarSolucion", "llaveReportes"],
  descripciones: {
    reportarError: "Reporta un error; con sesion confiable pasa directo y sin ella exige la llave del dia.",
    colaErrores: "Lo que se puede atender ahora (filtros por estado, tipo, categoria, severidad y asignado).",
    vigilanteErrores: "El resumen con los contadores y la lista de lo que hay que atender.",
    detalleError: "La fila completa del error (HTML incluido) y sus archivos con URL.",
    tomarError: "Toma el error de forma atomica (si otro lo tiene, responde 409).",
    tomarLoteErrores: "Toma atomica un lote de errores abiertos de los tipos indicados.",
    asignarError: "Asigna el error a un humano o a un agente (pasa a `asignado`).",
    avanceError: "Agrega una nota a la bitacora y renueva la asignacion (latido del agente).",
    soltarError: "No se pudo resolver: vuelve a `abierto` con la nota en la bitacora.",
    resolverError: "Resuelve el error (pasa a `resuelto`) y deja la nota en la bitacora.",
    abrirError: "Reabre el error (vuelve a `abierto`) con la nota en la bitacora.",
    seguimientoError: "El estado y la bitacora del error, para quien lo reporto.",
    errorListo: "Marca el reporte como listo: entra en la cola.",
    solicitarSolucion: "Pide que se solucione (solo el rol auditor) y lanza el agente del consumidor.",
    llaveReportes: "La llave publica del dia que exigen los reportes anonimos (rota a medianoche UTC).",
  },
};

/** Los renombres de las tablas de este plugin (los nombres viejos): los aplica el router al sembrar (idempotentes). */
export const RENOMBRES_ERRORES: readonly RenombreTabla[] = [
  { de: "errores", a: "ops_errores" },
  { de: "ops_errores", a: "sis_errores" },
];
