/**
 * Tipos, Zod y constantes del plugin de tiquetes (tks): EL tiquete transversal de DER. Un solo concepto para el trabajo
 * que resuelve una persona y para el trabajo que pide un negocio:
 *
 *   - el TABLERO: columnas (`estado`), pendientes (`jtodo`), a quien se asigna (`jasignados`, `iusuarioAsignado`) y la
 *     regla de cierre (`bfinalizado`, `cfg.estadosCierran`);
 *   - el TIQUETE DE NEGOCIO: el `tipo` del catalogo (pedido, entrega, reserva, solicitud...) y sus campos propios
 *     (`datos`), declarados por empresa SIN tocar codigo (`ops_tks_tipos`).
 *
 * Los estados son texto libre (MAYUSCULAS snake_case por defecto) y el catalogo de cada tipo puede declarar los suyos;
 * las reglas de cierre, las transiciones y el tipo por defecto son CONFIGURACION (`cfg`), no codigo.
 *
 * Aqui viven los TIPOS (uno por linea), el ZOD y las CONSTANTES (los estados, las transiciones, el criterio de
 * clasificacion, la configuracion por defecto y el SQL de las columnas virtuales). La LOGICA esta en `fns/` y el
 * cableado, en `server.ts`.
 *
 *   ops_tks_flujos   (iempresa, flujo, nombre, descripcion, pasos, bactivo, fhcre, fhact)
 *   ops_tks_tipos    (iempresa, tipo, nombre, descripcion, estados, cierran, campos, bactivo, fhcre, fhact)
 *   ops_tks          (id, iempresa, tipo, estado, flujo, paso, fhsla, titulo, contenido, jtodo, datos, prioridad, fcha, fchaFin, bfinalizado, fhcre, fhact, bactivo, iusuario, iusuarioAsignado, jasignados, ichat, iexterno)
 *   ops_tks_eventos  (id, iempresa, itk, clase, estadoAnterior, estado, iusuario, texto, datos, adjuntos, fhcre)
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md
 */
import { z } from "zod";

import type { RowAuthor, RowCompany, RowEvent, RowDates, RowId, McpPluginDef, TableRename, ZodOf } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { Assigned, Pendientes } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";
import { ZAssigned, ZPending } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";

