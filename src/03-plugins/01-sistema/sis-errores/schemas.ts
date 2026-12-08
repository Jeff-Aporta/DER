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
import type { BaseCtx, McpPluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ArchivoPublico } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/schemas.ts";
import type { SelloAuditoria } from "@Jeff-Aporta/DER/src/03-plugins/00-common/schemas.ts";

/** Un minuto en milisegundos (los límites del plugin van en minutos). */
export const MS_MINUTO = 60_000;

/** Una hora en milisegundos (el bloqueo por abuso). */
export const MS_HORA = 3_600_000;

/** Un día en milisegundos (la ventana de infracciones y la rotación de la llave). */
export const MS_DIA = 86_400_000;

/** Una semana en milisegundos (la ventana de bloqueos). */
export const MS_SEMANA = 7 * MS_DIA;

/** El ámbito con el que este plugin pide los adjuntos (los reportes sin código). */
export const AMBITO_ERRORES = "errores";

/** Cuántas líneas de bitácora guarda cada error (las más viejas se caen). */
export const MAX_BITACORA = 200;

/** Cuántas filas trae la cola como máximo (el tope de página del controller). */
export const MAX_FILAS_COLA = 1000;

/** A qué estados se puede pasar un error desde cada estado. */
export const TRANSICIONES: Record<EstadoError, readonly EstadoError[]> = { abierto: ["asignado"], asignado: ["resuelto", "abierto"], resuelto: ["abierto"] };
/** El nombre de la entidad de este plugin (sus propias rutas no se reportan: el plugin no se reporta a sí mismo). */
export const ENTIDAD_ERRORES = "errores";
/** El singular de la entidad (sus rutas tampoco se reportan). */
export const SINGULAR_ERROR = "error";

/** Los estados de un error: `abierto` (nadie lo atiende), `asignado` (un humano o un agente lo tiene) y `resuelto`. */
export const ESTADOS_ERROR = ["abierto", "asignado", "resuelto"] as const;
/** Estado de un error. */
export type EstadoError = (typeof ESTADOS_ERROR)[number];

/** De dónde viene un error: `sistema` (el middleware global), `cliente` (la UI/UX), `manual` (una persona) o `test`. */
export const TIPOS_ERROR = ["sistema", "cliente", "manual", "test"] as const;
/** Tipo de un error. */
export type TipoError = (typeof TIPOS_ERROR)[number];

/** La categoría de un reporte del cliente: `ui` (lo que se ve), `ux` (lo que se siente) o `comportamiento` (lo que hace). */
export const CATEGORIAS_CLIENTE = ["ui", "ux", "comportamiento"] as const;
/** Categoría de un reporte del cliente. */
export type CategoriaCliente = (typeof CATEGORIAS_CLIENTE)[number];

/** Quién atiende un error asignado: un `humano` o un `agente`. */
export const TIPOS_ASIGNADO = ["humano", "agente"] as const;
/** Quién atiende un error asignado. */
export type TipoAsignado = (typeof TIPOS_ASIGNADO)[number];

/** La gravedad de un error. */
export const SEVERIDADES_ERROR = ["baja", "media", "alta", "critica"] as const;
/** Gravedad de un error. */
export type SeveridadError = (typeof SEVERIDADES_ERROR)[number];

/** Los eventos que disparan los triggers: al crear un reporte, al dejarlo listo, al cruzar el umbral y a medianoche. */
export const EVENTOS_TRIGGER = ["creado", "listo", "umbral", "medianoche"] as const;
/** Evento que dispara un trigger. */
export type EventoTrigger = (typeof EVENTOS_TRIGGER)[number];

