/**
 * Tipos y Zod del plugin de tiquetes (tks): EL tiquete transversal de DER. Un solo concepto para el trabajo que
 * resuelve una persona y para el trabajo que pide un negocio:
 *
 *   - el TABLERO: columnas (`estado`), pendientes (`jtodo`), a quien se asigna (`jasignados`, `iusuarioAsignado`) y la
 *     regla de cierre (`bfinalizado`, `cfg.estadosCierran`);
 *   - el TIQUETE DE NEGOCIO: el `tipo` del catalogo (pedido, entrega, reserva, solicitud…) y sus campos propios
 *     (`datos`), declarados por empresa SIN tocar codigo (`ops_tks_tipos`).
 *
 * Los estados son texto libre (MAYUSCULAS snake_case por defecto) y el catalogo de cada tipo puede declarar los suyos;
 * las reglas de cierre, las transiciones y el tipo por defecto son CONFIGURACION (`cfg`), no codigo.
 *
 *   ops_tks_tipos    (iempresa, tipo, nombre, descripcion, estados, cierran, campos, bactivo, fhcre, fhact)
 *   ops_tks          (id, iempresa, tipo, estado, titulo, contenido, jtodo, datos, prioridad, fcha, fchaFin, bfinalizado, fhcre, fhact, bactivo, iusuario, iusuarioAsignado, jasignados, ichat, iexterno)
 *   ops_tks_eventos  (id, iempresa, itk, clase, estadoAnterior, estado, iusuario, texto, datos, fhcre)
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/tks.md
 */
import { z } from "zod";
import type { FilaAutor, FilaEmpresa, FilaEvento, FilaFechas, FilaId } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { Asignados, Pendientes } from "@Jeff-Aporta/DER/src/03-plugins/common/schemas.ts";
import { ZAsignados, ZPendiente } from "@Jeff-Aporta/DER/src/03-plugins/common/schemas.ts";

/** Columnas del tablero por defecto (los estados los configura el consumidor: no son datos, son la vista). */
export const ESTADOS_TK = ["POR_HACER", "ASIGNADO", "EN_PROCESO", "EN_ESPERA", "LISTO", "ENTREGADO", "FINALIZADO", "CANCELADO", "EN_REVISION"] as const;

/** Estados que cierran un tk por defecto (configurables con `cfg.estadosCierran`). */
export const ESTADOS_CIERRE_TK = ["FINALIZADO", "ENTREGADO", "CERRADO", "CANCELADO"] as const;

/** Prioridades del tiquete. */
export const PRIORIDADES_TK = ["BAJA", "MEDIA", "ALTA", "URGENTE"] as const;

/** Tipo por defecto: el tiquete que no es de un catalogo de negocio (el del tablero). */
export const TIPO_TK_POR_DEFECTO = "GENERAL";

/** Tipos que trae el plugin de fabrica; el catalogo de cada empresa puede declarar CUALQUIER otro texto. */
export const TIPOS_TK_BASE = ["pedido", "entrega", "reserva", "solicitud", "otro"] as const;

/** Tipos de campo que un catalogo puede declarar en `datos`. */
export const TIPOS_CAMPO_TK = ["texto", "numero", "booleano", "fecha", "fechaHora", "lista", "json"] as const;

/** Transiciones permitidas del estado: la maquina de estados por defecto (configurable con `cfg.transiciones`). */
export const TRANSICIONES_TK: Record<string, readonly string[]> = {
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
};

/** Tipo de tk (texto: el catalogo de la empresa decide cuales existen). */
export type TipoTk = string;

/** Estado de un tk (texto libre; el catalogo y la config declaran los admitidos). */
export type EstadoTk = string;

/** Prioridad de un tk. */
export type PrioridadTk = string;

/** Tipo de un campo declarado en `datos`. */
export type TipoCampoTk = (typeof TIPOS_CAMPO_TK)[number];

