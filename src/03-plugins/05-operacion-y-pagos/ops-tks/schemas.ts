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
import type { FilaAutor, FilaEmpresa, FilaEvento, FilaFechas, FilaId, McpPluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { Asignados, Pendientes } from "@Jeff-Aporta/DER/src/03-plugins/00-common/schemas.ts";
import { ZAsignados, ZPendiente } from "@Jeff-Aporta/DER/src/03-plugins/00-common/schemas.ts";

/** Estado por defecto del tiquete: la primera columna del tablero (la que espera trabajo). */
export const ESTADO_TK_POR_DEFECTO = "POR_HACER";

/** Estado al que pasa un tiquete al que se le pone responsable (si estaba en la primera columna). */
export const ESTADO_TK_ASIGNADO = "ASIGNADO";

/** Estado que cierra un tiquete. */
export const ESTADO_TK_FINALIZADO = "FINALIZADO";

/** Estado que cancela un tiquete. */
export const ESTADO_TK_CANCELADO = "CANCELADO";

/** Prioridad por defecto del tiquete. */
export const PRIORIDAD_TK_POR_DEFECTO = "MEDIA";

/** Columnas del tablero por defecto (los estados los configura el consumidor: no son datos, son la vista). */
export const ESTADOS_TK = [ESTADO_TK_POR_DEFECTO, ESTADO_TK_ASIGNADO, "EN_PROCESO", "EN_ESPERA", "LISTO", "ENTREGADO", ESTADO_TK_FINALIZADO, ESTADO_TK_CANCELADO, "EN_REVISION"] as const;

/** Estados que cierran un tk por defecto (configurables con `cfg.estadosCierran`). */
export const ESTADOS_CIERRE_TK = [ESTADO_TK_FINALIZADO, "ENTREGADO", "CERRADO", ESTADO_TK_CANCELADO] as const;

/** Prioridades del tiquete. */
export const PRIORIDADES_TK = ["BAJA", "MEDIA", "ALTA", "URGENTE"] as const;

/** Tipo por defecto: el tiquete que no es de un catalogo de negocio (el del tablero). */
export const TIPO_TK_POR_DEFECTO = "GENERAL";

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

/** Empresa global (sin empresa): en el catalogo de tipos, la fila global. */
export const EMPRESA_GLOBAL_TK = "*";

/** Un minuto en milisegundos (el SLA de un paso se declara en minutos). */
export const MS_MINUTO_TK = 60_000;

/** La clase del evento del alta de un tiquete. */
export const CLASE_EVENTO_TK_CREADO = "creado";

/** La clase del evento de la asignacion de un tiquete. */
export const CLASE_EVENTO_TK_ASIGNADO = "asignado";

/** La clase del evento de la adopcion de un tiquete. */
export const CLASE_EVENTO_TK_ADOPTADO = "adoptado";

/** La clase del evento del cambio de estado. */
export const CLASE_EVENTO_TK_ESTADO = "estado";

/** La clase del evento del comentario. */
export const CLASE_EVENTO_TK_COMENTARIO = "comentario";

/** La clase del evento del archivado. */
export const CLASE_EVENTO_TK_ARCHIVADO = "archivado";

/** Las clases de evento del historial de un tiquete (el tipo de la transicion que se annota). */
export const CLASES_EVENTO_TK = [CLASE_EVENTO_TK_CREADO, CLASE_EVENTO_TK_ASIGNADO, CLASE_EVENTO_TK_ADOPTADO, CLASE_EVENTO_TK_ESTADO, CLASE_EVENTO_TK_COMENTARIO, "actualizado", CLASE_EVENTO_TK_ARCHIVADO] as const;

/** Clase de un evento del historial. */
export type ClaseEventoTk = (typeof CLASES_EVENTO_TK)[number];

/** El criterio de la clasificacion, en orden; la ruta de clasificacion lo devuelve para que el bot pueda explicarlo. */
export const REGLAS_CLASIFICACION: readonly string[] = [
  "(1) Telemetria con HTTP >= 500 o traza: ERROR del sistema.",
  "(2) Fallo tecnico sobre un sujeto del sistema (app, web, formulario, login, bot, pantalla): ERROR del sistema.",
  "(3) Fallo sobre un sujeto del negocio (pedido, entrega, reserva, plato, producto): TIQUETE (lo resuelve un humano).",
  "(4) Peticion de negocio o de atencion (quiero, necesito, reservar, comprar, cotizar): TIQUETE.",
  "(5) Sin senales concluyentes: TIQUETE por defecto (un humano lo revisa y, si es del sistema, lo escala).",
];

/** Fallos tecnicos (lo que dice el cliente cuando algo no anda). */
export const FALLA_TK = /\b(no (?:funciona|sirve|carga|abre|guarda|responde|deja|permite|puedo|me deja|me permite)|se (?:cae|cerro|traba)|se queda (?:cargando|en blanco|pegado)|error|falla|fallo|bug|excepcion|crash|roto|rota|colgado|500|502|503)\b/g;

/** Sujeto tecnico: si el fallo lo menciona, es del SISTEMA. */
export const SUJETO_SISTEMA_TK = /\b(app|aplicacion|pagina|web|sitio|sistema|plataforma|software|portal|formulario|login|sesion|pantalla|bot|carrito|pasarela|checkout|interfaz|panel|dashboard|api|usuario y clave|contrasena)\b/g;

/** Sujeto del negocio: si el fallo lo menciona, lo resuelve un HUMANO. */
export const SUJETO_NEGOCIO_TK = /\b(pedido|pedidos|pedir|compra|comprar|entrega|entregar|domicilio|reserva|reservas|reservar|habitacion|habitaciones|mesa|mesas|cita|agendar|turno|cotizacion|solicitud|reclamo|devolucion|factura|plato|platos|producto|productos|servicio|servicios|menu|stock|inventario|envio)\b/g;

/** Peticion de atencion humana (aunque no haya un sujeto explicito). */
export const PETICION_HUMANO_TK = /\b(quiero|necesito|solicito|deseo|me gustaria|pueden|podrian|ayuda|ayudarme|informacion|precio|precios|disponibilidad|consultar|consulto)\b/g;

/** Tipo de tk (texto: el catalogo de la empresa decide cuales existen). */
export type TipoTk = string;

/** Estado de un tk (texto libre; el catalogo y la config declaran los admitidos). */
export type EstadoTk = string;

/** Prioridad de un tk. */
export type PrioridadTk = string;

/** Tipo de un campo declarado en `datos`. */
export type TipoCampoTk = (typeof TIPOS_CAMPO_TK)[number];

/** Un paso de un flujo: su clave (la compara la maquina de estados), su etiqueta, su SLA en minutos, a quien se asigna al entrar y los pasos a los que puede saltar. */
export type PasoFlujo = { clave: string; etiqueta: string; slaMin?: number; asignacion?: string; siguientes?: string[]; final?: boolean };

/** Un flujo declarado por la app: los pasos, en orden (el primero es el inicio y el ultimo el fin). */
export type FlujoFila = FilaFechas & FilaEmpresa & { flujo: string; nombre: string; descripcion: string | null; pasos: PasoFlujo[] | null; bactivo: boolean };

/** Alta o cambio de un flujo (declarativo: sin codigo). `flujo` viaja en la ruta, no en el cuerpo. */
export type FlujoInput = { nombre: string; descripcion?: string | null; pasos: PasoFlujo[]; bactivo?: boolean };

/** Un flujo declarado en la configuracion: la empresa y el flujo viajan en el JSON. */
export type FlujoConfigurado = FlujoInput & FilaEmpresa & { flujo: string };


/** Un campo propio del tipo (lo que el tk guarda en `datos`): clave, rotulo, tipo, si es obligatorio y sus opciones. */
export type CampoTk = { clave: string; etiqueta: string; tipo: TipoCampoTk; requerido: boolean; opciones?: string[]; defecto?: unknown; ayuda?: string};

/** Fila del catalogo de tipos de UNA empresa. */
export type TipoTkFila = FilaFechas & FilaEmpresa & { tipo: TipoTk; nombre: string; descripcion: string | null; estados: EstadoTk[] | null; cierran: EstadoTk[] | null; campos: CampoTk[] | null; bactivo: boolean };

/** Un tiquete: la entidad transversal (el tablero y el trabajo de negocio son el mismo registro). `flujo` + `paso` son la maquina de estados (el flujo que lo define y el paso en el que esta). */
export type Tk = FilaId & FilaFechas & { iempresa: string | null; tipo: TipoTk; estado: EstadoTk; flujo: string | null; paso: string | null; fhsla: string | null; titulo: string | null; contenido: string | null; jtodo: Pendientes | null; datos: unknown; prioridad: PrioridadTk; fcha: string | null; fchaFin: string | null; bfinalizado: boolean; bactivo: boolean; iusuario: string | null; iusuarioAsignado: string | null; jasignados: Asignados | null; ichat: string | null; iexterno: string | null; qtotalmensajes: number | null; qcalificacion: number | null };

/** Un evento del historial de un tk (tambien es el comentario: `clase` = `comentario`). */
export type EventoTk = FilaEvento<EstadoTk> & FilaEmpresa & { itk: string; iusuario: string | null; texto: string | null; adjuntos: string[] | null };

/** Un evento del historial que se va a anotar (el server le pone el id y la fecha). */
export type EventoNuevoTk = { iempresa: string | null; itk: string; clase: string; estadoAnterior?: string | null; estado?: string | null; iusuario?: string | null; texto?: string | null; datos?: unknown; adjuntos?: string[] | null };

/** Detalle: el tk y su historial completo, en orden de llegada. */
export type DetalleTk = { tk: Tk; eventos: EventoTk[] };

/** Datos para crear un tk. `datos` se valida contra los campos del tipo (catalogo de la empresa). `flujo` + `paso` son la maquina de estados. */
export type TkInput = { tipo?: TipoTk; titulo?: string | null; contenido?: string | null; jtodo?: Pendientes | null; datos?: unknown; estado?: EstadoTk; flujo?: string | null; paso?: string | null; prioridad?: PrioridadTk; fcha?: string | null; fchaFin?: string | null; iusuarioAsignado?: string | null; jasignados?: Asignados | null; ichat?: string | null; iexterno?: string | null};

/** Cambios sobre los datos editables de un tk (el tipo NO cambia; el estado y el paso van por su propia ruta). */
export type TkCambio = { titulo?: string | null; contenido?: string | null; jtodo?: Pendientes | null; datos?: unknown; prioridad?: PrioridadTk; fcha?: string | null; fchaFin?: string | null; iusuarioAsignado?: string | null; jasignados?: Asignados | null};

/** Filtros de la lista (todos opcionales). `asignado` = `mi` o el id de un usuario; `sinAsignar` = sin responsable; `vencidos` = los que pasaron su SLA. */
export type ListaFiltros = { estado?: EstadoTk; tipo?: TipoTk; flujo?: string; paso?: string; prioridad?: PrioridadTk; asignado?: string; sinAsignar?: boolean; vencidos?: boolean; desde?: string | null; hasta?: string | null; q?: string; incluirArchivados?: boolean; page?: number; pageSize?: number};

/** Pagina de tks (el total es de lo que cumple los filtros, no de la pagina). */
export type PaginaTks = { tks: Tk[]; total: number; page: number; pageSize: number };

/** Asignacion de un tk a un usuario. */
export type AsignarInput = { iusuarioAsignado: string; nota?: string | null};

/** Cambio de estado (con comentario opcional que queda en el historial). */
export type EstadoInput = { estado: EstadoTk; comentario?: string | null};

/** Transicion de un tiquete por su flujo: el paso destino, la nota y los adjuntos (quedan en el historial). */
export type TransicionInput = { paso: string; comentario?: string | null; adjuntos?: string[]};

/** Un tiquete que paso su SLA: el paso, cuando vencia y quien lo tiene. */
export type VencidoTk = { id: string; titulo: string | null; flujo: string | null; paso: string | null; fhsla: string; iusuarioAsignado: string | null };

/** Comentario (queda en el historial del tk), con los adjuntos que lo acompanan. */
export type ComentarInput = { texto: string; adjuntos?: string[] };

/** Cambio de estado pedido desde una conversacion: el tk debe pertenecer a ese `ichat`. */
export type EstadoChatInput = FilaId & { ichat: string; estado: EstadoTk; comentario?: string | null};

/** Tks de una conversacion (lo que el bot consulta). */
export type ChatTks = { ichat: string; tks: Tk[] };

/** Contexto que el bot puede aportar a la clasificacion (telemetria de la app): HTTP 5xx o una traza son error del sistema. */
export type ContextoClasificacion = { codigoHttp?: number; traza?: string; ruta?: string; pantalla?: string};

/** Veredicto determinista: `tiquete` = lo resuelve un humano; `error` = fallo del sistema (cola de errores). */
export type VeredictoClasificacion = { destino: "tiquete" | "error"; motivo: string; senales: string[]; reglas: string[] };

/** Datos para clasificar un reporte del cliente y (por defecto) crear lo que corresponda. */
export type ClasificarInput = { texto: string; ichat?: string | null; tipo?: TipoTk | null; titulo?: string | null; contexto?: ContextoClasificacion; crear?: boolean};

/** Resultado de clasificar: el veredicto y lo que se creo (un tk o un reporte en la cola de errores). */
export type Clasificacion = VeredictoClasificacion & { tk: Tk | null; ierror: number | null };

/** Sesion resuelta por el consumidor: quien actua y en que empresa (el aislamiento, si lo hay, es por `iempresa`). */
export type ContextoTks = FilaEmpresa & FilaAutor & { rol?: string};

/** Los claims de la sesion que usa el plugin: la empresa que aisla, los roles y los grupos. */
export type ClaimsTks = { iempresa?: string | null; roles?: unknown; grupos?: unknown };

/** Servicios opcionales del consumidor: `contexto` resuelve la sesion HTTP; `alEvento` avisa cada cambio. */
export type TksServicios = { contexto?: ((req: Request, sesion: { id?: string } | null | undefined) => Promise<ContextoTks> | ContextoTks); alEvento?: ((evento: EventoTk, tk: Tk) => Promise<void> | void)};

/** Alta o cambio de un tipo del catalogo (declarativo: sin codigo). `tipo` viaja en la ruta, no en el cuerpo. */
export type TipoTkInput = { nombre: string; descripcion?: string | null; estados?: EstadoTk[]; cierran?: EstadoTk[]; campos?: CampoTk[]; bactivo?: boolean};

/** Un tipo declarado en la configuracion: la empresa y el tipo viajan en el JSON. */
export type TipoConfiguradoTk = TipoTkInput & FilaEmpresa & { tipo: string };

/** Configuracion del plugin: las reglas del tablero (columnas, cierre, transiciones), el catalogo de tipos y los flujos. */
export type TksConfig = { estados?: string[]; estadosCierran?: string[]; transiciones?: Record<string, string[]>; permitirFinalizadoManual?: boolean; tipoPorDefecto?: string; prioridadPorDefecto?: string; tipos?: TipoConfiguradoTk[]; flujos?: FlujoConfigurado[]; registrarEnErrores?: boolean};

/** Verbos de servidor del plugin armado (sin HTTP: las mismas funciones que usan los handlers). */
export type VerbosTks = { crearTk(iempresa: string, iusuario: string, input: TkInput): Promise<Tk>; listarTks(iempresa: string, filtros?: ListaFiltros): Promise<PaginaTks>; detalleTk(iempresa: string, id: string): Promise<DetalleTk>; cambiarTk(iempresa: string, id: string, cambio: TkCambio): Promise<Tk>; archivarTk(iempresa: string, id: string): Promise<Tk>; asignarTk(iempresa: string, id: string, input: AsignarInput): Promise<Tk>; adoptarTk(iempresa: string, iusuario: string, id: string): Promise<Tk>; cambiarEstadoTk(iempresa: string, iusuario: string, id: string, input: EstadoInput): Promise<Tk>; comentarTk(iempresa: string, iusuario: string, id: string, input: ComentarInput): Promise<EventoTk>; catalogoTk(iempresa: string): Promise<TipoTkFila[]>; definirTipoTk(iempresa: string, tipo: string, input: TipoTkInput): Promise<TipoTkFila>; flujosTk(iempresa: string): Promise<FlujoFila[]>; definirFlujoTk(iempresa: string, flujo: string, input: FlujoInput): Promise<FlujoFila>; transicionarTk(iempresa: string, iusuario: string, id: string, input: TransicionInput): Promise<Tk>; vencidosTk(iempresa: string): Promise<VencidoTk[]>; tksDeChat(iempresa: string, ichat: string): Promise<Tk[]>; estadoDesdeChat(iempresa: string, iusuario: string, input: EstadoChatInput): Promise<Tk>; clasificarTk(iempresa: string, iusuario: string, input: ClasificarInput): Promise<Clasificacion> };

/** Consulta de filas que pide la logica del tablero (la resuelve el controller del server). */
export type ConsultaTks = { where: Record<string, unknown>; select?: string[]; orderBy?: string[] | string; page?: number; pageSize?: number };

/** El reporte que entra en la cola de errores (la cola la lleva otro plugin: el server la cablea). */
export type ReporteErrorTk = { titulo: string; descripcion: string; ruta: string | null; contexto: unknown };

/** La fuente de datos de la logica del tablero: la implementa el server con sus controllers (la logica no sabe de SQL). */
export type FuenteTks = { ahora(): string; consultarTks(consulta: ConsultaTks): Promise<Tk[]>; leerTque(llave: { id: string }): Promise<Tk | null>; crearTque(fila: Partial<Tk>): Promise<Tk>; actualizarTque(llave: { id: string }, cambios: Partial<Tk>): Promise<Tk>; consultarTipos(consulta: ConsultaTks): Promise<TipoTkFila[]>; leerTipo(llave: { iempresa: string; tipo: string }): Promise<TipoTkFila | null>; guardarTipo(llave: { iempresa: string; tipo: string }, fila: Partial<TipoTkFila>): Promise<TipoTkFila>; consultarFlujos(consulta: ConsultaTks): Promise<FlujoFila[]>; leerFlujo(llave: { iempresa: string; flujo: string }): Promise<FlujoFila | null>; guardarFlujo(llave: { iempresa: string; flujo: string }, fila: Partial<FlujoFila>): Promise<FlujoFila>; consultarEventos(consulta: ConsultaTks): Promise<EventoTk[]>; crearEvento(evento: EventoNuevoTk): Promise<EventoTk>; catalogoExiste(): Promise<boolean>; registrarError(reporte: ReporteErrorTk): Promise<number | null> };

/** Configuracion por defecto si el consumidor no declaro otra. */
export const CFG_DEFECTO_TK: TksConfig = { estados: [...ESTADOS_TK], estadosCierran: [...ESTADOS_CIERRE_TK], transiciones: {}, permitirFinalizadoManual: true, tipoPorDefecto: TIPO_TK_POR_DEFECTO, prioridadPorDefecto: PRIORIDAD_TK_POR_DEFECTO, tipos: [], flujos: [], registrarEnErrores: true };

/** El estado de un reporte viejo (el plugin eliminado), al estado del tablero. */
export const ESTADO_REPORTE_VIEJO: Record<string, string> = { pendiente: ESTADO_TK_POR_DEFECTO, en_proceso: "EN_PROCESO", aplicada: ESTADO_TK_FINALIZADO, descartada: ESTADO_TK_CANCELADO };

/** Las tablas viejas del plugin de reportes (eliminado): sus filas son tiquetes (PQRS) y sus datos se copian aqui. */
export const TABLAS_REPORTES_VIEJAS = ["ops_reportes", "reportes_reportes"] as const;

/** El espacio (tabla de mensajes) donde viven los mensajes de los tiquetes: un PARAMETRO, nunca un literal en el SQL. */
export const ESPACIO_TKS = "tks";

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
export const ZCampoTk = z.strictObject({ clave: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]*$/, "La clave del campo debe empezar por letra y usar letras, numeros o _").max(60), etiqueta: z.string().trim().min(1).max(120), tipo: z.enum(TIPOS_CAMPO_TK), requerido: z.boolean().default(false), opciones: z.array(z.string().max(120)).max(100).optional(), defecto: z.unknown().optional(), ayuda: z.string().max(500).optional() });

