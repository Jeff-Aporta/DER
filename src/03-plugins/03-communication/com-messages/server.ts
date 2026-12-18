/**
 * Plugin de mensajes (server): el transversal con sus particularidades. aquí sólo hay CABLEADO: los handlers de las
 * rutas, los hooks de entidad, los verbos y la semilla. La LÓGICA (el índice del hilo, el historial de versiones, la
 * paginación por niveles) vive en `fns/messages.ts`; el JSON, en `index.ts`.
 *
 * - `publicar` calcula el índice siguiente del hilo (el hijo libre de la cita) y guarda la primera versión.
 *   El autor (`iusuario`) y la fecha de la versión (`fhcre`) los puede fijar quien publica: si no, la fecha es
 *   la de ahora y el autor, el de la sesión.
 * - `editar` agrega una versión al historial: lo anterior nunca se pierde (la última es la vigente).
 * - `hilo` devuelve el árbol del hilo (primer nivel y respuestas anidadas).
 * - La baja es lógica: `DELETE` marca `bactivo` false y la fila se conserva.
 * - `qtotalrespuestas` cuenta las respuestas anidadas de cada mensaje (columna virtual).
 *
 * ```ts
 * const mensajes = createServer(messagesServer, { db, cfg: {} });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mensajes.md
 */
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { Pojo } from "@Jeff-Aporta/DER/src/01-objects/pojo.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ahora, row, validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { RENAMES_MESSAGES } from "./schemas.ts";
import { ZAttachmentInput, ZEditarMessage, ZPublishMessage, MCP_MESSAGES } from "./schemas.ts";
import type { Attachment, AttachmentInput, EditarMessageInput, LlaveMessage, Message, MessageNode, PageOptions, PageMessages, PublishMessageInput } from "./schemas.ts";
import { editarMessage, threadOfMessages, historyOf, threadMessage, nivelOfThread, optionsOf, publishMessage, referenceOf, referenceOfParent, withdrawMessage } from "./fns/messages.ts";
import { attachmentRow, sourceOf } from "./fns/source.ts";
import { respuestasOfMessage } from "./fns/metrics.ts";
import { messagesPlugin } from "./client.ts";

export * from "./client.ts";
export * from "./fns/messages.ts";
export { createMessages } from "./fns/factory.ts";