/** Un campo propio del tipo (lo que el tk guarda en `datos`): clave, rotulo, tipo, si es obligatorio y sus opciones. */
export type CampoTk = { clave: string; etiqueta: string; tipo: TipoCampoTk; requerido: boolean; opciones?: string[] | undefined; defecto?: unknown; ayuda?: string | undefined };

/** Un tipo de tk tal como lo declara (o lo sobrescribe) una empresa. */
export type TipoTkDef = { tipo: TipoTk; nombre: string; descripcion: string; estados: EstadoTk[]; cierran: EstadoTk[]; campos: CampoTk[] };

/** Fila del catalogo de tipos de UNA empresa. */
export type TipoTkFila = FilaFechas & FilaEmpresa & { tipo: TipoTk; nombre: string; descripcion: string | null; estados: EstadoTk[] | null; cierran: EstadoTk[] | null; campos: CampoTk[] | null; bactivo: boolean };

/** Un tiquete: la entidad transversal (el tablero y el trabajo de negocio son el mismo registro). */
export type Tk = FilaId & FilaFechas & { iempresa: string | null; tipo: TipoTk; estado: EstadoTk; titulo: string | null; contenido: string | null; jtodo: Pendientes | null; datos: unknown; prioridad: PrioridadTk; fcha: string | null; fchaFin: string | null; bfinalizado: boolean; bactivo: boolean; iusuario: string | null; iusuarioAsignado: string | null; jasignados: Asignados | null; ichat: string | null; iexterno: string | null; qtotalmensajes: number | null; qcalificacion: number | null };

/** Un evento del historial de un tk (tambien es el comentario: `clase` = `comentario`). */
export type EventoTk = FilaEvento<EstadoTk> & FilaEmpresa & { itk: string; iusuario: string | null; texto: string | null };

/** Detalle: el tk y su historial completo, en orden de llegada. */
export type DetalleTk = { tk: Tk; eventos: EventoTk[] };

/** Datos para crear un tk. `datos` se valida contra los campos del tipo (catalogo de la empresa). */
export type TkInput = { tipo?: TipoTk | undefined; titulo?: string | null | undefined; contenido?: string | null | undefined; jtodo?: Pendientes | null | undefined; datos?: unknown; estado?: EstadoTk | undefined; prioridad?: PrioridadTk | undefined; fcha?: string | null | undefined; fchaFin?: string | null | undefined; iusuarioAsignado?: string | null | undefined; jasignados?: Asignados | null | undefined; ichat?: string | null | undefined; iexterno?: string | null | undefined };

/** Cambios sobre los datos editables de un tk (el tipo NO cambia; el estado va por su propia ruta). */
export type TkCambio = { titulo?: string | null | undefined; contenido?: string | null | undefined; jtodo?: Pendientes | null | undefined; datos?: unknown; prioridad?: PrioridadTk | undefined; fcha?: string | null | undefined; fchaFin?: string | null | undefined; iusuarioAsignado?: string | null | undefined; jasignados?: Asignados | null | undefined };

/** Filtros de la lista (todos opcionales). `asignado` = `mi` o el id de un usuario; `sinAsignar` = sin responsable. */
export type ListaFiltros = { estado?: EstadoTk | undefined; tipo?: TipoTk | undefined; prioridad?: PrioridadTk | undefined; asignado?: string | undefined; sinAsignar?: boolean | undefined; desde?: string | null | undefined; hasta?: string | null | undefined; q?: string | undefined; incluirArchivados?: boolean | undefined; page?: number | undefined; pageSize?: number | undefined };

/** Pagina de tks (el total es de lo que cumple los filtros, no de la pagina). */
export type PaginaTks = { tks: Tk[]; total: number; page: number; pageSize: number };

/** Asignacion de un tk a un usuario. */
export type AsignarInput = { iusuarioAsignado: string; nota?: string | null | undefined };

/** Cambio de estado (con comentario opcional que queda en el historial). */
export type EstadoInput = { estado: EstadoTk; comentario?: string | null | undefined };

/** Comentario (queda en el historial del tk). */
export type ComentarInput = { texto: string };