/** Columnas del tablero por defecto (los estados los configura el consumidor: no son datos, son la vista). */
export const STATES_TK = ["POR_HACER", "ASIGNADO", "EN_PROCESO", "EN_ESPERA", "LISTO", "ENTREGADO", "FINALIZADO", "CANCELADO", "EN_REVISION"] as const
/** @deprecated Renombrado a `STATES_TK` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ESTADOS_TK = STATES_TK;
;

/** Estados que cierran un tk por defecto (configurables con `cfg.estadosCierran`). */
export const STATES_CLOSING_TK = ["FINALIZADO", "ENTREGADO", "CERRADO", "CANCELADO"] as const
/** @deprecated Renombrado a `STATES_CLOSING_TK` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ESTADOS_CIERRE_TK = STATES_CLOSING_TK;
;

/** Prioridades del tiquete. */
export const PRIORITIES_TK = ["BAJA", "MEDIA", "ALTA", "URGENTE"] as const
/** @deprecated Renombrado a `PRIORITIES_TK` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const PRIORIDADES_TK = PRIORITIES_TK;
;

/** Tipo por defecto: el tiquete que no es de un catalogo de negocio (el del tablero). */
export const TIPO_TK_POR_DEFAULT = "GENERAL"
/** @deprecated Renombrado a `TIPO_TK_POR_DEFAULT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const TIPO_TK_POR_DEFECTO = TIPO_TK_POR_DEFAULT;
;

/** Tipos de campo que un catalogo puede declarar en `datos`. */
export const TIPOS_FIELD_TK = ["texto", "numero", "booleano", "fecha", "fechaHora", "lista", "json"] as const
/** @deprecated Renombrado a `TIPOS_FIELD_TK` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const TIPOS_CAMPO_TK = TIPOS_FIELD_TK;
;

/** Transiciones permitidas del estado: la maquina de estados por defecto (configurable con `cfg.transiciones`). */
export const TRANSITIONS_TK: Record<string, readonly string[]> = {
  POR_HACER: ["ASIGNADO", "EN_PROCESO", "EN_ESPERA", "CANCELADO"],
  ASIGNADO: ["EN_PROCESO", "EN_ESPERA", "CANCELADO"],
  EN_PROCESO: ["EN_ESPERA", "LISTO", "EN_REVISION", "CANCELADO"],
  EN_ESPERA: ["EN_PROCESO", "LISTO", "CANCELADO"],
  LISTO: ["ENTREGADO", "FINALIZADO", "EN_PROCESO"],
  EN_REVISION: ["EN_PROCESO", "FINALIZADO"],
  ENTREGADO: ["FINALIZADO"],
  FINALIZADO: [],
  CERRADO: [],
  CANCELADO: [],
}
/** @deprecated Renombrado a `TRANSITIONS_TK` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const TRANSICIONES_TK = TRANSITIONS_TK;
;

/** Empresa global (sin empresa): en el catalogo de tipos, la fila global. */
export const COMPANY_GLOBAL_TK = "*"
/** @deprecated Renombrado a `COMPANY_GLOBAL_TK` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const EMPRESA_GLOBAL_TK = COMPANY_GLOBAL_TK;
;

/** Un minuto en milisegundos (el SLA de un paso se declara en minutos). */
export const MS_MINUTE_TK = 60_000
/** @deprecated Renombrado a `MS_MINUTE_TK` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MS_MINUTO_TK = MS_MINUTE_TK;
;

/** Las clases de evento del historial de un tiquete (el tipo de la transicion que se annota). */
export const CLASSES_EVENT_TK = ["creado", "asignado", "adoptado", "estado", "comentario", "actualizado", "archivado"] as const
/** @deprecated Renombrado a `CLASSES_EVENT_TK` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CLASES_EVENTO_TK = CLASSES_EVENT_TK;
;

/** Clase de un evento del historial. */
export type ClassEventTk = (typeof CLASSES_EVENT_TK)[number];
/** @deprecated Renombrado a `ClassEventTk` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ClaseEventoTk = ClassEventTk;


/** El criterio de la clasificacion, en orden; la ruta de clasificacion lo devuelve para que el bot pueda explicarlo. */
export const RULES_CLASSIFICATION: readonly string[] = [
  "(1) Telemetria con HTTP >= 500 o traza: ERROR del sistema.",
  "(2) Fallo tecnico sobre un sujeto del sistema (app, web, formulario, login, bot, pantalla): ERROR del sistema.",
  "(3) Fallo sobre un sujeto del negocio (pedido, entrega, reserva, plato, producto): TIQUETE (lo resuelve un humano).",
  "(4) Peticion de negocio o de atencion (quiero, necesito, reservar, comprar, cotizar): TIQUETE.",
  "(5) Sin senales concluyentes: TIQUETE por defecto (un humano lo revisa y, si es del sistema, lo escala).",
]
/** @deprecated Renombrado a `RULES_CLASSIFICATION` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const REGLAS_CLASIFICACION = RULES_CLASSIFICATION;
;

/** Tipo de tk (texto: el catalogo de la empresa decide cuales existen). */
export type TipoTk = string;

/** Estado de un tk (texto libre; el catalogo y la config declaran los admitidos). */
export type StateTk = string;
/** @deprecated Renombrado a `StateTk` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EstadoTk = StateTk;


/** Prioridad de un tk. */
export type PriorityTk = string;
/** @deprecated Renombrado a `PriorityTk` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PrioridadTk = PriorityTk;


/** Tipo de un campo declarado en `datos`. */
export type TipoFieldTk = (typeof TIPOS_FIELD_TK)[number];
/** @deprecated Renombrado a `TipoFieldTk` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type TipoCampoTk = TipoFieldTk;


/** Un paso de un flujo: su clave (la compara la maquina de estados), su etiqueta, su SLA en minutos, a quien se asigna al entrar y los pasos a los que puede saltar. */
export type StepFlujo = z.infer<typeof ZStepFlujo>;
/** @deprecated Renombrado a `StepFlujo` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PasoFlujo = StepFlujo;


/** Un flujo declarado por la app: los pasos, en orden (el primero es el inicio y el ultimo el fin). */
export type FlujoRow = RowDates & RowCompany & { flujo: string; nombre: string; descripcion: string | null; pasos: StepFlujo[] | null; bactivo: boolean };
/** @deprecated Renombrado a `FlujoRow` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type FlujoFila = FlujoRow;


/** Alta o cambio de un flujo (declarativo: sin codigo). `flujo` viaja en la ruta, no en el cuerpo. */
export type FlujoInput = { nombre: string; descripcion?: string | null; pasos: StepFlujo[]; bactivo?: boolean };