/** Zod del alta o cambio de un tipo del catalogo. */
export const ZTipoCatalogoTk = z.strictObject({ nombre: z.string().trim().min(1).max(160), descripcion: z.string().max(2000).nullish(), estados: z.array(z.string().min(1).max(40)).min(1).optional(), cierran: z.array(z.string().min(1).max(40)).optional(), campos: z.array(ZCampoTk).max(60).optional(), bactivo: z.boolean().optional() });

/** Zod de un tipo declarado en la configuracion (incluye la empresa y el tipo). */
export const ZTipoConfiguradoTk = ZTipoCatalogoTk.extend({ iempresa: z.string().min(1).max(40), tipo: z.string().trim().min(1).max(40) });

/** Zod de un paso de un flujo. */
export const ZPasoFlujo = z.strictObject({ clave: z.string().trim().min(1).max(40), etiqueta: z.string().trim().min(1).max(120), slaMin: z.number().int().positive().max(100000).optional(), asignacion: z.string().trim().min(1).max(120).optional(), siguientes: z.array(z.string().trim().min(1).max(40)).max(20).optional(), final: z.boolean().optional() });

/** Zod del alta o cambio de un flujo (sus pasos, en orden: el primero es el inicio y el ultimo el fin). */
export const ZFlujoCatalogoTk = z.strictObject({ nombre: z.string().trim().min(1).max(160), descripcion: z.string().max(2000).nullish(), pasos: z.array(ZPasoFlujo).min(2).max(50), bactivo: z.boolean().optional() });