/** Cambio de estado pedido desde una conversacion: el tk debe pertenecer a ese `ichat`. */
export type EstadoChatInput = FilaId & { ichat: string; estado: EstadoTk; comentario?: string | null | undefined };

/** Tks de una conversacion (lo que el bot consulta). */
export type ChatTks = { ichat: string; tks: Tk[] };

/** Contexto que el bot puede aportar a la clasificacion (telemetria de la app): HTTP 5xx o una traza son error del sistema. */
export type ContextoClasificacion = { codigoHttp?: number | undefined; traza?: string | undefined; ruta?: string | undefined; pantalla?: string | undefined };

/** Veredicto determinista: `tiquete` = lo resuelve un humano; `error` = fallo del sistema (cola de errores). */
export type VeredictoClasificacion = { destino: "tiquete" | "error"; motivo: string; senales: string[]; reglas: string[] };

/** Datos para clasificar un reporte del cliente y (por defecto) crear lo que corresponda. */
export type ClasificarInput = { texto: string; ichat?: string | null | undefined; tipo?: TipoTk | null | undefined; titulo?: string | null | undefined; contexto?: ContextoClasificacion | undefined; crear?: boolean | undefined };

/** Resultado de clasificar: el veredicto y lo que se creo (un tk o un reporte en la cola de errores). */
export type Clasificacion = VeredictoClasificacion & { tk: Tk | null; ierror: number | null };

/** Sesion resuelta por el consumidor: quien actua y en que empresa (el aislamiento, si lo hay, es por `iempresa`). */
export type ContextoTks = FilaEmpresa & FilaAutor & { rol?: string | undefined };

/** Servicios opcionales del consumidor: `contexto` resuelve la sesion HTTP; `alEvento` avisa cada cambio. */
export type TksServicios = { contexto?: ((req: Request, sesion: { id?: string } | null | undefined) => Promise<ContextoTks> | ContextoTks) | undefined; alEvento?: ((evento: EventoTk, tk: Tk) => Promise<void> | void) | undefined };

/** Alta o cambio de un tipo del catalogo (declarativo: sin codigo). `tipo` viaja en la ruta, no en el cuerpo. */
export type TipoTkInput = { nombre: string; descripcion?: string | null | undefined; estados?: EstadoTk[] | undefined; cierran?: EstadoTk[] | undefined; campos?: CampoTk[] | undefined; bactivo?: boolean | undefined };

/** Un tipo declarado en la configuracion: la empresa y el tipo viajan en el JSON. */
export type TipoConfiguradoTk = TipoTkInput & FilaEmpresa & { tipo: string };

/** Configuracion del plugin: las reglas del tablero (columnas, cierre, transiciones) y el catalogo de tipos. */
export type TksConfig = { estados?: string[] | undefined; estadosCierran?: string[] | undefined; transiciones?: Record<string, string[]> | undefined; permitirFinalizadoManual?: boolean | undefined; tipoPorDefecto?: string | undefined; prioridadPorDefecto?: string | undefined; tipos?: TipoConfiguradoTk[] | undefined; registrarEnErrores?: boolean | undefined };

/** Verbos de servidor del plugin armado (sin HTTP: las mismas funciones que usan los handlers). */
export type VerbosTks = { crearTk(iempresa: string, iusuario: string, input: TkInput): Promise<Tk>; listarTks(iempresa: string, filtros?: ListaFiltros): Promise<PaginaTks>; detalleTk(iempresa: string, id: string): Promise<DetalleTk>; cambiarTk(iempresa: string, id: string, cambio: TkCambio): Promise<Tk>; archivarTk(iempresa: string, id: string): Promise<Tk>; asignarTk(iempresa: string, id: string, input: AsignarInput): Promise<Tk>; adoptarTk(iempresa: string, iusuario: string, id: string): Promise<Tk>; cambiarEstadoTk(iempresa: string, iusuario: string, id: string, input: EstadoInput): Promise<Tk>; comentarTk(iempresa: string, iusuario: string, id: string, input: ComentarInput): Promise<EventoTk>; catalogoTk(iempresa: string): Promise<TipoTkFila[]>; definirTipoTk(iempresa: string, tipo: string, input: TipoTkInput): Promise<TipoTkFila>; tksDeChat(iempresa: string, ichat: string): Promise<Tk[]>; estadoDesdeChat(iempresa: string, iusuario: string, input: EstadoChatInput): Promise<Tk>; clasificarTk(iempresa: string, iusuario: string, input: ClasificarInput): Promise<Clasificacion> };

