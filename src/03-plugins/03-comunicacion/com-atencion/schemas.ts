/**
 * Tipos y Zod del plugin de atención conversacional omnicanal (WhatsApp, Telegram, Messenger e Instagram): canales del negocio (número, bot o página),
 * clientes finales con todo lo mapeable, chats con id + código de 4 dígitos, mensajes de todos los tipos (con quién lo
 * envió: cliente, usuario interno o bot), modo auto/entrenamiento con borradores que el humano corrige, envía o reporta,
 * y calificación del servicio por el cliente final (por mensaje, con motivos, dentro de un plazo configurable).
 * Es reutilizable: NO conoce al CRM; el aislamiento es por `iempresa` (cualquier inquilino) y el consumidor aporta la
 * sesión con `services.contexto`.
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/atencion.md
 */
import { z } from "zod";

import type { FilaAutor, FilaCreada, FilaEmpresa, FilaId, McpPluginDef, QuerySpecShape, RenombreTabla } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Canales soportados. */
export const CANALES_ATENCION = ["whatsapp", "telegram", "messenger", "instagram"] as const;

/** Tipos de mensaje (el catálogo de herramientas). */
export const TIPOS_MENSAJE = ["texto", "imagen", "audio", "video", "documento", "reaccion", "botones", "opciones", "lista", "encuesta", "ubicacion", "contacto", "plantilla", "sticker"] as const;

/** Quién originó un mensaje. */
export const ORIGENES = ["cliente", "usuario", "bot"] as const;

/** Modo de atención: `auto` (el bot responde solo) o `entrenamiento` (el bot propone, el humano decide). */
export const MODOS = ["auto", "entrenamiento"] as const;

/** Matriz canal × capacidad: qué tipos permite cada canal (Telegram no tiene plantillas ni listas; WhatsApp no tiene encuestas nativas). */
export const CAPACIDADES: Record<(typeof CANALES_ATENCION)[number], readonly (typeof TIPOS_MENSAJE)[number][]> = {
  whatsapp: ["texto", "imagen", "audio", "video", "documento", "reaccion", "botones", "opciones", "lista", "ubicacion", "contacto", "plantilla", "sticker"],
  telegram: ["texto", "imagen", "audio", "video", "documento", "reaccion", "botones", "opciones", "encuesta", "ubicacion", "contacto", "sticker"],
  messenger: ["texto", "imagen", "audio", "video", "documento", "reaccion", "botones", "opciones"],
  instagram: ["texto", "imagen", "audio", "video", "documento", "reaccion", "botones", "opciones"],
};

/** Canales donde solo se contesta mientras dura la ventana desde lo último que escribió el cliente, y cómo se dice cuando se cierra. */
export const CANALES_CON_VENTANA: Partial<Record<(typeof CANALES_ATENCION)[number], string>> = {
  whatsapp: "La ventana de servicio de WhatsApp (24 h) está cerrada: solo se puede enviar una plantilla",
  messenger: "Pasaron 24 h desde su último mensaje: Messenger solo deja escribirle cuando vuelva a escribir",
  instagram: "Pasaron 24 h desde su último mensaje: Instagram solo deja escribirle cuando vuelva a escribir",
};

/** Estado de un chat: abierto (en curso) o cerrado. */
export const ESTADOS_CHAT = ["abierto", "cerrado"] as const;

/** Estado por defecto de un chat nuevo. */
export const ESTADO_CHAT_ABIERTO = "abierto";

/** Dirección de un mensaje: entra del canal o sale hacia él. */
export const DIRECCIONES = ["entrante", "saliente"] as const;

/** Estados de un borrador: lo que pasó con la propuesta del bot. */
export const ESTADOS_BORRADOR = ["pendiente", "enviado", "corregido", "reportado", "descartado"] as const;

/** Estado por defecto de un borrador. */
export const ESTADO_BORRADOR_PENDIENTE = "pendiente";

/** Clases de un ejemplo de entrenamiento: la corrección o el error de redacción. */
export const CLASES_ENTRENAMIENTO = ["correccion", "error_redaccion"] as const;

/** Qué se puede hacer con un borrador. */
export const ACCIONES_BORRADOR = ["enviar", "corregir", "reportar", "descartar"] as const;

/** Quién origina un envío: el usuario interno o el bot. */
export const ORIGENES_ENVIO = ["usuario", "bot"] as const;

/** Modo por defecto de un canal nuevo. */
export const MODO_POR_DEFECTO = "entrenamiento";

