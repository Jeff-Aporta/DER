/**
 * Tipos y Zod del plugin de atención conversacional omnicanal (WhatsApp, Telegram, Messenger e Instagram): canales del negocio (número o bot),
 * clientes finales con todo lo mapeable, chats con id + código de 4 dígitos, mensajes de todos los tipos (con quién lo
 * envió: cliente, usuario interno o bot), modo auto/entrenamiento con borradores que el humano corrige, envía o reporta,
 * y calificación del servicio por el cliente final (por mensaje, con motivos, dentro de un plazo configurable).
 * Es reutilizable: NO conoce al CRM; el aislamiento es por `iempresa` (cualquier inquilino) y el consumidor aporta la
 * sesión con `services.contexto`.
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/atencion.md
 */
import { z } from "zod";

import { CAMPOS_CONTENIDO, CANALES_ATENCION, ESTADO_PROPUESTA, ORIGENES, reglasContenido, tieneContenido, TIPOS_MENSAJE, ZFuenteMensaje } from "./contrato/index.ts";
import type { CanalAtencion, DESENLACES, Contenido, Entrega, MensajeAtencion, MOTIVOS_FALLO, Propuesta } from "./contrato/index.ts";
import type { FilaAutor, FilaCreada, FilaEmpresa, FilaId, McpPluginDef, QuerySpecShape, RenombreTabla } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Las relaciones de un mensaje: con ellas sale armado en una sola lectura. */
export const INCLUYE_MENSAJE = { archivos: true, opciones: true, cobro: true, ubicacion: true, contactos: true, reaccion: true, entregas: true, propuesta: true, textos: true, fuentes: true } as const;

/** Las entidades que cuelgan de un mensaje y se borran con él. */
export const ENTIDADES_DETALLE = ["archivos", "opciones", "cobros", "ubicaciones", "contactos", "reacciones", "entregas", "propuestas", "textos", "fuentes"] as const;

/** Del mensaje más nuevo al más viejo, por la hora del canal y, a igualdad, por id. */
export const MENSAJES_RECIENTES = ["-hora", "-id"];

/** Condición de toda lectura de la conversación: una propuesta no se le ha enviado a nadie. */
export const SIN_PROPUESTAS = { estado: { ne: ESTADO_PROPUESTA } } as const;

/** Modo de atención: `auto` (el bot responde solo) o `entrenamiento` (el bot propone, el humano decide). */
export const MODOS = ["auto", "entrenamiento"] as const;

/** Estado de un chat: abierto (en curso) o cerrado. */
export const ESTADOS_CHAT = ["abierto", "cerrado"] as const;

/** Estado por defecto de un chat nuevo. */
export const ESTADO_CHAT_ABIERTO = "abierto";

/** Clases de un ejemplo de entrenamiento: la corrección o el error de redacción. */
export const CLASES_ENTRENAMIENTO = ["correccion", "error_redaccion"] as const;

/** Qué se puede hacer con una propuesta. */
export const ACCIONES_PROPUESTA = ["enviar", "corregir", "reportar", "descartar"] as const;

/** Quién origina un envío: el usuario interno o el bot. */
export const ORIGENES_ENVIO = ["usuario", "bot"] as const;

/** Modo por defecto de un canal nuevo. */
export const MODO_POR_DEFECTO = "entrenamiento";

/** Estados desde los que se puede volver a intentar un envío (`sin_confirmar` = se cortó la conexión y pudo haber llegado). */
export const ESTADOS_REINTENTABLES: readonly string[] = ["fallido", "sin_confirmar"];

/** Estados que prueban que el mensaje salió. */
export const ESTADOS_SALIDA: readonly string[] = ["enviado", "entregado", "leido"];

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

/** Horas de la ventana de servicio de los canales que la tienen. */
export const VENTANA_WA_HORAS = 24;

/** Modo de atención. */
export type ModoAtencion = (typeof MODOS)[number];

/** Número o bot del negocio que atiende; (`canal`, `icuenta`) pertenece a UNA sola empresa. */
export type Canal = FilaId & FilaCreada & FilaEmpresa & { canal: CanalAtencion; icuenta: string; nombre: string; cuenta: string | null; modo: ModoAtencion; bactivo: boolean; jdata: unknown };

