/**
 * Tipos y Zod del plugin de mensajes: el sistema de conversación transversal (comentarios, mensajes privados,
 * reseñas… es el mismo DER con otro componente).
 *
 * Un mensaje vive en un `tdespacio` (el tipo de contexto: `tks`, `privado`, `video`…) y apunta a una `iref` (el id de
 * la entidad comentada). Su `imensaje` es el índice en el hilo: `0`, `1`… en el primer nivel; la respuesta a `10` es
 * `10.0`, `10.1`… y la respuesta a `10.0` es `10.0.0`. El `jcontenido` guarda el historial de versiones (la última es
 * la vigente) y el `indexcita` el índice del mensaje citado.
 *
 * Aquí viven también los TIPOS de la lógica (`fns/`) y las CONSTANTES que usa el server (el SQL de la columna
 * virtual `qtotalrespuestas`): este fichero no tiene lógica de negocio.
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mensajes.md
 */
import { z } from "zod";

import type { ConName, McpPluginDef, RefSlow, TableRename } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ZRefSlow } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ContentMessage } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";

/** Fila de un mensaje. */
export type Message = RefSlow & { imensaje: string; jcontenido: ContentMessage | null; indexcita: string | null; bactivo: boolean; iusuario: string | null; qtotalrespuestas: number | null };
/** @deprecated Renombrado a `Message` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Mensaje = Message;


/** Mensaje con sus respuestas (el árbol que pinta el componente). */
export type MessageNode = Message & { hijos: MessageNode[] };
/** @deprecated Renombrado a `MessageNode` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type MensajeNodo = MessageNode;


/** Datos para publicar un mensaje. */
export type PublishMessageInput = RefSlow & { contenido: string; indexcita?: string | null; adjuntos?: string[]; iusuario?: string | null; fhcre?: string | null};
/** @deprecated Renombrado a `PublishMessageInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PublicarMensajeInput = PublishMessageInput;


/** Datos para editar un mensaje (se agrega una versión; lo anterior se conserva). */
export type EditarMessageInput = { contenido: string; adjuntos?: string[]; fhcre?: string | null};
/** @deprecated Renombrado a `EditarMessageInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type EditarMensajeInput = EditarMessageInput;


/** Fila de un adjunto (los bytes los mueve el almacén del consumidor; aquí solo la ficha). */
export type Attachment = ConName & { iadjunto: string; mime: string | null; bytes: number | null; clave: string | null; url: string | null; fhcre: Date | null; iusuario: string | null; jmeta: unknown };
/** @deprecated Renombrado a `Attachment` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Adjunto = Attachment;


/** Datos para registrar un adjunto ya subido al almacén. */
export type AttachmentInput = { nombre: string; mime?: string | null; bytes?: number | null; clave?: string | null; url?: string | null; jmeta?: unknown};
/** @deprecated Renombrado a `AttachmentInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type AdjuntoInput = AttachmentInput;


/** La llave de un mensaje: el espacio, la referencia y su índice en el hilo. */
export type LlaveMessage = RefSlow & { imensaje: string };
/** @deprecated Renombrado a `LlaveMessage` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type LlaveMensaje = LlaveMessage;


/** Consulta de filas que pide la lógica del hilo (la resuelve el controller del server). */
export type QueryMessages = { where: Record<string, unknown>; select?: string[]; pageSize?: number };
/** @deprecated Renombrado a `QueryMessages` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type ConsultaMensajes = QueryMessages;


/** La fuente de datos de la lógica del hilo: la implementa el server con su controller (la lógica no sabe de SQL). */
export type SourceMessages = { consultar(query: QueryMessages): Promise<Message[]>; leer(llave: LlaveMessage): Promise<Message | null>; crear(message: Message): Promise<Message>; actualizar(llave: LlaveMessage, changes: Partial<Message>): Promise<Message> };
/** @deprecated Renombrado a `SourceMessages` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type FuenteMensajes = SourceMessages;


/** Página y tamaño ya saneados. */
export type Page = { page: number; pageSize: number };
/** @deprecated Renombrado a `Page` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type Pagina = Page;


/** Zod de la fecha de una versión de mensaje (ISO: `2026-11-13T10:00:00.000Z`). */
export const ZDateMessage = z.string().min(4).max(40).regex(/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/, "La fecha debe ser ISO (AAAA-MM-DDTHH:MM)")
/** @deprecated Renombrado a `ZDateMessage` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZFechaMensaje = ZDateMessage;
;
/** Zod de la publicación de un mensaje. */
export const ZPublishMessage = ZRefSlow.extend({ contenido: z.string().min(1).max(100000), indexcita: z.string().max(300).nullable().optional(), adjuntos: z.array(z.string().max(64)).max(20).optional(), iusuario: z.string().min(1).max(120).nullable().optional(), fhcre: ZDateMessage.nullable().optional() })
/** @deprecated Renombrado a `ZPublishMessage` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZPublicarMensaje = ZPublishMessage;
;
/** Zod de la edición de un mensaje. */
export const ZEditarMessage = z.strictObject({ contenido: z.string().min(1).max(100000), adjuntos: z.array(z.string().max(64)).max(20).optional(), fhcre: ZDateMessage.nullable().optional() })
/** @deprecated Renombrado a `ZEditarMessage` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZEditarMensaje = ZEditarMessage;
;
/** Zod del registro de un adjunto. */
export const ZAttachmentInput = z.strictObject({ nombre: z.string().min(1).max(300), mime: z.string().max(120).nullable().optional(), bytes: z.number().int().nonnegative().nullable().optional(), clave: z.string().max(400).nullable().optional(), url: z.string().max(1000).nullable().optional(), jmeta: z.unknown().optional() })
/** @deprecated Renombrado a `ZAttachmentInput` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ZAdjuntoInput = ZAttachmentInput;
;

/** Comentario de una página de raíces o de respuestas: el mensaje + cuántas respuestas directas tiene (para el «Ver N respuestas»). */
export type MessageConRespuestas = Message & { respuestas: number };
/** @deprecated Renombrado a `MessageConRespuestas` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type MensajeConRespuestas = MessageConRespuestas;


/** Página de mensajes (raíces o respuestas de un padre): carga por niveles, nunca el árbol entero. */
export type PageMessages = { filas: MessageConRespuestas[]; total: number; page: number; pageSize: number };
/** @deprecated Renombrado a `PageMessages` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type PaginaMensajes = PageMessages;


/** Opciones de paginación de raíces y respuestas. */
export type PageOptions = { page?: number; pageSize?: number};