/** Un flujo declarado en la configuracion: la empresa y el flujo viajan en el JSON. */
export type FlujoConfigured = FlujoInput & RowCompany & { flujo: string };
/** @deprecated Renombrado a `FlujoConfigured` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type FlujoConfigurado = FlujoConfigured;



/** Un campo propio del tipo (lo que el tk guarda en `datos`): clave, rotulo, tipo, si es obligatorio y sus opciones. */
export type FieldTk = z.infer<typeof ZFieldTk>;
/** @deprecated Renombrado a `FieldTk` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type CampoTk = FieldTk;


/** Fila del catalogo de tipos de UNA empresa. */
export type TipoTkRow = RowDates & RowCompany & { tipo: TipoTk; nombre: string; descripcion: string | null; estados: StateTk[] | null; cierran: StateTk[] | null; campos: FieldTk[] | null; bactivo: boolean };
/** @deprecated Renombrado a `TipoTkRow` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type TipoTkFila = TipoTkRow;


/** Un tiquete: la entidad transversal (el tablero y el trabajo de negocio son el mismo registro). `flujo` + `paso` son la maquina de estados (el flujo que lo define y el paso en el que esta). */
export type Tk = RowId & RowDates & { iempresa: string | null; tipo: TipoTk; estado: StateTk; flujo: string | null; paso: string | null; fhsla: string | null; titulo: string | null; contenido: string | null; jtodo: Pendientes | null; datos: unknown; prioridad: PriorityTk; fcha: string | null; fchaFin: string | null; bfinalizado: boolean; bactivo: boolean; iusuario: string | null; iusuarioAsignado: string | null; jasignados: Assigned | null; ichat: string | null; iexterno: string | null; qtotalmensajes: number | null; qcalificacion: number | null };

/** Un evento del historial de un tk (tambien es el comentario: `clase` = `comentario`). */
export type EventTk = RowEvent<StateTk> & RowCompany & { itk: string; iusuario: string | null; texto: string | null; adjuntos: string[] | null };
/** @deprecated Renombrado a `EventTk` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EventoTk = EventTk;


/** Un evento del historial que se va a anotar (el server le pone el id y la fecha). */
export type EventNewTk = { iempresa: string | null; itk: string; clase: string; estadoAnterior?: string | null; estado?: string | null; iusuario?: string | null; texto?: string | null; datos?: unknown; adjuntos?: string[] | null };
/** @deprecated Renombrado a `EventNewTk` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EventoNuevoTk = EventNewTk;


/** Detalle: el tk y su historial completo, en orden de llegada. */
export type DetailTk = { tk: Tk; eventos: EventTk[] };
/** @deprecated Renombrado a `DetailTk` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type DetalleTk = DetailTk;


/** Datos para crear un tk. `datos` se valida contra los campos del tipo (catalogo de la empresa). `flujo` + `paso` son la maquina de estados. */
export type TkInput = { tipo?: TipoTk; titulo?: string | null; contenido?: string | null; jtodo?: Pendientes | null; datos?: unknown; estado?: StateTk; flujo?: string | null; paso?: string | null; prioridad?: PriorityTk; fcha?: string | null; fchaFin?: string | null; iusuarioAsignado?: string | null; jasignados?: Assigned | null; ichat?: string | null; iexterno?: string | null};

