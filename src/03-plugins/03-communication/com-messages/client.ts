/**
 * Plugin de mensajes: el JSON TRANSVERSAL. El sistema de conversación que toda entidad puede usar (tiquetes,
 * comentarios de un video, mensajes privados, reseñas de un producto…): el DER es el mismo y lo que cambia es el
 * componente y las reglas del controlador.
 *
 *   mensajes_mensajes (tdespacio, iref, imensaje, jcontenido, indexcita, bactivo, iusuario)
 *   mensajes_adjuntos (iadjunto, nombre, mime, bytes, clave, url, fhcre, iusuario, jmeta)
 *
 * El `imensaje` es el índice en el hilo (`0`, `1`, `10.0`, `10.0.1`…) y el `jcontenido` el historial de versiones
 * (la última es la vigente). Las llaves son abiertas: no hay FK, el sistema mantiene la coherencia.
 * Quien publica puede fijar el autor (`iusuario`) y la fecha de la versión (`fhcre`): lo que llega de otra parte
 * (un chat, un correo) conserva así su hora original.
 *
 * ```ts
 * const mensajes = createClient(messagesPlugin, { baseUrl: "/api", headers: auth.headers });
 * const fila = await mensajes.publicar({ tdespacio: "tks", iref: "42", contenido: "Voy en camino" });
 * await mensajes.hilo("tks", "42");
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mensajes.md
 */
import { administrable, exposed, list, nonNullable, pk, pks, security, virtual } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { COLUMNS_SPACE, COLUMNS_MESSAGE } from "@Jeff-Aporta/DER/src/03-plugins/00-common/client.ts";
import { ZEditarMessage, ZPublishMessage } from "./schemas.ts";
import type { Attachment, EditarMessageInput, Message, MessageNode, PageMessages, PublishMessageInput } from "./schemas.ts";

export * from "./schemas.ts";
export * from "./fns/messages.ts";