/** Zod de un flujo declarado en la configuracion (incluye la empresa y el flujo). */
export const ZFlujoConfiguradoTk = ZFlujoCatalogoTk.extend({ iempresa: z.string().min(1).max(40), flujo: z.string().trim().min(1).max(40) });

/** Zod de la configuracion del plugin. */
export const ZTksConfig = z.strictObject({ estados: z.array(z.string().min(1).max(40)).default([...ESTADOS_TK]), estadosCierran: z.array(z.string().min(1).max(40)).default([...ESTADOS_CIERRE_TK]), transiciones: z.record(z.string(), z.array(z.string().min(1).max(40))).default({}), permitirFinalizadoManual: z.boolean().default(true), tipoPorDefecto: z.string().trim().min(1).max(40).default(TIPO_TK_POR_DEFECTO), prioridadPorDefecto: z.string().trim().min(1).max(40).default(PRIORIDAD_TK_POR_DEFECTO), tipos: z.array(ZTipoConfiguradoTk).default([]), flujos: z.array(ZFlujoConfiguradoTk).default([]), registrarEnErrores: z.boolean().default(true) });

/** Zod del alta de un tk. */
export const ZTkInput = z.strictObject({ tipo: z.string().trim().min(1).max(40).optional(), titulo: z.string().max(300).nullish(), contenido: z.string().max(200000).nullish(), jtodo: z.array(ZPendiente).nullable().optional(), datos: z.unknown().optional(), estado: z.string().min(1).max(40).optional(), flujo: z.string().trim().min(1).max(40).nullish(), paso: z.string().trim().min(1).max(40).nullish(), prioridad: z.string().min(1).max(40).optional(), fcha: z.string().max(40).nullish(), fchaFin: z.string().max(40).nullish(), iusuarioAsignado: z.string().max(120).nullish(), jasignados: ZAsignados.nullable().optional(), ichat: z.string().max(40).nullish(), iexterno: z.string().max(200).nullish() });