/** Tipo de mensaje por defecto. */
export const TIPO_MENSAJE_POR_DEFECTO = "texto";

/** Estado por defecto de un mensaje recién registrado. */
export const ESTADO_MENSAJE_RECIBIDO = "recibido";

/** Estados desde los que se puede volver a intentar un envío (`sin_confirmar` = se cortó la conexión y pudo haber llegado). */
export const ESTADOS_REINTENTABLES: readonly string[] = ["fallido", "sin_confirmar"];

/** Estados que prueban que el mensaje salió. */
export const ESTADOS_SALIDA: readonly string[] = ["enviado", "entregado", "leido"];

/** Por qué no salió un mensaje. `conexion` e `interrumpido` dejan el mensaje `sin_confirmar`; el resto, `fallido`. */
export const MOTIVOS_FALLO = ["rechazado", "ventana_cerrada", "destinatario_invalido", "conexion", "interrumpido"] as const;

/** Motivos con los que el mensaje pudo haber llegado. */
export const MOTIVOS_SIN_CONFIRMAR: readonly string[] = ["conexion", "interrumpido"];

/** Lo que se le dice al equipo de un envío que se cortó a medias. */
export const MOTIVO_INTERRUMPIDO = "El envío se interrumpió. Revisa si le llegó antes de reintentar.";

/** Minutos que un mensaje puede estar en camino antes de darlo por interrumpido. */
export const MINUTOS_EN_COLA = 5;

/** Mensajes que revisa la limpieza en cada lote. */
export const LOTE_LIMPIEZA = 200;

/** Límite de filas por defecto en las rutas de listado del plugin. */
export const LIMITE_ATENCION_POR_DEFECTO = 50;

/** Límite de filas máximo en las rutas de listado del plugin. */
export const LIMITE_ATENCION_MAXIMO = 200;

/** Intentos de código de calificación por defecto (después, bloqueo). */
export const MAX_INTENTOS_CODIGO = 5;

/** Minutos de bloqueo tras agotar los intentos del código. */
export const BLOQUEO_CODIGO_MINUTOS = 15;

/** Milisegundos de un día (el plazo de calificación se cuenta en días). */
export const MS_POR_DIA = 86_400_000;

/** Mensajes de contexto que guarda un ejemplo de entrenamiento. */
export const CONTEXTO_ENTRENAMIENTO_MAXIMO = 10;

/** Mensajes que se revisan en la vista de calificación. */
export const MENSAJES_CALIFICACION_MAXIMO = 100;

/** Días por defecto para calificar un mensaje. */
export const PLAZO_CALIFICACION_DIAS = 10;

/** Horas de la ventana de servicio de WhatsApp (fuera de ella solo plantillas). */
export const VENTANA_WA_HORAS = 24;

/** Canal. */
export type CanalAtencion = (typeof CANALES_ATENCION)[number];

/** Tipo de mensaje. */
export type TipoMensaje = (typeof TIPOS_MENSAJE)[number];

/** Origen de un mensaje. */
export type OrigenMensaje = (typeof ORIGENES)[number];

/** Modo de atención. */
export type ModoAtencion = (typeof MODOS)[number];

/** Número o bot del negocio que atiende; (`canal`, `icuenta`) pertenece a UNA sola empresa. */
export type Canal = FilaId & FilaCreada & FilaEmpresa & { canal: CanalAtencion; icuenta: string; nombre: string; cuenta: string | null; modo: ModoAtencion; bactivo: boolean; jdata: unknown };

/** Cliente final tal como lo expone el canal. */
export type ClienteAtencion = FilaId & FilaEmpresa & { icanal: string; iexterno: string; nombre: string | null; username: string | null; idioma: string | null; jetiquetas: string[] | null; icontacto: string | null; jdata: unknown; fhprimero: string; fhultimo: string };

/** Chat = un cliente en un canal; `codigo` (4 dígitos) con el id da acceso al enlace de calificación. `modo` null hereda el del canal. */
export type ChatAtencion = FilaId & FilaCreada & FilaEmpresa & { icanal: string; icliente: string; modo: ModoAtencion | null; codigo: string; estado: (typeof ESTADOS_CHAT)[number]; fhventana: string | null; fhultimo: string };

