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
 * const mensajes = createClient(mensajesPlugin, { baseUrl: "/api", headers: auth.headers });
 * const fila = await mensajes.publicar({ tdespacio: "tks", iref: "42", contenido: "Voy en camino" });
 * await mensajes.hilo("tks", "42");
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mensajes.md
 */
import { administrable, exposed, listar, nonNullable, pk, pks, security, virtual } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { COLUMNAS_ESPACIO, COLUMNAS_MENSAJE } from "@Jeff-Aporta/DER/src/03-plugins/00-common/social.ts";
import { type Adjunto, type EditarMensajeInput, type Mensaje, type MensajeNodo, type PaginaMensajes, type PublicarMensajeInput, ZEditarMensaje, ZPublicarMensaje } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-mensajes/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-mensajes/schemas.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-mensajes/lu/index.ts";

/** JSON transversal de mensajes: la entidad `mensajes` (con su hilo) y la de `adjuntos` (fichas de R2). */
export const mensajesPlugin: PluginDef = {
  name: "mensajes",
  singular: "mensaje",
  plural: "mensajes",
  /** Lo que el plugin publica por MCP (sis-mcp lo lee como `def.mcp`): leer y crear (no editar ni borrar). */
  mcp: { entidades: ["mensajes", "adjuntos"], acciones: ["listar", "ver", "crear"], procedimientos: ["publicar", "raices", "respuestas", "hilo", "registrarAdjunto"] },
  entities: {
    mensajes: {
      name: "@name.mensaje",
      singular: "@singular",
      plural: "@plural",
      table: "com_mensajes",
      exposed,
      administrable,
      security,
      schema: {
        columns: {
          ...COLUMNAS_ESPACIO,
          ...COLUMNAS_MENSAJE,
          qtotalrespuestas: { type: "int", virtual },
        },
      },
      paths: {
        publicar: {
          method: "POST",
          path: "publicar",
          prefix: "plural",
          zod: ZPublicarMensaje,
          returns: "json",
          ops: {
            /** `POST mensajes/publicar`: publica un mensaje; el servidor calcula el índice siguiente del hilo. `iusuario` (el autor) y `fhcre` (la fecha de la versión) son opcionales: si no, la fecha es la de ahora y el autor, el de la sesión. */
            publicar(this: ClientPlugin, input: PublicarMensajeInput): Promise<Mensaje> {
              return this.call<Mensaje>("publicar", input);
            },
          },
        },
        editar: {
          method: "PUT",
          path: "editar",
          prefix: "singular",
          pks,
          zod: ZEditarMensaje,
          returns: "json",
          ops: {
            /** `PUT mensaje/{tdespacio}/{iref}/{imensaje}/editar`: agrega una versión; lo anterior se conserva. `fhcre` fija la fecha de esa versión (si no, la de ahora). */
            editar(this: ClientPlugin, tdespacio: string, iref: string, imensaje: string, input: EditarMensajeInput): Promise<Mensaje> {
              return this.call<Mensaje>("editar", input, { tdespacio, iref, imensaje });
            },
          },
        },
        raices: {
          method: "GET",
          path: "raices",
          prefix: "plural",
          returns: "json",
          ops: {
            /** `GET mensajes/raices?tdespacio=&iref=&page=&pageSize=`: primer nivel paginado, con su conteo de respuestas. */
            raices(this: ClientPlugin, tdespacio: string, iref: string, page = 1, pageSize = 10): Promise<PaginaMensajes> {
              return this.call<PaginaMensajes>("raices", { tdespacio, iref, page, pageSize });
            },
          },
        },
        respuestas: {
          method: "GET",
          path: "respuestas",
          prefix: "plural",
          returns: "json",
          ops: {
            /** `GET mensajes/respuestas?tdespacio=&iref=&padre=&page=&pageSize=`: respuestas directas de un mensaje. */
            respuestas(this: ClientPlugin, tdespacio: string, iref: string, padre: string, page = 1, pageSize = 10): Promise<PaginaMensajes> {
              return this.call<PaginaMensajes>("respuestas", { tdespacio, iref, padre, page, pageSize });
            },
          },
        },
        hilo: {
          method: "GET",
          path: "hilo",
          prefix: "plural",
          returns: "json",
          ops: {
            /** `GET mensajes/hilo?tdespacio=&iref=`: el hilo completo en árbol (primer nivel y respuestas). */
            hilo(this: ClientPlugin, tdespacio: string, iref: string): Promise<MensajeNodo[]> {
              return this.call<MensajeNodo[]>("hilo", { tdespacio, iref });
            },
          },
        },
      },
    },
    adjuntos: {
      name: "@name.adjunto",
      singular: "adjunto",
      plural: "adjuntos",
      table: "com_adjuntos",
      exposed,
      administrable,
      security,
      schema: {
        columns: {
          iadjunto: { type: "string", pk, length: 64, listar },
          nombre: { type: "string", length: 300, nonNullable, listar },
          mime: { type: "string", length: 120, listar },
          bytes: { type: "int", listar },
          clave: { type: "string", length: 400 },
          url: { type: "string", length: 1000 },
          fhcre: { type: "datetime", listar },
          iusuario: { type: "string", length: 120, listar },
          jmeta: { type: "json" },
        },
      },
      paths: {
        registrarAdjunto: {
          method: "POST",
          path: "registrar",
          prefix: "plural",
          returns: "json",
          ops: {
            /** `POST adjuntos/registrar`: ficha de un adjunto ya subido al almacén (R2); devuelve el id. */
            registrarAdjunto(this: ClientPlugin, adjunto: { nombre: string; mime?: string | null; bytes?: number | null; clave?: string | null; url?: string | null}): Promise<Adjunto> {
              return this.call<Adjunto>("registrarAdjunto", adjunto);
            },
          },
        },
      },
    },
  },
};