/** Verbos de servidor de mensajes (sin HTTP): el consumidor pone su propia sesión delante. */
export type VerbsMessages = { publicar(input: PublishMessageInput): Promise<Message>; raices(tdespacio: string, iref: string, opciones?: PageOptions): Promise<PageMessages>; respuestas(tdespacio: string, iref: string, parent: string, opciones?: PageOptions): Promise<PageMessages>; retirar(tdespacio: string, iref: string, imensaje: string): Promise<Message | null>; mensaje(tdespacio: string, iref: string, imensaje: string): Promise<Message | null> };
/** @deprecated Renombrado a `VerbsMessages` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type VerbosMensajes = VerbsMessages;


/** Tamaño de página por defecto (raíces y respuestas). */
export const PAGE_POR_DEFAULT = 10
/** @deprecated Renombrado a `PAGE_POR_DEFAULT` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const PAGINA_POR_DEFECTO = PAGE_POR_DEFAULT;
;
/** Tamaño máximo de página (raíces y respuestas). */
export const PAGE_MAXIMA = 100
/** @deprecated Renombrado a `PAGE_MAXIMA` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const PAGINA_MAXIMA = PAGE_MAXIMA;
;

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_MESSAGES: McpPluginDef = {
  entidades: ["mensajes", "adjuntos"],
  acciones: ["listar", "ver", "crear"],
  procedimientos: ["publicar", "raices", "respuestas", "hilo", "registrarAdjunto"],
  descripciones: {
    publicar: "Publica un mensaje en el hilo de una entidad (el servidor calcula el indice siguiente).",
    raices: "El primer nivel del hilo, paginado, con el conteo de respuestas de cada mensaje.",
    respuestas: "Las respuestas directas de un mensaje (un nivel del hilo), paginadas.",
    hilo: "El hilo completo en arbol (el primer nivel y las respuestas anidadas).",
    registrarAdjunto: "Registra la ficha de un adjunto ya subido al almacen (devuelve su id).",
  },
}
/** @deprecated Renombrado a `MCP_MESSAGES` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const MCP_MENSAJES = MCP_MESSAGES;
;

/** Los renombres de las tablas de este plugin (los nombres viejos): los aplica el router al sembrar (idempotentes). */
export const RENAMES_MESSAGES: readonly TableRename[] = [
  { de: "mensajes_mensajes", a: "com_mensajes" },
  { de: "mensajes_adjuntos", a: "com_adjuntos" },
]
/** @deprecated Renombrado a `RENAMES_MESSAGES` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const RENOMBRES_MENSAJES = RENAMES_MESSAGES;
;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `PageOptions` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type OptionsPage = PageOptions;
/** @deprecated Renombrado a `OptionsPage` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export type OpcionesPagina = OptionsPage;

