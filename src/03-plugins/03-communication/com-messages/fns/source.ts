/**
 * fns/source.ts (plugin de mensajes) — el PUENTE con el server: la fuente de datos que usa la lógica del hilo (el
 * controller real de la entidad `mensajes`) y la fila de un adjunto. La lógica vive en `fns/messages.ts`; el
 * `server.ts` sólo cablea.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mensajes.md
 */
import { NotFoundError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { row } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { Attachment, AttachmentInput, QueryMessages, SourceMessages, LlaveMessage, Message } from "../schemas.ts";

/**
 * La fuente de datos de la lógica del hilo: el controller de la entidad `mensajes` (el server habla SQL; la lógica
 * no sabe de él). Las filas vuelven planas (sin POJO) para que la lógica sólo vea `Mensaje`.
 */
export function sourceOf(plugin: ServerPlugin, ctx: Partial<ServerCtx>): SourceMessages {
  const c = plugin.controllers["mensajes"]!;
  return {
    async consultar(query: QueryMessages): Promise<Message[]> {
      const q = { where: query.where, ...(query.select === undefined ? {} : { select: query.select }), pageSize: query.pageSize ?? c.entity.maxPageSize };
      const rows = await c.query(q, { ...ctx, include: {} });
      return rows.map((f) => row(f) as Message);
    },
    async leer(llave: LlaveMessage): Promise<Message | null> {
      const p = await c.get(c.pojo({ tdespacio: llave.tdespacio, iref: llave.iref, imensaje: llave.imensaje }), { ...ctx, include: {} });
      return p ? (row(p) as Message) : null;
    },
    async crear(message: Message): Promise<Message> {
      const p = await c.post(c.pojo({ tdespacio: message.tdespacio, iref: message.iref, imensaje: message.imensaje, jcontenido: message.jcontenido, indexcita: message.indexcita, bactivo: message.bactivo, iusuario: message.iusuario }), { ...ctx, include: {} });
      return row(p) as Message;
    },
    async actualizar(llave: LlaveMessage, changes: Partial<Message>): Promise<Message> {
      const p = await c.put(c.pojo({ tdespacio: llave.tdespacio, iref: llave.iref, imensaje: llave.imensaje, ...changes }), { ...ctx, include: {} });
      if (!p) throw new NotFoundError("El mensaje no existe");
      return row(p) as Message;
    },
  };
}
/** @deprecated Renombrado a `sourceOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const fuenteDe = sourceOf;


/** La fila de un adjunto ya subido al almacén del consumidor (R2): el plugin no mueve bytes. */
export function attachmentRow(input: AttachmentInput, iusuario: string | null): Attachment {
  return {
    iadjunto: crypto.randomUUID(),
    nombre: input.nombre,
    mime: input.mime ?? null,
    bytes: input.bytes ?? null,
    clave: input.clave ?? null,
    url: input.url ?? null,
    fhcre: new Date(),
    iusuario,
    jmeta: input.jmeta ?? null,
  };
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `attachmentRow` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rowOfAttachment = attachmentRow
/** @deprecated Renombrado a `rowOfAttachment` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const filaDeAdjunto = rowOfAttachment;
;