/** Cambios sobre los datos editables de un tk (el tipo NO cambia; el estado y el paso van por su propia ruta). */
export type TkChange = { titulo?: string | null; contenido?: string | null; jtodo?: Pendientes | null; datos?: unknown; prioridad?: PriorityTk; fcha?: string | null; fchaFin?: string | null; iusuarioAsignado?: string | null; jasignados?: Assigned | null};
/** @deprecated Renombrado a `TkChange` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type TkCambio = TkChange;


/** Filtros de la lista (todos opcionales). `asignado` = `mi` o el id de un usuario; `sinAsignar` = sin responsable; `vencidos` = los que pasaron su SLA. */
export type ListFilters = { estado?: StateTk; tipo?: TipoTk; flujo?: string; paso?: string; prioridad?: PriorityTk; asignado?: string; sinAsignar?: boolean; vencidos?: boolean; desde?: string | null; hasta?: string | null; q?: string; incluirArchivados?: boolean; page?: number; pageSize?: number};
/** @deprecated Renombrado a `ListFilters` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ListaFiltros = ListFilters;


/** Pagina de tks (el total es de lo que cumple los filtros, no de la pagina). */
export type PageTks = { tks: Tk[]; total: number; page: number; pageSize: number };
/** @deprecated Renombrado a `PageTks` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PaginaTks = PageTks;


/** Asignacion de un tk a un usuario. */
export type AssignInput = { iusuarioAsignado: string; nota?: string | null};
/** @deprecated Renombrado a `AssignInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AsignarInput = AssignInput;


/** Cambio de estado (con comentario opcional que queda en el historial). */
export type StateInput = { estado: StateTk; comentario?: string | null};
/** @deprecated Renombrado a `StateInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EstadoInput = StateInput;


/** Transicion de un tiquete por su flujo: el paso destino, la nota y los adjuntos (quedan en el historial). */
export type TransitionInput = { paso: string; comentario?: string | null; adjuntos?: string[]};

/** Un tiquete que paso su SLA: el paso, cuando vencia y quien lo tiene. */
export type ExpiredTk = { id: string; titulo: string | null; flujo: string | null; paso: string | null; fhsla: string; iusuarioAsignado: string | null };
/** @deprecated Renombrado a `ExpiredTk` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VencidoTk = ExpiredTk;


/** Comentario (queda en el historial del tk), con los adjuntos que lo acompanan. */
export type CommentInput = { texto: string; adjuntos?: string[] };
/** @deprecated Renombrado a `CommentInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ComentarInput = CommentInput;


/** Cambio de estado pedido desde una conversacion: el tk debe pertenecer a ese `ichat`. */
export type StateChatInput = RowId & { ichat: string; estado: StateTk; comentario?: string | null};
/** @deprecated Renombrado a `StateChatInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EstadoChatInput = StateChatInput;


/** Tks de una conversacion (lo que el bot consulta). */
export type ChatTks = { ichat: string; tks: Tk[] };

/** Contexto que el bot puede aportar a la clasificacion (telemetria de la app): HTTP 5xx o una traza son error del sistema. */
export type ClassificationContext = z.infer<typeof ZClassificationContext>;

/** Veredicto determinista: `tiquete` = lo resuelve un humano; `error` = fallo del sistema (cola de errores). */
export type ClassificationVerdict = { destino: "tiquete" | "error"; motivo: string; senales: string[]; reglas: string[] };

/** Datos para clasificar un reporte del cliente y (por defecto) crear lo que corresponda. */
export type ClassifyInput = { texto: string; ichat?: string | null; tipo?: TipoTk | null; titulo?: string | null; contexto?: ClassificationContext; crear?: boolean};
/** @deprecated Renombrado a `ClassifyInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ClasificarInput = ClassifyInput;


/** Resultado de clasificar: el veredicto y lo que se creo (un tk o un reporte en la cola de errores). */
export type Classification = ClassificationVerdict & { tk: Tk | null; ierror: number | null };

/** Sesion resuelta por el consumidor: quien actua y en que empresa (el aislamiento, si lo hay, es por `iempresa`). */
export type ContextTks = RowCompany & RowAuthor & { rol?: string};
/** @deprecated Renombrado a `ContextTks` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ContextoTks = ContextTks;


/** Servicios opcionales del consumidor: `contexto` resuelve la sesion HTTP; `alEvento` avisa cada cambio. */
export type TksServices = { contexto?: ((req: Request, session: { id?: string } | null | undefined) => Promise<ContextTks> | ContextTks); alEvento?: ((evento: EventTk, tk: Tk) => Promise<void> | void)};
/** @deprecated Renombrado a `TksServices` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type TksServicios = TksServices;


/** Alta o cambio de un tipo del catalogo (declarativo: sin codigo). `tipo` viaja en la ruta, no en el cuerpo. */
export type TipoTkInput = { nombre: string; descripcion?: string | null; estados?: StateTk[]; cierran?: StateTk[]; campos?: FieldTk[]; bactivo?: boolean};

