/**
 * schemas.ts (plugin `errores`) — tipos, contratos Zod y constantes: el reporte de error de cualquier app, atendido por
 * agentes.
 *
 * Además del reporte y su ciclo de vida, aquí vive el CONTRATO DE LOS TRIGGERS (plan maestro §3.2): el campo `tipo`
 * (`sistema` lo captura un controller, `reportado` una persona, `test` un test), la huella que deduplica las
 * repeticiones y el tipo `Trigger` (`nombre`, `en`, `cuando?`, `ejecutar`).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 */
import { z } from "zod";
import type { BaseCtx } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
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

/** El ámbito con el que este plugin pide las penalizaciones (los reportes sin código). */
export const AMBITO_ERRORES = "errores";

/** Cuántas líneas de bitácora guarda cada error (las más viejas se caen). */
export const MAX_BITACORA = 200;

/** Estados de un error: `recibiendo` (faltan adjuntos), `pendiente` y `en_proceso`. Atendido = fila borrada. */
export const ESTADOS_ERROR = ["recibiendo", "pendiente", "en_proceso", "atendido"] as const;
/** Estado de un error. */
export type EstadoError = (typeof ESTADOS_ERROR)[number];

/** De dónde viene un error: `sistema` (lo capturó un controller), `reportado` (una persona) o `test` (un test lo registró). */
export const TIPOS_ERROR = ["sistema", "reportado", "test"] as const;
/** Tipo de un error. */
export type TipoError = (typeof TIPOS_ERROR)[number];

/** Los eventos que disparan los triggers: al crear un reporte, al dejarlo listo, al cruzar el umbral y a medianoche. */
export const EVENTOS_TRIGGER = ["creado", "listo", "umbral", "medianoche"] as const;
/** Evento que dispara un trigger. */
export type EventoTrigger = (typeof EVENTOS_TRIGGER)[number];

/** Configuración: secreto de los tokens, código de los reportes sin sesión (mínimo 8, se comprueba ya resuelto el `env:`), vida de una toma y límites. */
export const ZErroresConfig = z.strictObject({ secret: z.string().min(1), codigo: z.string().min(1).optional(), app: z.string().max(120).optional(), tomaMin: z.number().positive().default(60), recibiendoMin: z.number().positive().default(10), maxHtmlKb: z.number().positive().default(512), maxAdjuntoMb: z.number().positive().default(20), maxAdjuntos: z.number().int().positive().default(10), tokenSeg: z.number().int().positive().default(3600), anonimoPorMin: z.number().int().positive().default(5), infraccionesParaBloqueo: z.number().int().positive().default(3), bloqueoHoras: z.number().positive().default(24), bloqueoPersistenteHoras: z.number().positive().default(48), purgaAtendidosCron: z.string().min(9).default("0 0 * * *"), medianocheCron: z.string().min(9).default("0 5 * * *"), umbral: z.number().int().positive().default(5), triggers: z.array(z.custom<Trigger>((v) => esTrigger(v))).optional().default([]) });
/** Configuración ya validada. */
export type ErroresConfig = z.infer<typeof ZErroresConfig>;
/** Cuerpo de `POST errores/reportar`. */
export const ZReportarInput = z.strictObject({ titulo: z.string().trim().min(1).max(200).optional(), descripcion: z.string().max(20000).default(""), severidad: z.enum(["baja", "media", "alta"]).optional(), tipo: z.enum(TIPOS_ERROR).optional(), ruta: z.string().max(1000).optional(), url: z.string().max(2000).optional(), html: z.string().optional(), contexto: z.record(z.string(), z.unknown()).optional(), apporigin: z.string().max(120).optional(), adjuntos: z.number().int().nonnegative().optional(), codigo: z.string().max(200).optional(), llave: z.string().max(200).optional() });
/** Datos de un reporte. */
export type ReportarInput = z.input<typeof ZReportarInput>;
/** Cuerpo de `POST error/{id}/tomar`. */
export const ZTomarInput = z.strictObject({ agente: z.string().trim().min(1).max(120) });
/** Datos de una toma. */
export type TomarInput = z.infer<typeof ZTomarInput>;
/** Cuerpo de `POST error/{id}/avance` y `.../soltar`. */
export const ZAvanceInput = z.strictObject({ agente: z.string().trim().min(1).max(120), texto: z.string().trim().min(1).max(4000) });
/** Datos de un avance. */
export type AvanceInput = z.infer<typeof ZAvanceInput>;
/** Cuerpo de `POST errores/tomar-lote`: el agente, los tipos que mira y el tope de errores que toma. */
export const ZTomarLoteInput = z.strictObject({ agente: z.string().trim().min(1).max(120), tipos: z.array(z.enum(TIPOS_ERROR)).max(3).optional(), limite: z.number().int().positive().max(500).optional() });
/** Datos de una toma de lote. */
export type TomarLoteInput = z.infer<typeof ZTomarLoteInput>;

