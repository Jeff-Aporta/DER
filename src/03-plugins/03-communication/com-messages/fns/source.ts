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
import { fila } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { Adjunto, AdjuntoInput, ConsultaMensajes, FuenteMensajes, LlaveMensaje, Mensaje } from "../schemas.ts";

/**
 * La fuente de datos de la lógica del hilo: el controller de la entidad `mensajes` (el server habla SQL; la lógica
 * no sabe de él). Las filas vuelven planas (sin POJO) para que la lógica sólo vea `Mensaje`.
 */
export function fuenteDe(plugin: ServerPlugin, ctx: Partial<ServerCtx>): FuenteMensajes {
  const c = plugin.controllers["mensajes"]!;
  return {
    async consultar(consulta: ConsultaMensajes): Promise<Mensaje[]> {
      const q = { where: consulta.where, ...(consulta.select === undefined ? {} : { select: consulta.select }), pageSize: consulta.pageSize ?? c.entity.maxPageSize };
      const filas = await c.query(q, { ...ctx, include: {} });
      return filas.map((f) => fila(f) as Mensaje);
    },
    async leer(llave: LlaveMensaje): Promise<Mensaje | null> {
      const p = await c.get(c.pojo({ tdespacio: llave.tdespacio, iref: llave.iref, imensaje: llave.imensaje }), { ...ctx, include: {} });
      return p ? (fila(p) as Mensaje) : null;
    },
    async crear(mensaje: Mensaje): Promise<Mensaje> {
      const p = await c.post(c.pojo({ tdespacio: mensaje.tdespacio, iref: mensaje.iref, imensaje: mensaje.imensaje, jcontenido: mensaje.jcontenido, indexcita: mensaje.indexcita, bactivo: mensaje.bactivo, iusuario: mensaje.iusuario }), { ...ctx, include: {} });
      return fila(p) as Mensaje;
    },
    async actualizar(llave: LlaveMensaje, cambios: Partial<Mensaje>): Promise<Mensaje> {
      const p = await c.put(c.pojo({ tdespacio: llave.tdespacio, iref: llave.iref, imensaje: llave.imensaje, ...cambios }), { ...ctx, include: {} });
      if (!p) throw new NotFoundError("El mensaje no existe");
      return fila(p) as Mensaje;
    },
  };
}

/** La fila de un adjunto ya subido al almacén del consumidor (R2): el plugin no mueve bytes. */
export function attachmentRow(input: AdjuntoInput, iusuario: string | null): Adjunto {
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
export const filaDeAdjunto = attachmentRow;