/** Un tipo declarado en la configuracion: la empresa y el tipo viajan en el JSON. */
export type TipoConfiguredTk = TipoTkInput & RowCompany & { tipo: string };
/** @deprecated Renombrado a `TipoConfiguredTk` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type TipoConfiguradoTk = TipoConfiguredTk;


/** Configuracion del plugin: las reglas del tablero (columnas, cierre, transiciones), el catalogo de tipos y los flujos. */
export type TksConfig = { estados?: string[]; estadosCierran?: string[]; transiciones?: Record<string, string[]>; permitirFinalizadoManual?: boolean; tipoPorDefecto?: string; prioridadPorDefecto?: string; tipos?: TipoConfiguredTk[]; flujos?: FlujoConfigured[]; registrarEnErrores?: boolean};

/** Verbos de servidor del plugin armado (sin HTTP: las mismas funciones que usan los handlers). */
export type VerbsTks = { crearTk(iempresa: string, iusuario: string, input: TkInput): Promise<Tk>; listarTks(iempresa: string, filters?: ListFilters): Promise<PageTks>; detalleTk(iempresa: string, id: string): Promise<DetailTk>; cambiarTk(iempresa: string, id: string, change: TkChange): Promise<Tk>; archivarTk(iempresa: string, id: string): Promise<Tk>; asignarTk(iempresa: string, id: string, input: AssignInput): Promise<Tk>; adoptarTk(iempresa: string, iusuario: string, id: string): Promise<Tk>; cambiarEstadoTk(iempresa: string, iusuario: string, id: string, input: StateInput): Promise<Tk>; comentarTk(iempresa: string, iusuario: string, id: string, input: CommentInput): Promise<EventTk>; catalogoTk(iempresa: string): Promise<TipoTkRow[]>; definirTipoTk(iempresa: string, tipo: string, input: TipoTkInput): Promise<TipoTkRow>; flujosTk(iempresa: string): Promise<FlujoRow[]>; definirFlujoTk(iempresa: string, flujo: string, input: FlujoInput): Promise<FlujoRow>; transicionarTk(iempresa: string, iusuario: string, id: string, input: TransitionInput): Promise<Tk>; vencidosTk(iempresa: string): Promise<ExpiredTk[]>; tksDeChat(iempresa: string, ichat: string): Promise<Tk[]>; stateFromChat(iempresa: string, iusuario: string, input: StateChatInput): Promise<Tk>; clasificarTk(iempresa: string, iusuario: string, input: ClassifyInput): Promise<Classification> };
/** @deprecated Renombrado a `VerbsTks` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VerbosTks = VerbsTks;


/** Consulta de filas que pide la logica del tablero (la resuelve el controller del server). */
export type QueryTks = { where: Record<string, unknown>; select?: string[]; orderBy?: string[] | string; page?: number; pageSize?: number };
/** @deprecated Renombrado a `QueryTks` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ConsultaTks = QueryTks;


/** El reporte que entra en la cola de errores (la cola la lleva otro plugin: el server la cablea). */
export type ReportErrorTk = { titulo: string; descripcion: string; ruta: string | null; contexto: unknown };
/** @deprecated Renombrado a `ReportErrorTk` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ReporteErrorTk = ReportErrorTk;


/** La fuente de datos de la logica del tablero: la implementa el server con sus controllers (la logica no sabe de SQL). */
export type SourceTks = { ahora(): string; consultarTks(consulta: QueryTks): Promise<Tk[]>; leerTque(llave: { id: string }): Promise<Tk | null>; crearTque(fila: Partial<Tk>): Promise<Tk>; actualizarTque(llave: { id: string }, changes: Partial<Tk>): Promise<Tk>; consultarTipos(consulta: QueryTks): Promise<TipoTkRow[]>; leerTipo(llave: { iempresa: string; tipo: string }): Promise<TipoTkRow | null>; guardarTipo(llave: { iempresa: string; tipo: string }, fila: Partial<TipoTkRow>): Promise<TipoTkRow>; consultarFlujos(consulta: QueryTks): Promise<FlujoRow[]>; leerFlujo(llave: { iempresa: string; flujo: string }): Promise<FlujoRow | null>; guardarFlujo(llave: { iempresa: string; flujo: string }, fila: Partial<FlujoRow>): Promise<FlujoRow>; consultarEventos(consulta: QueryTks): Promise<EventTk[]>; crearEvento(evento: EventNewTk): Promise<EventTk>; catalogoExiste(): Promise<boolean>; registrarError(report: ReportErrorTk): Promise<number | null> };
/** @deprecated Renombrado a `SourceTks` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type FuenteTks = SourceTks;


/** Configuracion por defecto si el consumidor no declaro otra. */
export const CFG_DEFAULT_TK: TksConfig = { estados: [...STATES_TK], estadosCierran: [...STATES_CLOSING_TK], transiciones: {}, permitirFinalizadoManual: true, tipoPorDefecto: TIPO_TK_POR_DEFAULT, prioridadPorDefecto: "MEDIA", tipos: [], flujos: [], registrarEnErrores: true }
/** @deprecated Renombrado a `CFG_DEFAULT_TK` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const CFG_DEFECTO_TK = CFG_DEFAULT_TK;
;

/** El estado de un reporte viejo (el plugin eliminado), al estado del tablero. */
export const STATE_REPORT_OLD: Record<string, string> = { pendiente: "POR_HACER", en_proceso: "EN_PROCESO", aplicada: "FINALIZADO", descartada: "CANCELADO" }
/** @deprecated Renombrado a `STATE_REPORT_OLD` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ESTADO_REPORTE_VIEJO = STATE_REPORT_OLD;
;

/** Las tablas viejas del plugin de reportes (eliminado): sus filas son tiquetes (PQRS) y sus datos se copian aqui. */
export const TABLES_REPORTS_OLD = ["ops_reportes", "reportes_reportes"] as const
/** @deprecated Renombrado a `TABLES_REPORTS_OLD` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const TABLAS_REPORTES_VIEJAS = TABLES_REPORTS_OLD;
;

/** Lo que el plugin publica por MCP: sus entidades (con su CRUD) y sus procedimientos (los del tablero y los de los flujos). */
export const MCP_TKS: McpPluginDef = {
  entidades: ["tks", "tipos", "flujos", "eventos"],
  acciones: ["listar", "ver", "crear", "editar", "borrar"],
  procedimientos: ["mis", "catalogo", "tipo", "flujos", "flujo", "historial", "asignacion", "adopcion", "estado", "transicion", "comentario", "chat", "clasificar", "vencidos"],
  descripciones: {
    mis: "Los tks que la sesion puede ver (creador, asignados por usuario, rol o grupo).",
    catalogo: "Los tipos de la empresa con sus estados y sus campos (lo declarativo).",
    tipo: "El tipo de un tiquete con su ficha y sus estados.",
    flujos: "Los flujos de la empresa (los pasos de cada uno).",
    flujo: "El flujo de un tipo de tiquete, con sus pasos y sus transiciones.",
    historial: "Los eventos del tiquete (alta, asignacion, estado, comentario y baja), en orden de llegada.",
    asignacion: "Le pone responsable y lo pasa a `ASIGNADO` si estaba en `POR_HACER`.",
    adopcion: "El usuario de la sesion toma el tiquete (sin responsable o ya suyo).",
    estado: "El estado del tiquete y su paso actual en el flujo.",
    transicion: "Avanza el tiquete al paso siguiente de su flujo (la valida el flujo).",
    comentario: "Agrega un comentario al historial del tiquete.",
    chat: "Los tks de esa conversacion, el mas reciente primero.",
    clasificar: "Decide TIQUETE o ERROR del sistema y crea lo que corresponda.",
    vencidos: "Los tiquetes que han pasado el SLA de su paso.",
  },
};