/** Mensaje. `iexterno` = id del canal (wamid, message_id): idempotencia. `ireply` cita otro mensaje. `jcontenido` = lo propio del tipo (media, botones, ubicación…). */
export type MensajeAtencion = FilaId & FilaCreada & FilaEmpresa & { ichat: string; direccion: (typeof DIRECCIONES)[number]; origen: OrigenMensaje; iusuario: string | null; tipo: TipoMensaje; texto: string | null; jcontenido: unknown; ireply: string | null; iexterno: string | null; estado: string; error: string | null; motivo_fallo: MotivoFallo | null; intentos: number | null; fhintento: string | null };

/** Por qué no salió un mensaje. */
export type MotivoFallo = (typeof MOTIVOS_FALLO)[number];

/** Hasta cuándo se le puede contestar a un cliente: `fhvence` son 24 h (`ventanaHoras`) desde lo último que escribió. */
export type VentanaChat = { ichat: string; fhcliente: string | null; fhvence: string | null; vencida: boolean };

/** Qué mensaje se vuelve a intentar. */
export type ReintentarInput = FilaId;

/** Cómo quedó el reintento; `reintentado: false` = ya no estaba por reintentar y `mensaje` dice cómo está. */
export type ReintentoResultado = { reintentado: boolean; mensaje: MensajeAtencion };

/** Detalle de un cambio de estado que avisa el canal (solo se guarda en un `fallido`). */
export type AvanceEstado = { error?: string | null; motivo?: MotivoFallo };

/** Lo que dice el registro real del canal sobre un envío. */
export type EvidenciaEnvio = { que: "salio"; iexterno: string; estado: "enviado" | "entregado" | "leido"; fh: string } | { que: "no_salio" } | { que: "sin_prueba" };

/** Un mensaje que tocó la limpieza. */
export type FilaDepurada = FilaId & FilaEmpresa & { ichat: string };

/** Lo que hizo una corrida de la limpieza. */
export type DepuradosAtencion = { revisados: number; borrados: FilaDepurada[]; recuperados: FilaDepurada[]; sinPrueba: number };

/** Lo que se quedó en camino y pasó a `sin_confirmar`. */
export type InterrumpidosAtencion = { revisados: number; marcados: FilaDepurada[] };

/** Opciones de la limpieza: el reloj y el tamaño del lote. */
export type OpcionesLimpieza = { ahoraMs?: number; lote?: number };

/**
 * Un mensaje SALIENTE que el canal ya envió (el bot respondió, o el CRM lo mandó): se registra con su
 * identificador externo (el wamid) para que después su estado (entregado, visto) se pegue a él.
 */
export type SalienteInput = { canal: CanalAtencion; icuenta: string; cliente: { iexterno: string; nombre?: string | null; username?: string | null; idioma?: string | null}; mensaje: { iexterno: string; tipo?: TipoMensaje; texto?: string | null; contenido?: unknown; origen?: OrigenMensaje; fh?: string} };

/** Propuesta del bot en modo entrenamiento. */
export type Borrador = FilaId & FilaCreada & FilaEmpresa & { ichat: string; tipo: TipoMensaje; texto: string | null; jcontenido: unknown; estado: (typeof ESTADOS_BORRADOR)[number]; iusuario: string | null; fhresuelto: string | null };

/** Ejemplo de entrenamiento: lo propuesto, lo corregido o el error reportado, con el contexto de la conversación. */
export type Entrenamiento = FilaId & FilaCreada & FilaEmpresa & FilaAutor & { ichat: string; iborrador: string; clase: (typeof CLASES_ENTRENAMIENTO)[number]; propuesto: string | null; corregido: string | null; motivo: string | null; jcontexto: unknown };

/** Calificación del cliente final a un mensaje (1 a 5) con motivos. */
export type CalificacionAtencion = FilaId & FilaCreada & FilaEmpresa & { ichat: string; imensaje: string; valor: number; jmotivos: string[] | null; comentario: string | null };

/** Configuración del plugin. */
export type AtencionConfig = { plazoCalificacionDias?: number; ventanaHoras?: number; maxIntentosCodigo?: number; canales?: CanalInput[]};

/** Alta de un canal del negocio. */
export type CanalInput = FilaEmpresa & { canal: CanalAtencion; icuenta: string; nombre: string; cuenta?: string | null; modo?: ModoAtencion};

/** Un mensaje que llega del canal (lo entrega el gateway tras verificar la firma). */
export type EntranteInput = { canal: CanalAtencion; icuenta: string; cliente: { iexterno: string; nombre?: string | null; username?: string | null; idioma?: string | null}; mensaje: { iexterno: string; tipo?: TipoMensaje; texto?: string | null; contenido?: unknown; ireply?: string | null; fh?: string} };

