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

import type { ConNombre, McpPluginDef, RefDespacio, RenombreTabla } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ZRefDespacio } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ContenidoMensaje } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";

/** Fila de un mensaje. */
export type Mensaje = RefDespacio & { imensaje: string; jcontenido: ContenidoMensaje | null; indexcita: string | null; bactivo: boolean; iusuario: string | null; qtotalrespuestas: number | null };

/** Mensaje con sus respuestas (el árbol que pinta el componente). */
export type MensajeNodo = Mensaje & { hijos: MensajeNodo[] };

/** Datos para publicar un mensaje. */
export type PublicarMensajeInput = RefDespacio & { contenido: string; indexcita?: string | null; adjuntos?: string[]; iusuario?: string | null; fhcre?: string | null};

/** Datos para editar un mensaje (se agrega una versión; lo anterior se conserva). */
export type EditarMensajeInput = { contenido: string; adjuntos?: string[]; fhcre?: string | null};

/** Fila de un adjunto (los bytes los mueve el almacén del consumidor; aquí solo la ficha). */
export type Adjunto = ConNombre & { iadjunto: string; mime: string | null; bytes: number | null; clave: string | null; url: string | null; fhcre: Date | null; iusuario: string | null; jmeta: unknown };

/** Datos para registrar un adjunto ya subido al almacén. */
export type AdjuntoInput = { nombre: string; mime?: string | null; bytes?: number | null; clave?: string | null; url?: string | null; jmeta?: unknown};

/** La llave de un mensaje: el espacio, la referencia y su índice en el hilo. */
export type LlaveMensaje = RefDespacio & { imensaje: string };

/** Consulta de filas que pide la lógica del hilo (la resuelve el controller del server). */
export type ConsultaMensajes = { where: Record<string, unknown>; select?: string[]; pageSize?: number };

/** La fuente de datos de la lógica del hilo: la implementa el server con su controller (la lógica no sabe de SQL). */
export type FuenteMensajes = { consultar(consulta: ConsultaMensajes): Promise<Mensaje[]>; leer(llave: LlaveMensaje): Promise<Mensaje | null>; crear(mensaje: Mensaje): Promise<Mensaje>; actualizar(llave: LlaveMensaje, cambios: Partial<Mensaje>): Promise<Mensaje> };

/** Página y tamaño ya saneados. */
export type Pagina = { page: number; pageSize: number };

/** Zod de la fecha de una versión de mensaje (ISO: `2026-11-13T10:00:00.000Z`). */
export const ZFechaMensaje = z.string().min(4).max(40).regex(/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/, "La fecha debe ser ISO (AAAA-MM-DDTHH:MM)");
/** Zod de la publicación de un mensaje. */
export const ZPublicarMensaje = ZRefDespacio.extend({ contenido: z.string().min(1).max(100000), indexcita: z.string().max(300).nullable().optional(), adjuntos: z.array(z.string().max(64)).max(20).optional(), iusuario: z.string().min(1).max(120).nullable().optional(), fhcre: ZFechaMensaje.nullable().optional() });
/** Zod de la edición de un mensaje. */
export const ZEditarMensaje = z.strictObject({ contenido: z.string().min(1).max(100000), adjuntos: z.array(z.string().max(64)).max(20).optional(), fhcre: ZFechaMensaje.nullable().optional() });
/** Zod del registro de un adjunto. */
export const ZAdjuntoInput = z.strictObject({ nombre: z.string().min(1).max(300), mime: z.string().max(120).nullable().optional(), bytes: z.number().int().nonnegative().nullable().optional(), clave: z.string().max(400).nullable().optional(), url: z.string().max(1000).nullable().optional(), jmeta: z.unknown().optional() });

/** Comentario de una página de raíces o de respuestas: el mensaje + cuántas respuestas directas tiene (para el «Ver N respuestas»). */
export type MensajeConRespuestas = Mensaje & { respuestas: number };

/** Página de mensajes (raíces o respuestas de un padre): carga por niveles, nunca el árbol entero. */
export type PaginaMensajes = { filas: MensajeConRespuestas[]; total: number; page: number; pageSize: number };

/** Opciones de paginación de raíces y respuestas. */
export type OpcionesPagina = { page?: number; pageSize?: number};

/** Verbos de servidor de mensajes (sin HTTP): el consumidor pone su propia sesión delante. */
export type VerbosMensajes = { publicar(input: PublicarMensajeInput): Promise<Mensaje>; raices(tdespacio: string, iref: string, opciones?: OpcionesPagina): Promise<PaginaMensajes>; respuestas(tdespacio: string, iref: string, padre: string, opciones?: OpcionesPagina): Promise<PaginaMensajes>; retirar(tdespacio: string, iref: string, imensaje: string): Promise<Mensaje | null>; mensaje(tdespacio: string, iref: string, imensaje: string): Promise<Mensaje | null> };

/** Tamaño de página por defecto (raíces y respuestas). */
export const PAGINA_POR_DEFECTO = 10;
/** Tamaño máximo de página (raíces y respuestas). */
export const PAGINA_MAXIMA = 100;

/** Lo que el plugin publica por MCP (lo declara su `server.ts`): lo que el modelo puede listar y llamar. */
export const MCP_MENSAJES: McpPluginDef = {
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
  fichas: {
    mensajes_crear: { resumen: "Publicar en {tdespacio} {iref}: {jcontenido}", delicada: true },
    publicar: { resumen: "Publicar en {tdespacio} {iref}: {contenido}", delicada: true },
  },
  sinHerramienta: {
    adjuntos_crear: "La ficha de un adjunto la crea la pantalla que sube el archivo.",
    registrarAdjunto: "La ficha de un adjunto la crea la pantalla que sube el archivo.",
  },
};

/** Los renombres de las tablas de este plugin (los nombres viejos): los aplica el router al sembrar (idempotentes). */
export const RENOMBRES_MENSAJES: readonly RenombreTabla[] = [
  { de: "mensajes_mensajes", a: "com_mensajes" },
  { de: "mensajes_adjuntos", a: "com_adjuntos" },
];