/** Zod de los cambios de un tk. */
export const ZTkCambio = z.strictObject({ titulo: z.string().max(300).nullish(), contenido: z.string().max(200000).nullish(), jtodo: z.array(ZPendiente).nullable().optional(), datos: z.unknown().optional(), prioridad: z.string().min(1).max(40).optional(), fcha: z.string().max(40).nullish(), fchaFin: z.string().max(40).nullish(), iusuarioAsignado: z.string().max(120).nullish(), jasignados: ZAsignados.nullable().optional() });

/** Zod de la asignacion. */
export const ZAsignar = z.strictObject({ iusuarioAsignado: z.string().trim().min(1).max(120), nota: z.string().max(2000).nullish() });

/** Zod del cambio de estado. */
export const ZEstado = z.strictObject({ estado: z.string().trim().min(1).max(40), comentario: z.string().max(4000).nullish() });

/** Zod del comentario. */
/** Zod de la transicion de un tiquete por su flujo (el paso destino, la nota y los adjuntos). */
export const ZTransicion = z.strictObject({ paso: z.string().trim().min(1).max(40), comentario: z.string().max(4000).nullish(), adjuntos: z.array(z.string().trim().min(1).max(200)).max(20).optional() });

/** Zod del comentario (con los adjuntos que lo acompanan). */
export const ZComentar = z.strictObject({ texto: z.string().trim().min(1).max(8000), adjuntos: z.array(z.string().trim().min(1).max(200)).max(20).optional() });

/** Zod del cambio de estado desde una conversacion. */
export const ZEstadoChat = z.strictObject({ id: z.string().min(1).max(40), ichat: z.string().min(1).max(40), estado: z.string().trim().min(1).max(40), comentario: z.string().max(4000).nullish() });

/** Zod del contexto de clasificacion (telemetria de la app). */
export const ZContextoClasificacion = z.strictObject({ codigoHttp: z.number().int().min(100).max(599).optional(), traza: z.string().max(20000).optional(), ruta: z.string().max(1000).optional(), pantalla: z.string().max(200).optional() });

/** Zod de la clasificacion de un reporte. */
export const ZClasificar = z.strictObject({ texto: z.string().trim().min(1).max(20000), ichat: z.string().max(40).nullish(), tipo: z.string().max(40).nullish(), titulo: z.string().max(200).nullish(), contexto: ZContextoClasificacion.optional(), crear: z.boolean().optional() });