/** Resultado de registrar un entrante: `canal` null si la cuenta no está vinculada (nada se guarda). */
export type EntranteResultado = { nuevo: boolean; canal: Canal | null; chat: ChatAtencion | null; mensaje: MensajeAtencion | null; modo: ModoAtencion | null };

/** Envío de un mensaje a un chat. `origen` `bot` solo en modo auto o al aprobar un borrador. */
export type EnviarAtencionInput = { ichat: string; tipo?: TipoMensaje; texto?: string | null; contenido?: unknown; ireply?: string | null; origen?: (typeof ORIGENES_ENVIO)[number]; iusuario?: string | null};

/** Propuesta del bot: en `auto` se envía sola; en `entrenamiento` queda como borrador. */
export type ProponerInput = { ichat: string; tipo?: TipoMensaje; texto?: string | null; contenido?: unknown };

/** Cómo resuelve el humano un borrador. */
export type ResolverBorradorInput = FilaId & { accion: (typeof ACCIONES_BORRADOR)[number]; texto?: string | null; motivo?: string | null};

/** Cambio de modo por chat o por canal. */
export type ModoInput = { ichat?: string; icanal?: string; modo: ModoAtencion | null };

/** Lo que ve el cliente final en el enlace de calificación. */
export type VistaCalificacion = { ichat: string; plazoDias: number; mensajes: { id: string; texto: string | null; tipo: TipoMensaje; origen: OrigenMensaje; fhcre: string; calificacion: number | null; vigente: boolean }[] };

/** Calificación enviada por el cliente final. */
export type CalificarAtencionInput = { ichat: string; codigo: string; imensaje: string; valor: number; motivos?: string[]; comentario?: string | null};

/** Sesión aportada por el consumidor: quién es y en qué empresa actúa. */
export type ContextoAtencion = FilaEmpresa & FilaAutor & { rol?: string};

/** El servicio `contexto`: resuelve la sesión HTTP (quién es y en qué empresa actúa). */
export type ServicioContextoAtencion = (req: Request, sesion: { id?: string } | null | undefined) => Promise<ContextoAtencion> | ContextoAtencion;
/** El servicio `entregar`: manda el mensaje al canal real y devuelve su identificador externo. */
export type ServicioEntregarAtencion = (canal: Canal, cliente: ClienteAtencion, mensaje: MensajeAtencion) => Promise<{ iexterno?: string } | void> | { iexterno?: string } | void;
/** El servicio `alMensaje`: aviso de cada mensaje (la app hace lo que quiera con él). */
export type ServicioMensajeAtencion = (mensaje: MensajeAtencion, chat: ChatAtencion) => Promise<void> | void;
/** El servicio `evidencia`: qué dice el registro real del canal de un envío. `ligados` filtra los ids externos que ya son de otro mensaje. */
export type ServicioEvidenciaAtencion = (mensaje: MensajeAtencion, ligados: (iexternos: string[]) => Promise<Set<string>>) => Promise<EvidenciaEnvio> | EvidenciaEnvio;
/** El servicio `alDepurar`: aviso de lo que la limpieza borró y recuperó (la app lo difunde y limpia sus archivos). */
export type ServicioDepuradosAtencion = (resultado: DepuradosAtencion) => Promise<void> | void;
/** Servicios del consumidor: `contexto` resuelve la sesión HTTP; `entregar` manda al canal real (devuelve el id externo). */
export type AtencionServicios = { contexto?: ServicioContextoAtencion; entregar?: ServicioEntregarAtencion; alMensaje?: ServicioMensajeAtencion; evidencia?: ServicioEvidenciaAtencion; alDepurar?: ServicioDepuradosAtencion };
/** Zod de los servicios del consumidor (los que falten, no se usan). */
export const ZAtencionServicios = z.object({ contexto: z.custom<ServicioContextoAtencion>((v) => typeof v === "function").optional(), entregar: z.custom<ServicioEntregarAtencion>((v) => typeof v === "function").optional(), alMensaje: z.custom<ServicioMensajeAtencion>((v) => typeof v === "function").optional(), evidencia: z.custom<ServicioEvidenciaAtencion>((v) => typeof v === "function").optional(), alDepurar: z.custom<ServicioDepuradosAtencion>((v) => typeof v === "function").optional() });

/** Intentos fallidos de calificar un chat (bloqueo por fuerza bruta). */
export type IntentosCodigo = { n: number; hasta: number };
/** Los intentos por chat (lo guarda el plugin en su `state`). */
export type MapaIntentos = Map<string, IntentosCodigo>;