/** Zod de un campo del catalogo. */
export const ZFieldTk = z.strictObject({ clave: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]*$/, "La clave del campo debe empezar por letra y usar letras, numeros o _").max(60), etiqueta: z.string().trim().min(1).max(120), tipo: z.enum(TIPOS_FIELD_TK), requerido: z.boolean().default(false), opciones: z.array(z.string().max(120)).max(100).optional(), defecto: z.unknown().optional(), ayuda: z.string().max(500).optional() })
/** @deprecated Renombrado a `ZFieldTk` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZCampoTk = ZFieldTk;
;

/** Zod del alta o cambio de un tipo del catalogo. */
const ZTipoCatalogBase = z.strictObject({ nombre: z.string().trim().min(1).max(160), descripcion: z.string().max(2000).nullish(), estados: z.array(z.string().min(1).max(40)).min(1).optional(), cierran: z.array(z.string().min(1).max(40)).optional(), campos: z.array(ZFieldTk).max(60).optional(), bactivo: z.boolean().optional() });

/** Zod del alta o cambio de un tipo del catalogo. */
export const ZTipoCatalogTk: ZodOf<TipoTkInput> = ZTipoCatalogBase
/** @deprecated Renombrado a `ZTipoCatalogTk` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZTipoCatalogoTk = ZTipoCatalogTk;
;

/** Zod de un tipo declarado en la configuracion (incluye la empresa y el tipo). */
export const ZTipoConfiguredTk = ZTipoCatalogBase.extend({ iempresa: z.string().min(1).max(40), tipo: z.string().trim().min(1).max(40) })
/** @deprecated Renombrado a `ZTipoConfiguredTk` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZTipoConfiguradoTk = ZTipoConfiguredTk;
;

/** Zod de un paso de un flujo. */
export const ZStepFlujo = z.strictObject({ clave: z.string().trim().min(1).max(40), etiqueta: z.string().trim().min(1).max(120), slaMin: z.number().int().positive().max(100000).optional(), asignacion: z.string().trim().min(1).max(120).optional(), siguientes: z.array(z.string().trim().min(1).max(40)).max(20).optional(), final: z.boolean().optional() })
/** @deprecated Renombrado a `ZStepFlujo` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZPasoFlujo = ZStepFlujo;
;

/** Zod del alta o cambio de un flujo (sus pasos, en orden: el primero es el inicio y el ultimo el fin). */
const ZFlujoCatalogBase = z.strictObject({ nombre: z.string().trim().min(1).max(160), descripcion: z.string().max(2000).nullish(), pasos: z.array(ZStepFlujo).min(2).max(50), bactivo: z.boolean().optional() });