/** Configuración: secreto de los tokens, código de los reportes sin sesión, vida de una toma y límites. */
export const ZErroresConfig = z.strictObject({ secret: z.string().min(1), codigo: z.string().min(1).optional(), app: z.string().max(120).optional(), tomaMin: z.number().positive().default(60), maxHtmlKb: z.number().positive().default(512), maxAdjuntoMb: z.number().positive().default(20), maxAdjuntos: z.number().int().positive().default(10), tokenSeg: z.number().int().positive().default(3600), anonimoPorMin: z.number().int().positive().default(5), infraccionesParaBloqueo: z.number().int().positive().default(3), bloqueoHoras: z.number().positive().default(24), bloqueoPersistenteHoras: z.number().positive().default(48), purgaResueltosCron: z.string().min(9).default("0 0 * * *"), medianocheCron: z.string().min(9).default("0 5 * * *"), umbral: z.number().int().positive().default(5), ignore: z.array(z.string()).default([]), triggers: z.array(z.custom<Trigger>((v) => esTrigger(v))).optional().default([]) });
/** Configuración ya validada. */
export type ErroresConfig = z.infer<typeof ZErroresConfig>;
/** Cuerpo de `POST errores/reportar`. */
export const ZReportarInput = z.strictObject({ titulo: z.string().trim().min(1).max(200).optional(), descripcion: z.string().max(20000).default(""), severidad: z.enum(SEVERIDADES_ERROR).optional(), tipo: z.enum(TIPOS_ERROR).optional(), categoria: z.enum(CATEGORIAS_CLIENTE).optional(), ruta: z.string().max(1000).optional(), url: z.string().max(2000).optional(), html: z.string().optional(), contexto: z.record(z.string(), z.unknown()).optional(), apporigin: z.string().max(120).optional(), adjuntos: z.number().int().nonnegative().optional(), codigo: z.string().max(200).optional(), llave: z.string().max(200).optional() });
/** Datos de un reporte. */
export type ReportarInput = z.input<typeof ZReportarInput>;
/** Cuerpo de `POST error/{id}/tomar` (el agente toma el error y se lo asigna). */
export const ZTomarInput = z.strictObject({ agente: z.string().trim().min(1).max(120) });
/** Datos de una toma. */
export type TomarInput = z.infer<typeof ZTomarInput>;
/** Cuerpo de `POST error/{id}/asignar` (asignar a un humano o a un agente). */
export const ZAsignarInput = z.strictObject({ asignado_a: z.string().trim().min(1).max(120), tipo: z.enum(TIPOS_ASIGNADO).default("agente"), texto: z.string().trim().max(4000).optional() });
/** Datos de una asignación. */
export type AsignarErrorInput = z.infer<typeof ZAsignarInput>;
/** Cuerpo de `POST error/{id}/avance`, `.../soltar` y `.../resolver`. */
export const ZAvanceInput = z.strictObject({ agente: z.string().trim().min(1).max(120), texto: z.string().trim().min(1).max(4000) });
/** Datos de un avance. */
export type AvanceInput = z.infer<typeof ZAvanceInput>;
/** Cuerpo de `POST errores/tomar-lote`: el agente, los tipos que mira y el tope de errores que toma. */
export const ZTomarLoteInput = z.strictObject({ agente: z.string().trim().min(1).max(120), tipos: z.array(z.enum(TIPOS_ERROR)).max(4).optional(), limite: z.number().int().positive().max(500).optional() });
/** Datos de una toma de lote. */
export type TomarLoteInput = z.infer<typeof ZTomarLoteInput>;

/** Una línea de la bitácora del error. */
export type LineaAvance = { fh: string; agente: string; texto: string };
/** Fila de error. */
export type ErrorReporte = SelloAuditoria & { ierror: number; titulo: string; descripcion: string | null; transcripcion: string | null; tipo: TipoError; categoria: CategoriaCliente | null; severidad: SeveridadError | null; estado: EstadoError; ruta: string | null; url: string | null; html: string | null; contexto: Record<string, unknown> | null; huella: string | null; repeticiones: number; asignado_a: string | null; asignado_tipo: TipoAsignado | null; fasignado: Date | null; resuelto_por: string | null; fhresuelto: Date | null; avance: LineaAvance[] | null };
/** Respuesta de un reporte: el id y el token de corta vida para adjuntar y seguirlo. */
export type ReporteCreado = { ierror: number; estado: EstadoError; token: string };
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
export type OpcionesRegistro = { tabla: ControladorErrores; enVuelo: Map<string, Promise<ErrorReporte | null>>; cuentaRepeticion: (ierror: number) => Promise<boolean>; disparaTriggers: (evento: EventoTrigger, extra?: Partial<CtxTrigger>) => Promise<void>; disparaUmbral: () => Promise<void>; fallo: FalloRegistrable };

/** Los datos con los que se crea un error en la tabla. */
export type DatosReporte = { titulo: string; descripcion: string | null; tipo: TipoError; categoria: CategoriaCliente | null; severidad: SeveridadError | null; ruta: string | null; url: string | null; html: string | null; contexto: Record<string, unknown> | null; huella: string | null; repeticiones: number };
/** Lo que hace falta para dejar un error en la tabla (el server lo pasa ya armado). */
export type OpcionesReporte = { tabla: ControladorErrores; enVuelo: Map<string, Promise<ErrorReporte | null>>; cuentaRepeticion: (ierror: number) => Promise<boolean>; disparaTriggers: (evento: EventoTrigger, extra?: Partial<CtxTrigger>) => Promise<unknown>; disparaUmbral: () => Promise<void>; datos: DatosReporte; sello: Record<string, unknown> };
/** El resultado de dejar un error en la tabla: la fila y si fue una repetición de otra. */
export type ResultadoReporte = { fila: ErrorReporte; repetido: boolean };
/** Un cambio de estado: el estado nuevo, los campos que deja y la línea de bitácora. */
export type CambioEstado = { estado: EstadoError; cambios: Record<string, unknown>; linea: LineaAvance };

/** Operaciones sobre la cola que un trigger necesita (las da el server; en el cliente, la API). */
export type ColaOperaciones = { pendientes(tipos: string[]): Promise<ErrorReporte[]>; tomar(opts: { agente: string; tipos: string[]; limite: number }): Promise<ErrorReporte[]>; soltar(opts: { agente: string; ids: number[]; nota: string }): Promise<void> };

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
  entidades: ["errores"],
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