/**
 * Controlador de una entidad del plugin: el CONTRATO que usa la lógica (el server lo arma sobre su controller real).
 * Así `fns/logica.ts` no depende del servidor y la misma lógica sirve para cualquier motor.
 */
export type ControladorAtencion = { get(clave: Record<string, unknown>): Promise<Record<string, unknown> | null>; post(fila: Record<string, unknown>): Promise<Record<string, unknown>>; put(fila: Record<string, unknown>): Promise<Record<string, unknown> | null>; delete(clave: Record<string, unknown>): Promise<Record<string, unknown> | null>; query(consulta: QuerySpecShape): Promise<Record<string, unknown>[]> };

/** Lo que la lógica necesita del servidor: los controllers de las entidades, el estado, la config y los servicios del consumidor. */
export type AlmacenAtencion = { controllers: Record<string, ControladorAtencion>; state: Record<string, unknown>; cfg: unknown; services: AtencionServicios | undefined };

/** Verbos de servidor del plugin armado. */
export type VerbosAtencion = { registrarCanal(input: CanalInput): Promise<Canal>; canalDe(canal: CanalAtencion, icuenta: string): Promise<Canal | null>; registrarEntrante(input: EntranteInput): Promise<EntranteResultado>; registrarSaliente(input: SalienteInput): Promise<{ nuevo: boolean; mensaje: MensajeAtencion | null }>; enviar(iempresa: string, input: EnviarAtencionInput): Promise<MensajeAtencion>; proponer(iempresa: string, input: ProponerInput): Promise<{ enviado: boolean; mensaje: MensajeAtencion | null; borrador: Borrador | null }>; resolverBorrador(iempresa: string, iusuario: string, input: ResolverBorradorInput): Promise<{ borrador: Borrador; mensaje: MensajeAtencion | null; entrenamiento: Entrenamiento | null }>; setModo(iempresa: string, input: ModoInput): Promise<{ actualizados: number }>; chats(iempresa: string, limite?: number): Promise<ChatAtencion[]>; mensajes(iempresa: string, ichat: string, limite?: number, antes?: string): Promise<MensajeAtencion[]>; borradores(iempresa: string, ichat?: string): Promise<Borrador[]>; entrenamientos(iempresa: string, limite?: number): Promise<Entrenamiento[]>; vistaCalificacion(ichat: string, codigo: string): Promise<VistaCalificacion>; calificar(input: CalificarAtencionInput): Promise<CalificacionAtencion>; reintentar(iempresa: string, iusuario: string, input: ReintentarInput, ahoraMs?: number): Promise<ReintentoResultado>; ventanas(iempresa: string, ichats: readonly string[], ahoraMs?: number): Promise<VentanaChat[]>; avanzarEstado(id: string, estado: string, extra?: AvanceEstado): Promise<boolean>; fijarHora(id: string, fh: string): Promise<boolean>; marcarInterrumpidos(opciones?: { minutos?: number; ahoraMs?: number }): Promise<InterrumpidosAtencion>; depurarFallidos(opciones?: OpcionesLimpieza): Promise<DepuradosAtencion>; tareas(): { nombre: string; cron: string; handler: () => unknown }[] };

const id = z.string().min(1).max(40);

/** Zod del alta de un canal. */
export const ZCanalAtencion = z.strictObject({ iempresa: z.string().min(1).max(40), canal: z.enum(CANALES_ATENCION), icuenta: z.string().min(1).max(120), nombre: z.string().min(1).max(160), cuenta: z.string().max(160).nullish(), modo: z.enum(MODOS).optional() });

/** Zod de la configuración. */
export const ZAtencionConfig = z.strictObject({ plazoCalificacionDias: z.number().int().min(1).max(365).optional(), ventanaHoras: z.number().int().min(1).max(168).optional(), maxIntentosCodigo: z.number().int().min(1).max(20).optional(), canales: z.array(ZCanalAtencion).optional() });

/** Zod del entrante. */
export const ZEntrante = z.strictObject({ canal: z.enum(CANALES_ATENCION), icuenta: z.string().min(1).max(120), cliente: z.strictObject({ iexterno: z.string().min(1).max(120), nombre: z.string().max(160).nullish(), username: z.string().max(120).nullish(), idioma: z.string().max(20).nullish() }), mensaje: z.strictObject({ iexterno: z.string().min(1).max(200), tipo: z.enum(TIPOS_MENSAJE).optional(), texto: z.string().max(8000).nullish(), contenido: z.unknown().optional(), ireply: z.string().max(40).nullish(), fh: z.string().max(40).optional() }) });

