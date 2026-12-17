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
export const VENTANA_POR_DEFECTO_MIN = 15;
/** El tope de registros que se leen de una entidad en una tanda. */
export const MAX_REGISTROS_TANDA = 500;
/** El servicio (en `services`) donde vive el adaptador que lanza el agente. */
export const SERVICIO_AGENTE = "agente";
/** La acción de permisos que hace falta para ejecutar los disparadores a mano. */
export const PERMISO_EJECUTAR = "disparadores.ejecutar";
/** El nombre de la tarea programada que ejecuta los disparadores. */
export const TAREA_EJECUTAR = "disparadores:ejecutar";
/** El cron por defecto de la tarea programada (cada minuto: la ventana la pone el disparador). */
export const CRON_EJECUTAR = "* * * * *";
/** Un minuto en milisegundos (la ventana de agrupación). */
export const MS_MINUTO_TANDA = 60_000;
/** La columna del nombre del disparador (la llave de la tabla del estado). */
export const COL_NOMBRE = "nombre";
/** La columna de la entidad origen. */
export const COL_ENTIDAD = "entidad";
/** La columna del último id atendido (el cursor). */
export const COL_ULTIMO_ID = "ultimo_id";
/** La columna de la fecha del último registro atendido. */
export const COL_ULTIMA_FECHA = "ultima_fecha";
/** La columna de la última entrega (la ventana se mide desde aquí). */
export const COL_ULTIMA_ENTREGA = "ultima_entrega";
/** La columna del número de entregas hechas. */
export const COL_ENTREGAS = "entregas";
/** La columna de la creación (cuándo se armó el disparador). */
export const COL_FHCRE_DISPARADOR = "fhcre";
/** La columna de creación de la entidad ORIGEN (de donde sale la fecha del último registro atendido). */
export const COL_FHCRE_ORIGEN = "fhcre";
/** El tipo de la acción «lanzar-agente». */
export const TIPO_LANZAR_AGENTE = "lanzar-agente";
/** El tipo de la acción del consumidor (una función sua). */
export const TIPO_CONSUMIDOR = "consumidor";

/** El filtro de la consulta de los registros nuevos (los operadores del query de DER: `gt`, `in`, `like`…). */
export type FiltroDisparador = Record<string, unknown>;
/** Lo que se le pide a un agente: las instrucciones y los huecos que define el consumidor (modelo, comando, cwd y tiempo máximo). */
export type LaunchAgentRequest = { instrucciones: string; modelo?: string; comando?: string; cwd?: string; tiempoMaximoMs?: number; contexto?: unknown; extras?: Record<string, unknown> };
/** Lo que devuelve el adaptador del agente. */
export type LanzarAgenteResultado = { ok: boolean; salida?: string; codigo?: number; detalle?: string };
/** El adaptador que inyecta el consumidor (DER no lanza procesos ni llama a ningún modelo). */
export type AdaptadorLanzarAgente = (peticion: LaunchAgentRequest) => Promise<LanzarAgenteResultado> | LanzarAgenteResultado;
/** La acción «lanzar-agente»: sus huecos (instrucciones, modelo, comando, cwd y tiempo máximo) los define el consumidor. */
export type LaunchAgentAction = { tipo: "lanzar-agente"; instrucciones: string; modelo?: string; comando?: string; cwd?: string; tiempoMaximoMs?: number; extras?: Record<string, unknown> };
/** La acción propia del consumidor (una función que recibe la tanda). */
export type ConsumerAction = { tipo: "consumidor"; ejecutar(lote: LoteDisparador): Promise<void> };
/** La acción de un disparador: la tool «lanzar-agente» o la función del consumidor. */
export type TriggerAction = LaunchAgentAction | ConsumerAction;
/** Lo que hace el consumidor cuando la acción termina (p. ej. borrar el registro atendido). */
export type AlResolverDisparador = (lote: LoteDisparador) => Promise<void> | void;
/** Un disparador: de qué entidad mira, con qué filtro, en qué ventana y qué hace. */
export type Disparador = { nombre: string; entidad: string; filtro?: FiltroDisparador; ventanaMin?: number; primeraInmediata?: boolean; limite?: number; incluirActuales?: boolean; accion: TriggerAction; alResolver?: AlResolverDisparador };
/** La tanda: los registros nuevos que se entregan juntos. */
export type LoteDisparador = { disparador: string; entidad: string; registros: unknown[]; ventanaMin: number; ventanaDesde: string | null; entregada: string };
/** El estado de un disparador (su cursor): hasta dónde se atendió. */
export type CursorDisparador = { nombre: string; entidad: string; ultimo_id: string | null; ultima_fecha: string | null; ultima_entrega: string | null; entregas: number; fhcre: string };
/** Los estados de la ejecución de un disparador. */
export const ESTADOS_DISPARADOR = ["entregado", "sin-nuevos", "en-espera", "error"] as const;
/** El estado `entregado`: la tanda se entregó (y el cursor avanzó). */
export const ESTADO_ENTREGADO = "entregado";
/** El estado `sin-nuevos`: no había registros nuevos. */
export const ESTADO_SIN_NUEVOS = "sin-nuevos";
/** El estado `en-espera`: hay nuevos, pero la ventana aún no se ha cumplido. */
export const ESTADO_EN_ESPERA = "en-espera";
/** El estado `error`: la acción falló (el cursor no avanza: se reintenta). */
export const ESTADO_ERROR = "error";
/** El estado de la ejecución de un disparador: `entregado`, `sin-nuevos`, `en-espera` o `error`. */
export type EstadoDisparador = (typeof ESTADOS_DISPARADOR)[number];
/** El resultado de ejecutar un disparador. */
export type ResultadoDisparador = { disparador: string; estado: EstadoDisparador; nuevos: number; detalle?: string };