/** Cliente final tal como lo expone el canal. */
export type ClienteAtencion = FilaId & FilaEmpresa & { icanal: string; iexterno: string; nombre: string | null; username: string | null; idioma: string | null; jetiquetas: string[] | null; icontacto: string | null; jdata: unknown; fhprimero: string; fhultimo: string };

/** Chat = un cliente en un canal; `codigo` (4 dígitos) con el id da acceso al enlace de calificación. `modo` null hereda el del canal. */
export type ChatAtencion = FilaId & FilaCreada & FilaEmpresa & { icanal: string; icliente: string; modo: ModoAtencion | null; codigo: string; estado: (typeof ESTADOS_CHAT)[number]; fhventana: string | null; fhultimo: string };

/** Por qué no salió un mensaje. */
export type MotivoFallo = (typeof MOTIVOS_FALLO)[number];

/** Qué pasó con una propuesta. */
export type DesenlacePropuesta = (typeof DESENLACES)[number];

/** Lo que queda escrito de un envío que no terminó bien. */
export type FalloEntrega = { estado: "fallido" | "sin_confirmar"; error: string; motivo: MotivoFallo };

/** Cómo quedó un envío: su parte (`orden`), el id que le dio el canal y la hora, o por qué no salió. */
export type ResultadoEntrega = { orden?: number; iexterno?: string | null; fh?: string; error?: string; motivo?: MotivoFallo };

/** La cabecera con la que se guarda un mensaje. */
export type CabeceraMensaje = FilaId & FilaEmpresa & Pick<MensajeAtencion, "ichat" | "direccion" | "origen" | "iusuario" | "estado" | "intentos" | "fhintento" | "fhenvio" | "fhcre"> & { tipo?: MensajeAtencion["tipo"]; jcrudo?: unknown };

/** Lo que acompaña a un mensaje y no es su contenido: sus envíos y de dónde salió. */
export type ExtrasMensaje = { entregas?: (Pick<Entrega, "orden" | "intento" | "estado"> & Partial<Entrega>)[]; propuesta?: Partial<NonNullable<MensajeAtencion["propuesta"]>>; fuentes?: Propuesta["fuentes"] };

/** Hasta cuándo se le puede contestar a un cliente: `fhvence` son 24 h (`ventanaHoras`) desde lo último que escribió. */
export type VentanaChat = { ichat: string; fhcliente: string | null; fhvence: string | null; vencida: boolean };

/** Qué mensaje se vuelve a intentar. */
export type ReintentarInput = FilaId;

/** Cómo quedó el reintento; `reintentado: false` = ya no estaba por reintentar y `mensaje` dice cómo está. */
export type ReintentoResultado = { reintentado: boolean; mensaje: MensajeAtencion };

/** Detalle de un cambio de estado que avisa el canal: de qué envío habla, a qué hora fue y, en un `fallido`, por qué. */
export type AvanceEstado = { iexterno?: string; fh?: string; error?: string | null; motivo?: MotivoFallo };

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
export type SalienteInput = z.infer<typeof ZSaliente>;

/** Ejemplo de entrenamiento: lo propuesto, lo corregido o el error reportado, con el contexto de la conversación. */
export type Entrenamiento = FilaId & FilaCreada & FilaEmpresa & FilaAutor & { ichat: string; iborrador: string; clase: (typeof CLASES_ENTRENAMIENTO)[number]; propuesto: string | null; corregido: string | null; motivo: string | null; jcontexto: unknown };

/** Calificación del cliente final a un mensaje (1 a 5) con motivos. */
export type CalificacionAtencion = FilaId & FilaCreada & FilaEmpresa & { ichat: string; imensaje: string; valor: number; jmotivos: string[] | null; comentario: string | null };

/** Configuración del plugin. */
export type AtencionConfig = { plazoCalificacionDias?: number; ventanaHoras?: number; maxIntentosCodigo?: number; canales?: CanalInput[]};

/** Alta de un canal del negocio. */
export type CanalInput = FilaEmpresa & { canal: CanalAtencion; icuenta: string; nombre: string; cuenta?: string | null; modo?: ModoAtencion};