/** Zod del saliente (un mensaje que el canal ya envió). */
export const ZSaliente = z.strictObject({ canal: z.enum(CANALES_ATENCION), icuenta: z.string().min(1).max(120), cliente: z.strictObject({ iexterno: z.string().min(1).max(120), nombre: z.string().max(160).nullish(), username: z.string().max(120).nullish(), idioma: z.string().max(20).nullish() }), mensaje: z.strictObject({ iexterno: z.string().min(1).max(200), tipo: z.enum(TIPOS_MENSAJE).optional(), texto: z.string().max(8000).nullish(), contenido: z.unknown().optional(), origen: z.enum(ORIGENES).optional(), fh: z.string().max(40).optional() }) });

/** Zod del envío. */
export const ZEnviarAtencion = z.strictObject({ ichat: id, tipo: z.enum(TIPOS_MENSAJE).optional(), texto: z.string().max(8000).nullish(), contenido: z.unknown().optional(), ireply: z.string().max(40).nullish(), origen: z.enum(ORIGENES_ENVIO).optional(), iusuario: z.string().max(120).nullish() });

/** Zod del reintento. */
export const ZReintentar = z.strictObject({ id });

/** Zod de la propuesta del bot. */
export const ZProponer = z.strictObject({ ichat: id, tipo: z.enum(TIPOS_MENSAJE).optional(), texto: z.string().max(8000).nullish(), contenido: z.unknown().optional() });

/** Zod de resolver un borrador. */
export const ZResolverBorrador = z.strictObject({ id, accion: z.enum(ACCIONES_BORRADOR), texto: z.string().max(8000).nullish(), motivo: z.string().max(2000).nullish() });

/** Zod del cambio de modo. */
export const ZModo = z.strictObject({ ichat: id.optional(), icanal: id.optional(), modo: z.enum(MODOS).nullable() });

/** Zod de la calificación del cliente final. */
export const ZCalificarAtencion = z.strictObject({ ichat: id, codigo: z.string().regex(/^\d{4}$/), imensaje: id, valor: z.number().int().min(1).max(5), motivos: z.array(z.string().max(80)).max(10).optional(), comentario: z.string().max(1000).nullish() });

/** Contexto de lectura sin relaciones (la lógica del plugin trabaja con filas planas). */
export const SIN_INCLUDE_ATENCION = { include: {} };

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_ATENCION: McpPluginDef = {
  entidades: [],
  acciones: [],
  procedimientos: ["capacidades", "chats", "mensajes", "ventanas", "enviar", "reintentar", "borradores", "resolver", "modo", "entrenamientos", "calificacion", "calificar"],
  descripciones: {
    capacidades: "La matriz canal x tipo de mensaje que permite cada canal.",
    chats: "Los chats de la empresa (con su canal, su cliente y su estado).",
    mensajes: "Los mensajes de los chats (entrantes y salientes).",
    enviar: "Envia un mensaje por un canal, con el tipo que ese canal permita.",
    ventanas: "Hasta cuando se le puede contestar a cada chat (24 h desde lo ultimo que escribio el cliente).",
    reintentar: "Vuelve a mandar un mensaje que no salio, sin crear otro.",
    borradores: "Los borradores de respuesta (lo que se puede corregir antes de enviar).",
    resolver: "Resuelve un borrador: enviar, corregir, reportar o descartar.",
    modo: "El modo de atencion de la empresa (entrenamiento o produccion).",
    entrenamientos: "Los ejemplos de entrenamiento (las respuestas buenas y las corregidas).",
    calificacion: "La calificacion de una conversacion (la nota y su comentario).",
    calificar: "Califica (o recalifica) una conversacion.",
  },
};

/** Los renombres de las tablas de este plugin (los nombres viejos): los aplica el router al sembrar (idempotentes). */
export const RENOMBRES_ATENCION: readonly RenombreTabla[] = [
  { de: "atencion_canales", a: "com_atencion_canales" },
  { de: "atencion_clientes", a: "com_atencion_clientes" },
  { de: "atencion_chats", a: "com_atencion_chats" },
  { de: "atencion_mensajes", a: "com_atencion_mensajes" },
  { de: "atencion_borradores", a: "com_atencion_borradores" },
  { de: "atencion_entrenamientos", a: "com_atencion_entrenamientos" },
  { de: "atencion_calificaciones", a: "com_atencion_calificaciones" },
];