/** La configuración del plugin: los disparadores y los valores por defecto de la ventana. */
export const ZDisparadoresConfig = z.strictObject({ disparadores: z.array(z.custom<Disparador>((v) => esDisparador(v))).default([]), ventanaMin: z.number().int().positive().default(VENTANA_POR_DEFECTO_MIN), primeraInmediata: z.boolean().default(true), cron: z.string().min(9).default(CRON_EJECUTAR) });
/** La configuración ya validada. */
export type DisparadoresConfig = z.infer<typeof ZDisparadoresConfig>;

/** ¿Esto es un disparador bien formado? (lo usa el Zod de la configuración). */
export function esDisparador(v: unknown): v is Disparador {
  if (!v || typeof v !== "object") return false;
  const d = v as Disparador;
  if (typeof d.nombre !== "string" || !d.nombre.length) return false;
  if (typeof d.entidad !== "string" || !d.entidad.length) return false;
  if (!d.accion || typeof d.accion !== "object") return false;
  if (d.accion.tipo === TIPO_LANZAR_AGENTE) return typeof d.accion.instrucciones === "string" && d.accion.instrucciones.length > 0;
  if (d.accion.tipo === TIPO_CONSUMIDOR) return typeof d.accion.ejecutar === "function";
  return false;
}

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): el estado de los disparadores y su ejecución. */
export const MCP_DISPARADORES: McpPluginDef = {
  entidades: true,
  acciones: ["listar", "ver", "crear", "editar", "borrar"],
  procedimientos: ["ejecutarDisparadores", "estadoDisparadores"],
  descripciones: {
    ejecutarDisparadores: "Ejecuta los disparadores: mira las entidades de origen y entrega las tandas nuevas.",
    estadoDisparadores: "El estado de cada disparador (hasta donde se atendio y cuantas entregas hizo).",
  },
};

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `LaunchAgentRequest` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type LanzarAgentePeticion = LaunchAgentRequest;
/** @deprecated Renombrado a `LaunchAgentAction` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AccionLanzarAgente = LaunchAgentAction;
/** @deprecated Renombrado a `ConsumerAction` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AccionConsumidor = ConsumerAction;
/** @deprecated Renombrado a `TriggerAction` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AccionDisparador = TriggerAction;
