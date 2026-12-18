/**
 * schemas.ts (plugin `disparadores`) — tipos, contratos Zod y TODAS las constantes: la herramienta TRANSVERSAL de
 * DISPARADORES (mirar cualquier entidad, quedarse con lo NUEVO y agruparlo en tandas).
 *
 * Qué es: un disparador mira una entidad (cualquiera: la de errores, la de tiquetes, la que sea), se queda con los
 * registros que han llegado DESDE la última tanda y los agrupa en una ventana (15 minutos por defecto) para entregar
 * todo junto a una acción. El estado (hasta dónde se atendió) vive en la tabla del plugin: sobrevive a los reinicios.
 *
 * Lo que NO hay aquí: ningún modelo, ningún comando y ninguna máquina. DER define el CONTRATO; lanzar el agente es un
 * adaptador que inyecta el consumidor (`services.agente`), con sus tiempos, sus instrucciones y su modelo.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/disparadores.md
 */
import { z } from "zod";
import type { McpPluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** La ventana de agrupación por defecto (minutos). */
export const WINDOW_POR_DEFAULT_MIN = 15
/** @deprecated Renombrado a `WINDOW_POR_DEFAULT_MIN` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const VENTANA_POR_DEFECTO_MIN = WINDOW_POR_DEFAULT_MIN;
;
/** El tope de registros que se leen de una entidad en una tanda. */
export const MAX_RECORDS_BATCH = 500
/** @deprecated Renombrado a `MAX_RECORDS_BATCH` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MAX_REGISTROS_TANDA = MAX_RECORDS_BATCH;
;
/** El servicio (en `services`) donde vive el adaptador que lanza el agente. */
export const SERVICE_AGENTE = "agente"
/** @deprecated Renombrado a `SERVICE_AGENTE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const SERVICIO_AGENTE = SERVICE_AGENTE;
;
/** La acción de permisos que hace falta para ejecutar los disparadores a mano. */
export const PERMISSION_EXECUTE = "disparadores.ejecutar"
/** @deprecated Renombrado a `PERMISSION_EXECUTE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const PERMISO_EJECUTAR = PERMISSION_EXECUTE;
;
/** El nombre de la tarea programada que ejecuta los disparadores. */
export const TASK_EXECUTE = "disparadores:ejecutar"
/** @deprecated Renombrado a `TASK_EXECUTE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const TAREA_EJECUTAR = TASK_EXECUTE;
;
/** El cron por defecto de la tarea programada (cada minuto: la ventana la pone el disparador). */
export const CRON_EXECUTE = "* * * * *"
/** @deprecated Renombrado a `CRON_EXECUTE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CRON_EJECUTAR = CRON_EXECUTE;
;
/** Un minuto en milisegundos (la ventana de agrupación). */
export const MS_MINUTE_BATCH = 60_000
/** @deprecated Renombrado a `MS_MINUTE_BATCH` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MS_MINUTO_TANDA = MS_MINUTE_BATCH;
;
/** La columna del nombre del disparador (la llave de la tabla del estado). */
export const COL_NAME = "nombre"
/** @deprecated Renombrado a `COL_NAME` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const COL_NOMBRE = COL_NAME;
;
/** La columna de la entidad origen. */
export const COL_ENTITY = "entidad"
/** @deprecated Renombrado a `COL_ENTITY` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const COL_ENTIDAD = COL_ENTITY;
;
/** La columna del último id atendido (el cursor). */
export const COL_LAST_ID = "ultimo_id"
/** @deprecated Renombrado a `COL_LAST_ID` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const COL_ULTIMO_ID = COL_LAST_ID;
;
/** La columna de la fecha del último registro atendido. */
export const COL_ULTIMA_DATE = "ultima_fecha"
/** @deprecated Renombrado a `COL_ULTIMA_DATE` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const COL_ULTIMA_FECHA = COL_ULTIMA_DATE;
;
/** La columna de la última entrega (la ventana se mide desde aquí). */
export const COL_ULTIMA_DELIVERY = "ultima_entrega"
/** @deprecated Renombrado a `COL_ULTIMA_DELIVERY` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const COL_ULTIMA_ENTREGA = COL_ULTIMA_DELIVERY;
;
/** La columna del número de entregas hechas. */
export const COL_DELIVERIES = "entregas"
/** @deprecated Renombrado a `COL_DELIVERIES` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const COL_ENTREGAS = COL_DELIVERIES;
;
/** La columna de la creación (cuándo se armó el disparador). */
export const COL_FHCRE_TRIGGER = "fhcre"
/** @deprecated Renombrado a `COL_FHCRE_TRIGGER` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const COL_FHCRE_DISPARADOR = COL_FHCRE_TRIGGER;
;
/** La columna de creación de la entidad ORIGEN (de donde sale la fecha del último registro atendido). */
export const COL_FHCRE_ORIGIN = "fhcre"
/** @deprecated Renombrado a `COL_FHCRE_ORIGIN` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const COL_FHCRE_ORIGEN = COL_FHCRE_ORIGIN;
;
/** El tipo de la acción «lanzar-agente». */
export const TIPO_LANZAR_AGENTE = "lanzar-agente";
/** El tipo de la acción del consumidor (una función sua). */
export const TIPO_CONSUMER = "consumidor"
/** @deprecated Renombrado a `TIPO_CONSUMER` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const TIPO_CONSUMIDOR = TIPO_CONSUMER;
;

/** El filtro de la consulta de los registros nuevos (los operadores del query de DER: `gt`, `in`, `like`…). */
export type FilterTrigger = Record<string, unknown>;
/** @deprecated Renombrado a `FilterTrigger` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type FiltroDisparador = FilterTrigger;

/** Lo que se le pide a un agente: las instrucciones y los huecos que define el consumidor (modelo, comando, cwd y tiempo máximo). */
export type LaunchAgentRequest = { instrucciones: string; modelo?: string; comando?: string; cwd?: string; tiempoMaximoMs?: number; contexto?: unknown; extras?: Record<string, unknown> };
/** Lo que devuelve el adaptador del agente. */
export type LanzarAgenteResult = { ok: boolean; salida?: string; codigo?: number; detalle?: string };
/** @deprecated Renombrado a `LanzarAgenteResult` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type LanzarAgenteResultado = LanzarAgenteResult;

/** El adaptador que inyecta el consumidor (DER no lanza procesos ni llama a ningún modelo). */
export type AdapterLanzarAgente = (request: LaunchAgentRequest) => Promise<LanzarAgenteResult> | LanzarAgenteResult;
/** @deprecated Renombrado a `AdapterLanzarAgente` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AdaptadorLanzarAgente = AdapterLanzarAgente;

/** La acción «lanzar-agente»: sus huecos (instrucciones, modelo, comando, cwd y tiempo máximo) los define el consumidor. */
export type LaunchAgentAction = { tipo: "lanzar-agente"; instrucciones: string; modelo?: string; comando?: string; cwd?: string; tiempoMaximoMs?: number; extras?: Record<string, unknown> };
/** La acción propia del consumidor (una función que recibe la tanda). */
export type ConsumerAction = { tipo: "consumidor"; ejecutar(lote: BatchTrigger): Promise<void> };
/** La acción de un disparador: la tool «lanzar-agente» o la función del consumidor. */
export type TriggerAction = LaunchAgentAction | ConsumerAction;
/** Lo que hace el consumidor cuando la acción termina (p. ej. borrar el registro atendido). */
export type AlResolveTrigger = (lote: BatchTrigger) => Promise<void> | void;
/** @deprecated Renombrado a `AlResolveTrigger` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AlResolverDisparador = AlResolveTrigger;

/** Un disparador: de qué entidad mira, con qué filtro, en qué ventana y qué hace. */
export type Disparador = { nombre: string; entidad: string; filtro?: FilterTrigger; ventanaMin?: number; primeraInmediata?: boolean; limite?: number; incluirActuales?: boolean; accion: TriggerAction; alResolver?: AlResolveTrigger };
/** La tanda: los registros nuevos que se entregan juntos. */
export type BatchTrigger = { disparador: string; entidad: string; registros: unknown[]; ventanaMin: number; ventanaDesde: string | null; entregada: string };
/** @deprecated Renombrado a `BatchTrigger` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type LoteDisparador = BatchTrigger;

/** El estado de un disparador (su cursor): hasta dónde se atendió. */
export type CursorTrigger = { nombre: string; entidad: string; ultimo_id: string | null; ultima_fecha: string | null; ultima_entrega: string | null; entregas: number; fhcre: string };
/** @deprecated Renombrado a `CursorTrigger` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CursorDisparador = CursorTrigger;

/** Los estados de la ejecución de un disparador. */
export const STATES_TRIGGER = ["entregado", "sin-nuevos", "en-espera", "error"] as const
/** @deprecated Renombrado a `STATES_TRIGGER` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ESTADOS_DISPARADOR = STATES_TRIGGER;
;
/** El estado `entregado`: la tanda se entregó (y el cursor avanzó). */
export const STATE_DELIVERED = "entregado"
/** @deprecated Renombrado a `STATE_DELIVERED` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ESTADO_ENTREGADO = STATE_DELIVERED;
;
/** El estado `sin-nuevos`: no había registros nuevos. */
export const STATE_WITHOUT_NEW = "sin-nuevos"
/** @deprecated Renombrado a `STATE_WITHOUT_NEW` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ESTADO_SIN_NUEVOS = STATE_WITHOUT_NEW;
;
/** El estado `en-espera`: hay nuevos, pero la ventana aún no se ha cumplido. */
export const STATE_EN_WAIT = "en-espera"
/** @deprecated Renombrado a `STATE_EN_WAIT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ESTADO_EN_ESPERA = STATE_EN_WAIT;
;
/** El estado `error`: la acción falló (el cursor no avanza: se reintenta). */
export const STATE_ERROR = "error"
/** @deprecated Renombrado a `STATE_ERROR` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ESTADO_ERROR = STATE_ERROR;
;
/** El estado de la ejecución de un disparador: `entregado`, `sin-nuevos`, `en-espera` o `error`. */
export type StateTrigger = (typeof STATES_TRIGGER)[number];
/** @deprecated Renombrado a `StateTrigger` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EstadoDisparador = StateTrigger;

/** El resultado de ejecutar un disparador. */
export type ResultTrigger = { disparador: string; estado: StateTrigger; nuevos: number; detalle?: string };
/** @deprecated Renombrado a `ResultTrigger` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ResultadoDisparador = ResultTrigger;


/** La configuración del plugin: los disparadores y los valores por defecto de la ventana. */
export const ZTriggersConfig = z.strictObject({ disparadores: z.array(z.custom<Disparador>((v) => esDisparador(v))).default([]), ventanaMin: z.number().int().positive().default(WINDOW_POR_DEFAULT_MIN), primeraInmediata: z.boolean().default(true), cron: z.string().min(9).default(CRON_EXECUTE) })
/** @deprecated Renombrado a `ZTriggersConfig` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZDisparadoresConfig = ZTriggersConfig;
;
/** La configuración ya validada. */
export type TriggersConfig = z.infer<typeof ZTriggersConfig>;
/** @deprecated Renombrado a `TriggersConfig` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type DisparadoresConfig = TriggersConfig;


/** ¿Esto es un disparador bien formado? (lo usa el Zod de la configuración). */
export function esDisparador(v: unknown): v is Disparador {
  if (!v || typeof v !== "object") return false;
  const d = v as Disparador;
  if (typeof d.nombre !== "string" || !d.nombre.length) return false;
  if (typeof d.entidad !== "string" || !d.entidad.length) return false;
  if (!d.accion || typeof d.accion !== "object") return false;
  if (d.accion.tipo === TIPO_LANZAR_AGENTE) return typeof d.accion.instrucciones === "string" && d.accion.instrucciones.length > 0;
  if (d.accion.tipo === TIPO_CONSUMER) return typeof d.accion.ejecutar === "function";
  return false;
}

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): el estado de los disparadores y su ejecución. */
export const MCP_TRIGGERS: McpPluginDef = {
  entidades: true,
  acciones: ["listar", "ver", "crear", "editar", "borrar"],
  procedimientos: ["ejecutarDisparadores", "estadoDisparadores"],
  descripciones: {
    ejecutarDisparadores: "Ejecuta los disparadores: mira las entidades de origen y entrega las tandas nuevas.",
    estadoDisparadores: "El estado de cada disparador (hasta donde se atendio y cuantas entregas hizo).",
  },
}
/** @deprecated Renombrado a `MCP_TRIGGERS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_DISPARADORES = MCP_TRIGGERS;
;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `LaunchAgentRequest` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type LanzarAgenteRequest = LaunchAgentRequest;
/** @deprecated Renombrado a `LanzarAgenteRequest` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type LanzarAgentePeticion = LanzarAgenteRequest;

/** @deprecated Renombrado a `LaunchAgentAction` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ActionLanzarAgente = LaunchAgentAction;
/** @deprecated Renombrado a `ActionLanzarAgente` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AccionLanzarAgente = ActionLanzarAgente;

/** @deprecated Renombrado a `ConsumerAction` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ActionConsumer = ConsumerAction;
/** @deprecated Renombrado a `ActionConsumer` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AccionConsumidor = ActionConsumer;

/** @deprecated Renombrado a `TriggerAction` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ActionTrigger = TriggerAction;
/** @deprecated Renombrado a `ActionTrigger` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AccionDisparador = ActionTrigger;