/** JSON transversal del server de mensajes: `messagesPlugin` + el hilo, las versiones y los adjuntos. */
export const messagesServer: ServerPluginDef = Obj.insert(messagesPlugin, {
  renombres: RENAMES_MESSAGES,
  mcp: MCP_MESSAGES,
  entities: {
    mensajes: {
      hooks: {
        /** Un texto suelto se guarda como la primera versión del historial. */
        prePost(this: ServerController<Pojo>, m: Message) {
          if (typeof m.jcontenido === "string") m.jcontenido = historyOf(m.jcontenido, ahora());
          if (!m.jcontenido?.length) return "Falta el contenido del mensaje";
          return null;
        },
        /** Editar por CRUD: si llega un texto, se agrega como versión nueva (lo anterior se conserva). */
        async prePut(this: ServerController<Pojo>, m: Message, ctx: ServerCtx) {
          if (typeof m.jcontenido !== "string") return null;
          const actual = await this.get(this.pojo({ tdespacio: m.tdespacio, iref: m.iref, imensaje: m.imensaje }), { ...ctx, include: {} });
          if (!actual) return null;
          const previo = (row(actual) as Message).jcontenido ?? [];
          m.jcontenido = [...previo, ...historyOf(m.jcontenido, ahora())];
          return null;
        },
      },
      actions: {
        /** La baja es lógica: el mensaje se oculta (`bactivo` false) y la fila se conserva. */
        async delete(this: ServerController<Pojo>, m: Message, ctx: ServerCtx) {
          const keys = { tdespacio: m.tdespacio, iref: m.iref, imensaje: m.imensaje };
          const actual = await this.get(this.pojo(keys), { ...ctx, include: {} });
          if (!actual) return null;
          const save = await this.put(this.pojo({ ...keys, bactivo: false }), ctx);
          return save as Message | null;
        },
      },
      computed: { qtotalrespuestas: respuestasOfMessage },
      indexes: [{ columns: ["tdespacio", "iref"], name: "ix_com_mensajes_hilo" }],
      paths: {
        publicar: {
          /** Publica un mensaje: el servidor calcula el índice siguiente del hilo. */
          handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Message> {
            const input = validado<PublishMessageInput>(ZPublishMessage, i.body);
            const session = ctx.session?.id ? String(ctx.session.id) : null;
            return publishMessage(sourceOf(this, ctx), input, session, ahora());
          },
        },
        editar: {
          /** Agrega una versión al historial del mensaje. */
          handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Message> {
            const input = validado<EditarMessageInput>(ZEditarMessage, i.body);
            const pks = i.pks ?? [];
            const llave: LlaveMessage = { tdespacio: String(pks[0] ?? ""), iref: String(pks[1] ?? ""), imensaje: String(pks[2] ?? "") };
            return editarMessage(sourceOf(this, ctx), llave, input, ahora());
          },
        },
        raices: {
          /** Primer nivel del hilo, paginado (lo más reciente primero), con cuántas respuestas tiene cada uno. */
          handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<PageMessages> {
            const { tdespacio, iref } = referenceOf(i.query);
            return nivelOfThread(sourceOf(this, ctx), tdespacio, iref, null, optionsOf(i.query));
          },
        },
        respuestas: {
          /** Respuestas DIRECTAS de un mensaje (`padre`), paginadas: cada nivel se pide aparte, al abrirlo. */
          handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<PageMessages> {
            const { tdespacio, iref, padre: parent } = referenceOfParent(i.query);
            return nivelOfThread(sourceOf(this, ctx), tdespacio, iref, parent, optionsOf(i.query));
          },
        },
        hilo: {
          /** El hilo completo en árbol: el primer nivel y las respuestas anidadas. */
          handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<MessageNode[]> {
            const { tdespacio, iref } = referenceOf(i.query);
            return threadOfMessages(sourceOf(this, ctx), tdespacio, iref);
          },
        },
      },
    },
    adjuntos: {
      hooks: {
        /** La fecha de alta la pone el servidor. */
        prePost(this: ServerController<Pojo>, a: Attachment, ctx: ServerCtx) {
          if (!a.fhcre) a.fhcre = new Date();
          if (!a.iusuario && ctx.session?.id) a.iusuario = String(ctx.session.id);
          return null;
        },
      },
      paths: {
        registrarAdjunto: {
          /** Ficha de un adjunto ya subido al almacén del consumidor (R2): el plugin no mueve bytes. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Attachment> {
            const input = validado<AttachmentInput>(ZAttachmentInput, i.body);
            const ctrl = this.controllers["adjuntos"]!;
            const iusuario = ctx.session?.id ? String(ctx.session.id) : null;
            const save = await ctrl.post(ctrl.pojo(attachmentRow(input, iusuario)), ctx);
            return save as Attachment;
          },
        },
      },
    },
  },
  /** En el server, los verbos son métodos directos (sin HTTP): el consumidor pone su sesión delante. */
  setup(this: ServerPlugin) {
    this["publicar"] = (input: PublishMessageInput) => publishMessage(sourceOf(this, {}), validado<PublishMessageInput>(ZPublishMessage, input), null, ahora());
    this["raices"] = (tdespacio: string, iref: string, options?: PageOptions) => nivelOfThread(sourceOf(this, {}), tdespacio, iref, null, options);
    this["respuestas"] = (tdespacio: string, iref: string, parent: string, options?: PageOptions) => nivelOfThread(sourceOf(this, {}), tdespacio, iref, parent, options);
    this["mensaje"] = (tdespacio: string, iref: string, imensaje: string) => threadMessage(sourceOf(this, {}), tdespacio, iref, imensaje);
    this["retirar"] = (tdespacio: string, iref: string, imensaje: string) => withdrawMessage(sourceOf(this, {}), tdespacio, iref, imensaje);
  },
  /** Crea sus tablas y les suma las columnas nuevas (idempotente): sirve también sin router. */
  async seed(this: ServerPlugin) {
    for (const c of this.list) {
      await c.seed();
      await c.syncSchema();
    }
  },
}) as ServerPluginDef;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `messagesServer` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const mensajesServer = messagesServer;