/** Un mensaje que llega del canal (lo entrega el gateway tras verificar la firma). `elige` = la opción que tocó; `crudo` = lo que mandó el canal y no tiene columna. */
export type EntranteInput = z.infer<typeof ZEntrante>;

/** Resultado de registrar un entrante: `canal` null si la cuenta no está vinculada (nada se guarda). */
export type EntranteResultado = { nuevo: boolean; canal: Canal | null; chat: ChatAtencion | null; mensaje: MensajeAtencion | null; modo: ModoAtencion | null };

/** Envío de un mensaje a un chat. `origen` `bot` solo en modo auto o al aprobar una propuesta. */
export type EnviarAtencionInput = z.infer<typeof ZEnviarAtencion>;

/** Propuesta del bot: en `auto` se envía sola; en `entrenamiento` espera la decisión del humano. */
export type ProponerInput = z.infer<typeof ZProponer>;

/** Qué se hizo con lo que propuso el bot: se envió (`mensaje`) o quedó esperando (`propuesta`). */
export type PropuestaResultado = { enviado: boolean; mensaje: MensajeAtencion | null; propuesta: MensajeAtencion | null };

/** Cómo resuelve el humano una propuesta. */
export type ResolverPropuestaInput = FilaId & { accion: (typeof ACCIONES_PROPUESTA)[number]; texto?: string | null; motivo?: string | null};

/** Cómo quedó: la propuesta resuelta, lo que se envió y el ejemplo guardado. */
export type ResolverResultado = { propuesta: MensajeAtencion; mensaje: MensajeAtencion | null; entrenamiento: Entrenamiento | null };

/** Cambio de modo por chat o por canal. */
export type ModoInput = { ichat?: string; icanal?: string; modo: ModoAtencion | null };

/** Lo que ve el cliente final en el enlace de calificación. */
export type VistaCalificacion = { ichat: string; plazoDias: number; mensajes: { id: string; texto: string | null; tipo: MensajeAtencion["tipo"]; origen: MensajeAtencion["origen"]; fhcre: string; calificacion: number | null; vigente: boolean }[] };

/** Calificación enviada por el cliente final. */
export type CalificarAtencionInput = { ichat: string; codigo: string; imensaje: string; valor: number; motivos?: string[]; comentario?: string | null};

/** Sesión aportada por el consumidor: quién es y en qué empresa actúa. */
export type ContextoAtencion = FilaEmpresa & FilaAutor & { rol?: string};

/** El servicio `contexto`: resuelve la sesión HTTP (quién es y en qué empresa actúa). */
export type ServicioContextoAtencion = (req: Request, sesion: { id?: string } | null | undefined) => Promise<ContextoAtencion> | ContextoAtencion;
/** El servicio `entregar`: manda al canal real las partes `pendiente` de `mensaje.entregas` y devuelve cómo quedó cada envío. */
export type ServicioEntregarAtencion = (canal: Canal, cliente: ClienteAtencion, mensaje: MensajeAtencion) => Promise<ResultadoEntrega | ResultadoEntrega[] | void> | ResultadoEntrega | ResultadoEntrega[] | void;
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
export type ControladorAtencion = { get(clave: Record<string, unknown>): Promise<Record<string, unknown> | null>; post(fila: Record<string, unknown>): Promise<Record<string, unknown>>; put(fila: Record<string, unknown>): Promise<Record<string, unknown> | null>; delete(clave: Record<string, unknown>): Promise<Record<string, unknown> | null>; query(consulta: QuerySpecShape): Promise<Record<string, unknown>[]>; /** Cambia `sets` en las filas que cumplen `where` (una lista = cualquiera de ellos) y dice cuántas: la comparación y la escritura van juntas. */ change(where: Record<string, unknown>, sets: Record<string, unknown>): Promise<number> };

/** Lo que la lógica necesita del servidor: los controllers de las entidades, el estado, la config y los servicios del consumidor. */
export type AlmacenAtencion = { controllers: Record<string, ControladorAtencion>; state: Record<string, unknown>; cfg: unknown; services: AtencionServicios | undefined };