/** Zod de un campo del catalogo. */
export const ZCampoTk = z.strictObject({ clave: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]*$/, "La clave del campo debe empezar por letra y usar letras, numeros o _").max(60), etiqueta: z.string().trim().min(1).max(120), tipo: z.enum(TIPOS_CAMPO_TK), requerido: z.boolean().default(false), opciones: z.array(z.string().max(120)).max(100).optional(), defecto: z.unknown().optional(), ayuda: z.string().max(500).optional() });

/** Zod del alta o cambio de un tipo del catalogo. */
export const ZTipoCatalogoTk = z.strictObject({ nombre: z.string().trim().min(1).max(160), descripcion: z.string().max(2000).nullish(), estados: z.array(z.string().min(1).max(40)).min(1).optional(), cierran: z.array(z.string().min(1).max(40)).optional(), campos: z.array(ZCampoTk).max(60).optional(), bactivo: z.boolean().optional() });

/** Zod de un tipo declarado en la configuracion (incluye la empresa y el tipo). */
export const ZTipoConfiguradoTk = ZTipoCatalogoTk.extend({ iempresa: z.string().min(1).max(40), tipo: z.string().trim().min(1).max(40) });

/** Zod de la configuracion del plugin. */
export const ZTksConfig = z.strictObject({ estados: z.array(z.string().min(1).max(40)).default([...ESTADOS_TK]), estadosCierran: z.array(z.string().min(1).max(40)).default([...ESTADOS_CIERRE_TK]), transiciones: z.record(z.string(), z.array(z.string().min(1).max(40))).default({}), permitirFinalizadoManual: z.boolean().default(true), tipoPorDefecto: z.string().trim().min(1).max(40).default(TIPO_TK_POR_DEFECTO), prioridadPorDefecto: z.string().trim().min(1).max(40).default("MEDIA"), tipos: z.array(ZTipoConfiguradoTk).default([]), registrarEnErrores: z.boolean().default(true) });

/** Zod del alta de un tk. */
export const ZTkInput = z.strictObject({ tipo: z.string().trim().min(1).max(40).optional(), titulo: z.string().max(300).nullish(), contenido: z.string().max(200000).nullish(), jtodo: z.array(ZPendiente).nullable().optional(), datos: z.unknown().optional(), estado: z.string().min(1).max(40).optional(), prioridad: z.string().min(1).max(40).optional(), fcha: z.string().max(40).nullish(), fchaFin: z.string().max(40).nullish(), iusuarioAsignado: z.string().max(120).nullish(), jasignados: ZAsignados.nullable().optional(), ichat: z.string().max(40).nullish(), iexterno: z.string().max(200).nullish() });

/** Zod de los cambios de un tk. */
export const ZTkCambio = z.strictObject({ titulo: z.string().max(300).nullish(), contenido: z.string().max(200000).nullish(), jtodo: z.array(ZPendiente).nullable().optional(), datos: z.unknown().optional(), prioridad: z.string().min(1).max(40).optional(), fcha: z.string().max(40).nullish(), fchaFin: z.string().max(40).nullish(), iusuarioAsignado: z.string().max(120).nullish(), jasignados: ZAsignados.nullable().optional() });

/** Zod de la asignacion. */
export const ZAsignar = z.strictObject({ iusuarioAsignado: z.string().trim().min(1).max(120), nota: z.string().max(2000).nullish() });

/** Zod del cambio de estado. */
export const ZEstado = z.strictObject({ estado: z.string().trim().min(1).max(40), comentario: z.string().max(4000).nullish() });