/** Una línea de la bitácora del agente. */
export type LineaAvance = { fh: string; agente: string; texto: string };
/** Fila de error. */
export type ErrorReporte = SelloAuditoria & { ierror: number; titulo: string; descripcion: string | null; transcripcion: string | null; severidad: string | null; tipo: TipoError; estado: EstadoError; ruta: string | null; url: string | null; html: string | null; contexto: Record<string, unknown> | null; huella: string | null; repeticiones: number; atendido_por: string | null; ftoma: Date | null; avance: LineaAvance[] | null };
/** Respuesta de un reporte: el id y el token de corta vida para adjuntar y seguirlo. */
export type ReporteCreado = { ierror: number; estado: EstadoError; token: string };
/** Resultado de un adjunto: el texto si se transcribió, el archivo si se conservó. */
export type AdjuntoResultado = { texto: string | null; archivo: ArchivoPublico | null };
/** Error completo para quien lo atiende: la fila y sus archivos con URL. */
export type DetalleError = ErrorReporte & { archivos: ArchivoPublico[] };
/** Lo que ve quien reportó: estado y bitácora (`atendido` cuando la fila ya no existe). */
export type SeguimientoError = { estado: EstadoError | "atendido"; avance: LineaAvance[] };
/** Enlaces del consumidor: quién reporta sin código y qué hacer al recibir un reporte. Todo opcional. */
export type EnlacesErrores = { reportanteConfiable?(ctx: BaseCtx): Promise<boolean> | boolean; alReportar?(error: ErrorReporte, ctx: BaseCtx): Promise<void> | void ; esAuditor?(ctx: BaseCtx): Promise<boolean> | boolean; alSolicitarSolucion?(error: ErrorReporte, ctx: BaseCtx): Promise<void> | void };

/** Fallo del server a registrar solo: método, ruta, estado HTTP y mensaje (más el origen de la app y el contexto). */
export type FalloRegistrable = { metodo: string; ruta: string; status: number; mensaje: string; apporigin?: string; detalle?: string; controller?: string | null; schema?: string | null; entrada?: unknown; stack?: string; usuario?: string | null; version?: string; nodo?: string};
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

/** Cuántas filas trae la cola como máximo (el tope de página del controller). */
export const MAX_FILAS_COLA = 1000;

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

/** Lo que el consumidor personaliza: qué app es, dónde está el repo, cómo se prueba y cómo se despliega. */
export type CtxPlantillaErrores = { app: string; repo?: string; carpeta?: string; carpetaVps?: string; urlApi?: string; urlErrores?: string; nodo?: string; version?: string; agente?: string; controllers?: { nombre: string; archivo: string; schema?: string }[]; errores: ErrorReporte[]; adjuntos?: { ierror: number; nombre: string; url: string; mime?: string }[]; commits?: { sha: string; mensaje: string; autor?: string; fecha?: string }[]; pruebas?: string; despliegue?: string };

/** Opciones del trigger por defecto (`dshTrigger`): el umbral, los tipos que mira, el comando y la carpeta. */
export type OpcionesDshTrigger = { nombre?: string; umbral?: number; tipos?: TipoError[]; comando?: string; carpeta: string; plantilla?: (ctx: CtxPlantillaErrores) => string | Promise<string>; personalizar?: (texto: string, ctx: CtxPlantillaErrores) => string | Promise<string>; agente?: string };

/** Lo que sale de lanzar un comando: el código de salida y su salida (stdout + stderr). */
export type ResultadoComando = { codigo: number; salida: string };