/** JSON transversal de mensajes: la entidad `mensajes` (con su hilo) y la de `adjuntos` (fichas de R2). */
export const messagesPlugin: PluginDef = {
  name: "mensajes",
  description: "Sistema de conversación para cualquier entidad: mensajes en hilo con historial de versiones, citas y adjuntos, reutilizable para tiquetes, comentarios o mensajes privados.",
  singular: "mensaje",
  plural: "mensajes",
  groups: {
    hilo: { name: "Hilo de mensajes", description: "Los mensajes de una entidad organizados en árbol, con su historial de versiones." },
    adjuntos: { name: "Adjuntos", description: "Fichas de los archivos que acompañan a los mensajes." },
  },
  entities: {
    mensajes: {
      description: "Mensaje de un hilo sobre una entidad referenciada; el índice ordena el árbol y el contenido guarda el historial de versiones.",
      groups: ["hilo"],
      name: "@name.mensaje",
      singular: "@singular",
      plural: "@plural",
      table: "com_mensajes",
      exposed,
      administrable,
      security,
      schema: {
        description: "Una fila por mensaje (PK espacio, referencia e índice del hilo), sin FK: el sistema mantiene la coherencia.",
        columns: {
          ...COLUMNS_SPACE,
          ...COLUMNS_MESSAGE,
          qtotalrespuestas: { type: "int", virtual, description: "Total de respuestas del mensaje en su hilo; columna virtual calculada, no se guarda." },
        },
      },
      paths: {
        publicar: {
          description: "Publica un mensaje y calcula el índice siguiente del hilo; `iusuario` y `fhcre` son opcionales y, si faltan, el autor es la sesión y la fecha es la de ahora.",
          method: "POST",
          path: "publicar",
          prefix: "plural",
          zod: ZPublishMessage,
          returns: "json",
          action: {
            /** `POST mensajes/publicar`: publica un mensaje; el servidor calcula el índice siguiente del hilo. `iusuario` (el autor) y `fhcre` (la fecha de la versión) son opcionales: si no, la fecha es la de ahora y el autor, el de la sesión. */
            fn: function publicar(this: ClientPlugin, input: PublishMessageInput): Promise<Message> {
              return this.call<Message>("publicar", input);
            },
          },
        },
        editar: {
          description: "Agrega una versión nueva al mensaje conservando las anteriores; `fhcre` fija la fecha de esa versión.",
          method: "PUT",
          path: "editar",
          prefix: "singular",
          pks,
          zod: ZEditarMessage,
          returns: "json",
          action: {
            /** `PUT mensaje/{tdespacio}/{iref}/{imensaje}/editar`: agrega una versión; lo anterior se conserva. `fhcre` fija la fecha de esa versión (si no, la de ahora). */
            fn: function editar(this: ClientPlugin, tdespacio: string, iref: string, imensaje: string, input: EditarMessageInput): Promise<Message> {
              return this.call<Message>("editar", input, { tdespacio, iref, imensaje });
            },
          },
        },
        raices: {
          description: "Lista paginada del primer nivel del hilo de una entidad, con el conteo de respuestas de cada mensaje.",
          method: "GET",
          path: "raices",
          prefix: "plural",
          returns: "json",
          action: {
            /** `GET mensajes/raices?tdespacio=&iref=&page=&pageSize=`: primer nivel paginado, con su conteo de respuestas. */
            fn: function raices(this: ClientPlugin, tdespacio: string, iref: string, page = 1, pageSize = 10): Promise<PageMessages> {
              return this.call<PageMessages>("raices", { tdespacio, iref, page, pageSize });
            },
          },
        },
        respuestas: {
          description: "Lista paginada de las respuestas directas de un mensaje padre.",
          method: "GET",
          path: "respuestas",
          prefix: "plural",
          returns: "json",
          action: {
            /** `GET mensajes/respuestas?tdespacio=&iref=&padre=&page=&pageSize=`: respuestas directas de un mensaje. */
            fn: function respuestas(this: ClientPlugin, tdespacio: string, iref: string, parent: string, page = 1, pageSize = 10): Promise<PageMessages> {
              return this.call<PageMessages>("respuestas", { tdespacio, iref, padre: parent, page, pageSize });
            },
          },
        },
        hilo: {
          description: "Devuelve el hilo completo de una entidad en árbol, con el primer nivel y sus respuestas.",
          method: "GET",
          path: "hilo",
          prefix: "plural",
          returns: "json",
          action: {
            /** `GET mensajes/hilo?tdespacio=&iref=`: el hilo completo en árbol (primer nivel y respuestas). */
            fn: function hilo(this: ClientPlugin, tdespacio: string, iref: string): Promise<MessageNode[]> {
              return this.call<MessageNode[]>("hilo", { tdespacio, iref });
            },
          },
        },
      },
    },
    adjuntos: {
      description: "Ficha de un archivo adjunto ya subido al almacén (R2), con su nombre, tipo, tamaño y ubicación.",
      groups: ["adjuntos"],
      name: "@name.adjunto",
      singular: "adjunto",
      plural: "adjuntos",
      table: "com_adjuntos",
      exposed,
      administrable,
      security,
      schema: {
        description: "Fichas de adjuntos: los datos del archivo guardado, no el archivo en sí.",
        columns: {
          iadjunto: { type: "string", pk, length: 64, listar: list, description: "Identificador único del adjunto." },
          nombre: { type: "string", length: 300, nonNullable, listar: list, description: "Nombre del archivo adjunto." },
          mime: { type: "string", length: 120, listar: list, description: "Tipo MIME del archivo adjunto." },
          bytes: { type: "int", listar: list, description: "Tamaño del archivo adjunto en bytes." },
          clave: { type: "string", length: 400, description: "Clave del objeto en el almacén (R2) donde está el archivo." },
          url: { type: "string", length: 1000, description: "Dirección desde la que se puede descargar el archivo." },
          fhcre: { type: "datetime", listar: list, description: "Fecha y hora en que se registró la ficha del adjunto." },
          iusuario: { type: "string", length: 120, listar: list, description: "Usuario que registró el adjunto." },
          jmeta: { type: "json", description: "Metadatos libres del adjunto en JSON." },
        },
      },
      paths: {
        registrarAdjunto: {
          description: "Registra la ficha de un adjunto ya subido al almacén (R2) y devuelve su identificador.",
          method: "POST",
          path: "registrar",
          prefix: "plural",
          returns: "json",
          action: {
            /** `POST adjuntos/registrar`: ficha de un adjunto ya subido al almacén (R2); devuelve el id. */
            fn: function registrarAdjunto(this: ClientPlugin, attachment: { nombre: string; mime?: string | null; bytes?: number | null; clave?: string | null; url?: string | null}): Promise<Attachment> {
              return this.call<Attachment>("registrarAdjunto", attachment);
            },
          },
        },
      },
    },
  },
};

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `messagesPlugin` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const mensajesPlugin = messagesPlugin;