/** Zod del alta o cambio de un flujo (sus pasos, en orden: el primero es el inicio y el ultimo el fin). */
export const ZFlujoCatalogTk: ZodOf<FlujoInput> = ZFlujoCatalogBase
/** @deprecated Renombrado a `ZFlujoCatalogTk` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZFlujoCatalogoTk = ZFlujoCatalogTk;
;

/** Zod de un flujo declarado en la configuracion (incluye la empresa y el flujo). */
export const ZFlujoConfiguredTk = ZFlujoCatalogBase.extend({ iempresa: z.string().min(1).max(40), flujo: z.string().trim().min(1).max(40) })
/** @deprecated Renombrado a `ZFlujoConfiguredTk` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZFlujoConfiguradoTk = ZFlujoConfiguredTk;
;

/** Zod de la configuracion del plugin. */
export const ZTksConfig = z.strictObject({ estados: z.array(z.string().min(1).max(40)).default([...STATES_TK]), estadosCierran: z.array(z.string().min(1).max(40)).default([...STATES_CLOSING_TK]), transiciones: z.record(z.string(), z.array(z.string().min(1).max(40))).default({}), permitirFinalizadoManual: z.boolean().default(true), tipoPorDefecto: z.string().trim().min(1).max(40).default(TIPO_TK_POR_DEFAULT), prioridadPorDefecto: z.string().trim().min(1).max(40).default("MEDIA"), tipos: z.array(ZTipoConfiguredTk).default([]), flujos: z.array(ZFlujoConfiguredTk).default([]), registrarEnErrores: z.boolean().default(true) });

/** Zod del alta de un tk. */
export const ZTkInput: ZodOf<TkInput> = z.strictObject({ tipo: z.string().trim().min(1).max(40).optional(), titulo: z.string().max(300).nullish(), contenido: z.string().max(200000).nullish(), jtodo: z.array(ZPending).nullable().optional(), datos: z.unknown().optional(), estado: z.string().min(1).max(40).optional(), flujo: z.string().trim().min(1).max(40).nullish(), paso: z.string().trim().min(1).max(40).nullish(), prioridad: z.string().min(1).max(40).optional(), fcha: z.string().max(40).nullish(), fchaFin: z.string().max(40).nullish(), iusuarioAsignado: z.string().max(120).nullish(), jasignados: ZAssigned.nullable().optional(), ichat: z.string().max(40).nullish(), iexterno: z.string().max(200).nullish() });