/** Zod del comentario. */
export const ZComentar = z.strictObject({ texto: z.string().trim().min(1).max(8000) });

/** Zod del cambio de estado desde una conversacion. */
export const ZEstadoChat = z.strictObject({ id: z.string().min(1).max(40), ichat: z.string().min(1).max(40), estado: z.string().trim().min(1).max(40), comentario: z.string().max(4000).nullish() });

/** Zod del contexto de clasificacion (telemetria de la app). */
export const ZContextoClasificacion = z.strictObject({ codigoHttp: z.number().int().min(100).max(599).optional(), traza: z.string().max(20000).optional(), ruta: z.string().max(1000).optional(), pantalla: z.string().max(200).optional() });

/** Zod de la clasificacion de un reporte. */
export const ZClasificar = z.strictObject({ texto: z.string().trim().min(1).max(20000), ichat: z.string().max(40).nullish(), tipo: z.string().trim().min(1).max(40).nullish(), titulo: z.string().max(200).nullish(), contexto: ZContextoClasificacion.optional(), crear: z.boolean().optional() });

/** Tipos base de fabrica: lo que el catalogo de cualquier empresa tiene si no declara lo suyo. */
export const CATALOGO_TK_POR_DEFECTO: readonly TipoTkDef[] = [
  { tipo: "PEDIDO", nombre: "Pedido", descripcion: "Un pedido de productos, platos o servicios a domicilio.", estados: [...ESTADOS_TK], cierran: [...ESTADOS_CIERRE_TK], campos: [{ clave: "direccion", etiqueta: "Direccion de entrega", tipo: "texto", requerido: false }, { clave: "telefono", etiqueta: "Telefono de contacto", tipo: "texto", requerido: false }, { clave: "platos", etiqueta: "Platos o productos", tipo: "lista", requerido: false }, { clave: "total", etiqueta: "Total", tipo: "numero", requerido: false }, { clave: "notas", etiqueta: "Notas", tipo: "texto", requerido: false }] },
  { tipo: "ENTREGA", nombre: "Entrega", descripcion: "Una entrega de un producto o paquete con su ventana de tiempo.", estados: [...ESTADOS_TK], cierran: [...ESTADOS_CIERRE_TK], campos: [{ clave: "direccion", etiqueta: "Direccion de entrega", tipo: "texto", requerido: false }, { clave: "receptor", etiqueta: "Quien recibe", tipo: "texto", requerido: false }, { clave: "guia", etiqueta: "Numero de guia", tipo: "texto", requerido: false }] },
  { tipo: "RESERVA", nombre: "Reserva", descripcion: "Una reserva con fecha de inicio y de fin (habitacion, mesa, cita, turno).", estados: [...ESTADOS_TK], cierran: [...ESTADOS_CIERRE_TK], campos: [{ clave: "habitacion", etiqueta: "Habitacion o recurso", tipo: "texto", requerido: false }, { clave: "personas", etiqueta: "Numero de personas", tipo: "numero", requerido: false }, { clave: "fechaInicio", etiqueta: "Fecha de inicio", tipo: "fechaHora", requerido: false }, { clave: "fechaFin", etiqueta: "Fecha de fin", tipo: "fechaHora", requerido: false }, { clave: "notas", etiqueta: "Notas", tipo: "texto", requerido: false }] },
  { tipo: "SOLICITUD", nombre: "Solicitud", descripcion: "Una solicitud generica de atencion que resuelve un humano.", estados: [...ESTADOS_TK], cierran: [...ESTADOS_CIERRE_TK], campos: [{ clave: "asunto", etiqueta: "Asunto", tipo: "texto", requerido: false }, { clave: "detalle", etiqueta: "Detalle", tipo: "texto", requerido: false }] },
  { tipo: "OTRO", nombre: "Otro", descripcion: "Cualquier otro trabajo que la empresa quiera modelar con su propio catalogo.", estados: [...ESTADOS_TK], cierran: [...ESTADOS_CIERRE_TK], campos: [] },
];