/** Verbos de servidor del plugin armado. */
export type VerbosAtencion = { registrarCanal(input: CanalInput): Promise<Canal>; canalDe(canal: CanalAtencion, icuenta: string): Promise<Canal | null>; registrarEntrante(input: EntranteInput): Promise<EntranteResultado>; registrarSaliente(input: SalienteInput): Promise<{ nuevo: boolean; mensaje: MensajeAtencion | null }>; enviar(iempresa: string, input: EnviarAtencionInput): Promise<MensajeAtencion>; proponer(iempresa: string, input: ProponerInput): Promise<PropuestaResultado>; resolverPropuesta(iempresa: string, iusuario: string, input: ResolverPropuestaInput): Promise<ResolverResultado>; setModo(iempresa: string, input: ModoInput): Promise<{ actualizados: number }>; chats(iempresa: string, limite?: number): Promise<ChatAtencion[]>; mensajes(iempresa: string, ichat: string, limite?: number, antes?: string): Promise<MensajeAtencion[]>; propuestas(iempresa: string, ichat?: string): Promise<MensajeAtencion[]>; entrenamientos(iempresa: string, limite?: number): Promise<Entrenamiento[]>; vistaCalificacion(ichat: string, codigo: string): Promise<VistaCalificacion>; calificar(input: CalificarAtencionInput): Promise<CalificacionAtencion>; reintentar(iempresa: string, iusuario: string, input: ReintentarInput, ahoraMs?: number): Promise<ReintentoResultado>; ventanas(iempresa: string, ichats: readonly string[], ahoraMs?: number): Promise<VentanaChat[]>; avanzarEstado(id: string, estado: string, extra?: AvanceEstado): Promise<boolean>; fijarHora(id: string, fh: string): Promise<boolean>; marcarInterrumpidos(opciones?: { minutos?: number; ahoraMs?: number }): Promise<InterrumpidosAtencion>; depurarFallidos(opciones?: OpcionesLimpieza): Promise<DepuradosAtencion>; tareas(): { nombre: string; cron: string; handler: () => unknown }[] };

const id = z.string().min(1).max(40);

/** Zod del alta de un canal. */
export const ZCanalAtencion = z.strictObject({ iempresa: z.string().min(1).max(40), canal: z.enum(CANALES_ATENCION), icuenta: z.string().min(1).max(120), nombre: z.string().min(1).max(160), cuenta: z.string().max(160).nullish(), modo: z.enum(MODOS).optional() });

/** Zod de la configuración. */
export const ZAtencionConfig = z.strictObject({ plazoCalificacionDias: z.number().int().min(1).max(365).optional(), ventanaHoras: z.number().int().min(1).max(168).optional(), maxIntentosCodigo: z.number().int().min(1).max(20).optional(), canales: z.array(ZCanalAtencion).optional() });

const ZClienteCanal = z.strictObject({ iexterno: z.string().min(1).max(120), nombre: z.string().max(160).nullish(), username: z.string().max(120).nullish(), idioma: z.string().max(20).nullish() });
const ZFechaCanal = z.iso.datetime({ offset: true });

/** Lo que llega del canal se guarda aunque no se entienda, pero algo tiene que traer. */
const bringsSomething = (m: Partial<Contenido> & { tipo?: unknown; crudo?: unknown; elige?: unknown }): boolean => tieneContenido(m) || m.tipo != null || m.crudo != null || m.elige != null;
const EMPTY_MESSAGE = "El mensaje llegó sin contenido: manda lo que trae o, si no se entiende, el `crudo`";

/** Zod del entrante. */
export const ZEntrante = z.strictObject({ canal: z.enum(CANALES_ATENCION), icuenta: z.string().min(1).max(120), cliente: ZClienteCanal, mensaje: z.strictObject({ ...CAMPOS_CONTENIDO, iexterno: z.string().min(1).max(200), tipo: z.enum(TIPOS_MENSAJE).optional(), fh: ZFechaCanal.optional(), crudo: z.unknown().optional(), elige: z.strictObject({ imensaje: id, orden: z.number().int().min(1), via: z.string().max(20).nullish() }).optional() }).refine(bringsSomething, EMPTY_MESSAGE) });