/** Zod de los cambios de un tk. */
export const ZTkChange: ZodOf<TkChange> = z.strictObject({ titulo: z.string().max(300).nullish(), contenido: z.string().max(200000).nullish(), jtodo: z.array(ZPending).nullable().optional(), datos: z.unknown().optional(), prioridad: z.string().min(1).max(40).optional(), fcha: z.string().max(40).nullish(), fchaFin: z.string().max(40).nullish(), iusuarioAsignado: z.string().max(120).nullish(), jasignados: ZAssigned.nullable().optional() })
/** @deprecated Renombrado a `ZTkChange` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZTkCambio = ZTkChange;
;

/** Zod de la asignacion. */
export const ZAssign: ZodOf<AssignInput> = z.strictObject({ iusuarioAsignado: z.string().trim().min(1).max(120), nota: z.string().max(2000).nullish() })
/** @deprecated Renombrado a `ZAssign` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZAsignar = ZAssign;
;

/** Zod del cambio de estado. */
export const ZState: ZodOf<StateInput> = z.strictObject({ estado: z.string().trim().min(1).max(40), comentario: z.string().max(4000).nullish() })
/** @deprecated Renombrado a `ZState` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZEstado = ZState;
;

/** Zod del comentario. */
/** Zod de la transicion de un tiquete por su flujo (el paso destino, la nota y los adjuntos). */
export const ZTransition: ZodOf<TransitionInput> = z.strictObject({ paso: z.string().trim().min(1).max(40), comentario: z.string().max(4000).nullish(), adjuntos: z.array(z.string().trim().min(1).max(200)).max(20).optional() });

/** Zod del comentario (con los adjuntos que lo acompanan). */
export const ZComment: ZodOf<CommentInput> = z.strictObject({ texto: z.string().trim().min(1).max(8000), adjuntos: z.array(z.string().trim().min(1).max(200)).max(20).optional() })
/** @deprecated Renombrado a `ZComment` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZComentar = ZComment;
;

/** Zod del cambio de estado desde una conversacion. */
export const ZStateChat: ZodOf<StateChatInput> = z.strictObject({ id: z.string().min(1).max(40), ichat: z.string().min(1).max(40), estado: z.string().trim().min(1).max(40), comentario: z.string().max(4000).nullish() })
/** @deprecated Renombrado a `ZStateChat` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZEstadoChat = ZStateChat;
;

/** Zod del contexto de clasificacion (telemetria de la app). */
export const ZClassificationContext = z.strictObject({ codigoHttp: z.number().int().min(100).max(599).optional(), traza: z.string().max(20000).optional(), ruta: z.string().max(1000).optional(), pantalla: z.string().max(200).optional() });

/** Zod de la clasificacion de un reporte. */
export const ZClassify: ZodOf<ClassifyInput> = z.strictObject({ texto: z.string().trim().min(1).max(20000), ichat: z.string().max(40).nullish(), tipo: z.string().max(40).nullish(), titulo: z.string().max(200).nullish(), contexto: ZClassificationContext.optional(), crear: z.boolean().optional() })
/** @deprecated Renombrado a `ZClassify` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZClasificar = ZClassify;
;

/** Los renombres de las tablas de este plugin (los nombres viejos): los aplica el router al sembrar (idempotentes). */
export const RENAMES_TKS: readonly TableRename[] = [
  { de: "reportes_reportes", a: "ops_reportes" },
]
/** @deprecated Renombrado a `RENAMES_TKS` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const RENOMBRES_TKS = RENAMES_TKS;
;

/** Los estados del tiquete viejo (minusculas) al estado del tablero (MAYUSCULAS). */
export const STATES_TK_OLD: Record<string, string> = {
  nuevo: "POR_HACER",
  asignado: "ASIGNADO",
  en_proceso: "EN_PROCESO",
  esperando: "EN_ESPERA",
  listo: "LISTO",
  entregado: "ENTREGADO",
  cerrado: "FINALIZADO",
  cancelado: "CANCELADO",
}
/** @deprecated Renombrado a `STATES_TK_OLD` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ESTADOS_TK_VIEJOS = STATES_TK_OLD;
;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `TransitionInput` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type TransicionInput = TransitionInput;
/** @deprecated Renombrado a `ClassificationContext` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ContextClassification = ClassificationContext;
/** @deprecated Renombrado a `ContextClassification` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ContextoClasificacion = ContextClassification;

/** @deprecated Renombrado a `ClassificationVerdict` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VerdictClassification = ClassificationVerdict;
/** @deprecated Renombrado a `VerdictClassification` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VeredictoClasificacion = VerdictClassification;

/** @deprecated Renombrado a `Classification` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Clasificacion = Classification;
/** @deprecated Renombrado a `ZTransition` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZTransicion = ZTransition;
/** @deprecated Renombrado a `ZClassificationContext` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZContextClassification = ZClassificationContext
/** @deprecated Renombrado a `ZContextClassification` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZContextoClasificacion = ZContextClassification;
;