/** Zod del saliente (un mensaje que el canal ya envió). */
export const ZSaliente = z.strictObject({ canal: z.enum(CANALES_ATENCION), icuenta: z.string().min(1).max(120), cliente: ZClienteCanal, mensaje: z.strictObject({ ...CAMPOS_CONTENIDO, iexterno: z.string().min(1).max(200), origen: z.enum(ORIGENES).optional(), fh: ZFechaCanal.optional(), crudo: z.unknown().optional() }).refine(bringsSomething, EMPTY_MESSAGE) });

/** Zod del envío: el contenido del contrato, a qué chat y quién lo manda. */
export const ZEnviarAtencion = z.strictObject({ ichat: id, ...CAMPOS_CONTENIDO, origen: z.enum(ORIGENES_ENVIO).optional(), iusuario: z.string().max(120).nullish() }).superRefine(reglasContenido);

/** Zod del reintento. */
export const ZReintentar = z.strictObject({ id });

/** Zod de la propuesta del bot: la del contrato, a qué chat va, qué modelo la hizo y cuánto tardó. */
export const ZProponer = z.strictObject({ ichat: id, ...CAMPOS_CONTENIDO, motivo: z.string().max(2000).nullish(), fuentes: z.array(ZFuenteMensaje).max(100).optional(), modelo: z.string().max(120).nullish(), ms: z.number().int().min(0).nullish() }).superRefine(reglasContenido);

/** Zod de resolver una propuesta. */
export const ZResolverPropuesta = z.strictObject({ id, accion: z.enum(ACCIONES_PROPUESTA), texto: z.string().max(8000).nullish(), motivo: z.string().max(2000).nullish() });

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
  procedimientos: ["capacidades", "chats", "mensajes", "ventanas", "enviar", "reintentar", "propuestas", "resolver", "modo", "entrenamientos", "calificacion", "calificar"],
  descripciones: {
    capacidades: "Lo que admite cada canal y sus topes (largo del texto, archivos, opciones).",
    chats: "Los chats de la empresa (con su canal, su cliente y su estado).",
    mensajes: "Los mensajes de los chats (entrantes y salientes).",
    enviar: "Envia un mensaje por un canal, con el tipo que ese canal permita.",
    ventanas: "Hasta cuando se le puede contestar a cada chat (24 h desde lo ultimo que escribio el cliente).",
    reintentar: "Vuelve a mandar un mensaje que no salio, sin crear otro.",
    propuestas: "Las respuestas que propuso el bot y esperan decision (se pueden corregir antes de enviar).",
    resolver: "Resuelve una propuesta: enviar, corregir, reportar o descartar.",
    modo: "El modo de atencion de la empresa (entrenamiento o produccion).",
    entrenamientos: "Los ejemplos de entrenamiento (las respuestas buenas y las corregidas).",
    calificacion: "La calificacion de una conversacion (la nota y su comentario).",
    calificar: "Califica (o recalifica) una conversacion.",
  },
  fichas: {
    enviar: { resumen: "Enviar al chat {ichat} el mensaje: {texto}", delicada: true },
    reintentar: { resumen: "Volver a enviar el mensaje {id}", delicada: true },
    resolver: { resumen: "Resolver la propuesta de respuesta {id} con «{accion}»: {texto}", delicada: true },
    modo: { resumen: "Poner en modo {modo} el chat {ichat} o el canal {icanal}" },
  },
  sinHerramienta: {
    calificar: "La califica el cliente desde su enlace: nadie puede calificar en su nombre.",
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
  { de: "mensaje_textos", a: "com_atencion_mensaje_textos" },
];

/** Lo que hizo la migración del contenido: cuánto pasó a sus tablas y qué mensajes conservan algo en `jcrudo`. */
export type MigracionMensajes = { mensajes: number; propuestas: number; archivos: number; opciones: number; ubicaciones: number; contactos: number; textos: number; crudos: { id: string; claves: string[] }[] };

/** Una fila tal como estaba en la base vieja. */
export type FilaMigrada = Record<string, unknown>;

/** Lo que sale de un contenido viejo: sus filas por entidad, el tipo nuevo y lo que no tiene columna. */
export type ContenidoRepartido = { tipo: string; rows: Record<string, FilaMigrada[]>; crudo: FilaMigrada };
