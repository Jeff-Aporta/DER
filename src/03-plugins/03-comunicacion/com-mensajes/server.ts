/**
 * Plugin de mensajes (server): el transversal con sus particularidades. aquí sólo hay CABLEADO: los handlers de las
 * rutas, los hooks de entidad, los verbos y la semilla. La LÓGICA (el índice del hilo, el historial de versiones, la
 * paginación por niveles) vive en `lu.ts`; el JSON, en `index.ts`.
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
 * const mensajes = createServer(mensajesServer, { db, cfg: {} });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/mensajes.md
 */
import { NotFoundError, Obj, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { Pojo } from "@Jeff-Aporta/DER/src/01-objects/pojo.ts";
import type { ServerController } from "@Jeff-Aporta/DER/src/02-controllers/server/controller.ts";
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef, ServerPluginRuntime } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ahora, fila, validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/tablas.ts";
import { type Adjunto, type AdjuntoInput, type ConsultaMensajes, type EditarMensajeInput, type FuenteMensajes, type LlaveMensaje, type Mensaje, type MensajeNodo, type OpcionesPagina, type PaginaMensajes, type PublicarMensajeInput, type VerbosMensajes, ZAdjuntoInput, ZEditarMensaje, ZPublicarMensaje, MCP_MENSAJES } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-mensajes/schemas.ts";
import { editarMensaje, hiloDeMensajes, historialDe, mensajeDeHilo, nivelDelHilo, publicarMensaje, retirarMensaje } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-mensajes/lu/index.ts";
import { respuestasDeMensaje } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-mensajes/lu/metricas.ts";
import { mensajesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-mensajes/index.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-mensajes/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-mensajes/lu/index.ts";

/**
 * La fuente de datos de la lógica del hilo: el controller de la entidad `mensajes` (el server habla SQL; `lu.ts`
 * no sabe de él). Las filas vuelven planas (sin POJO) para que la lógica sólo vea `Mensaje`.
 */
function fuenteDe(plugin: ServerPlugin, ctx: Partial<ServerCtx>): FuenteMensajes {
  const c = plugin.controllers["mensajes"]!;
  return {
    async consultar(consulta: ConsultaMensajes): Promise<Mensaje[]> {
      const filas = await c.query({ where: consulta.where, select: consulta.select, pageSize: consulta.pageSize ?? c.entity.maxPageSize }, { ...ctx, include: {} });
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

/** JSON transversal del server de mensajes: `mensajesPlugin` + el hilo, las versiones y los adjuntos. */
export const mensajesServer: ServerPluginDef = Obj.insert(mensajesPlugin, {
  mcp: MCP_MENSAJES,
  entities: {
    mensajes: {
      hooks: {
        /** Un texto suelto se guarda como la primera versión del historial. */
        prePost(this: ServerController<Pojo>, m: Mensaje) {
          if (typeof m.jcontenido === "string") m.jcontenido = historialDe(m.jcontenido, ahora());
          if (!m.jcontenido?.length) return "Falta el contenido del mensaje";
          return null;
        },
        /** Editar por CRUD: si llega un texto, se agrega como versión nueva (lo anterior se conserva). */
        async prePut(this: ServerController<Pojo>, m: Mensaje, ctx: ServerCtx) {
          if (typeof m.jcontenido !== "string") return null;
          const actual = await this.get(this.pojo({ tdespacio: m.tdespacio, iref: m.iref, imensaje: m.imensaje }), { ...ctx, include: {} });
          if (!actual) return null;
          const previo = (fila(actual) as Mensaje).jcontenido ?? [];
          m.jcontenido = [...previo, ...historialDe(m.jcontenido, ahora())];
          return null;
        },
      },
      actions: {
        /** La baja es lógica: el mensaje se oculta (`bactivo` false) y la fila se conserva. */
        async delete(this: ServerController<Pojo>, m: Mensaje, ctx: ServerCtx) {
          const claves = { tdespacio: m.tdespacio, iref: m.iref, imensaje: m.imensaje };
          const actual = await this.get(this.pojo(claves), { ...ctx, include: {} });
          if (!actual) return null;
          const guardado = await this.put(this.pojo({ ...claves, bactivo: false }), ctx);
          return guardado as Mensaje | null;
        },
      },
      computed: { qtotalrespuestas: respuestasDeMensaje },
      indexes: [{ columns: ["tdespacio", "iref"], name: "ix_com_mensajes_hilo" }],
      paths: {
        publicar: {
          /** Publica un mensaje: el servidor calcula el índice siguiente del hilo. */
          handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Mensaje> {
            const input = validado<PublicarMensajeInput>(ZPublicarMensaje, i.body);
            const sesion = ctx.session?.id ? String(ctx.session.id) : null;
            return publicarMensaje(fuenteDe(this, ctx), input, sesion, ahora());
          },
        },
        editar: {
          /** Agrega una versión al historial del mensaje. */
          handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Mensaje> {
            const input = validado<EditarMensajeInput>(ZEditarMensaje, i.body);
            const pks = i.pks ?? [];
            const llave: LlaveMensaje = { tdespacio: String(pks[0] ?? ""), iref: String(pks[1] ?? ""), imensaje: String(pks[2] ?? "") };
            return editarMensaje(fuenteDe(this, ctx), llave, input, ahora());
          },
        },
        raices: {
          /** Primer nivel del hilo, paginado (lo más reciente primero), con cuántas respuestas tiene cada uno. */
          handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<PaginaMensajes> {
            const tdespacio = i.query.get("tdespacio") ?? "";
            const iref = i.query.get("iref") ?? "";
            if (!tdespacio || !iref) throw new ValidationError("Faltan tdespacio o iref");
            return nivelDelHilo(fuenteDe(this, ctx), tdespacio, iref, null, { page: Number(i.query.get("page") ?? 1), pageSize: Number(i.query.get("pageSize") ?? 10) });
          },
        },
        respuestas: {
          /** Respuestas DIRECTAS de un mensaje (`padre`), paginadas: cada nivel se pide aparte, al abrirlo. */
          handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<PaginaMensajes> {
            const tdespacio = i.query.get("tdespacio") ?? "";
            const iref = i.query.get("iref") ?? "";
            const padre = i.query.get("padre") ?? "";
            if (!tdespacio || !iref || !padre) throw new ValidationError("Faltan tdespacio, iref o padre");
            return nivelDelHilo(fuenteDe(this, ctx), tdespacio, iref, padre, { page: Number(i.query.get("page") ?? 1), pageSize: Number(i.query.get("pageSize") ?? 10) });
          },
        },
        hilo: {
          /** El hilo completo en árbol: el primer nivel y las respuestas anidadas. */
          handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<MensajeNodo[]> {
            const tdespacio = i.query.get("tdespacio") ?? "";
            const iref = i.query.get("iref") ?? "";
            if (!tdespacio || !iref) throw new ValidationError("Faltan tdespacio o iref");
            return hiloDeMensajes(fuenteDe(this, ctx), tdespacio, iref);
          },
        },
      },
    },
    adjuntos: {
      hooks: {
        /** La fecha de alta la pone el servidor. */
        prePost(this: ServerController<Pojo>, a: Adjunto, ctx: ServerCtx) {
          if (!a.fhcre) a.fhcre = new Date();
          if (!a.iusuario && ctx.session?.id) a.iusuario = String(ctx.session.id);
          return null;
        },
      },
      paths: {
        registrarAdjunto: {
          /** Ficha de un adjunto ya subido al almacén del consumidor (R2): el plugin no mueve bytes. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Adjunto> {
            const input = validado<AdjuntoInput>(ZAdjuntoInput, i.body);
            const ctrl = this.controllers["adjuntos"]!;
            const guardado = await ctrl.post(ctrl.pojo({
              iadjunto: crypto.randomUUID(),
              nombre: input.nombre,
              mime: input.mime ?? null,
              bytes: input.bytes ?? null,
              clave: input.clave ?? null,
              url: input.url ?? null,
              fhcre: new Date(),
              iusuario: ctx.session?.id ? String(ctx.session.id) : null,
              jmeta: input.jmeta ?? null,
            }), ctx);
            return guardado as Adjunto;
          },
        },
      },
    },
  },
  /** En el server, los verbos son métodos directos (sin HTTP): el consumidor pone su sesión delante. */
  setup(this: ServerPlugin) {
    this["publicar"] = (input: PublicarMensajeInput) => publicarMensaje(fuenteDe(this, {}), validado<PublicarMensajeInput>(ZPublicarMensaje, input), null, ahora());
    this["raices"] = (tdespacio: string, iref: string, opciones?: OpcionesPagina) => nivelDelHilo(fuenteDe(this, {}), tdespacio, iref, null, opciones);
    this["respuestas"] = (tdespacio: string, iref: string, padre: string, opciones?: OpcionesPagina) => nivelDelHilo(fuenteDe(this, {}), tdespacio, iref, padre, opciones);
    this["mensaje"] = (tdespacio: string, iref: string, imensaje: string) => mensajeDeHilo(fuenteDe(this, {}), tdespacio, iref, imensaje);
    this["retirar"] = (tdespacio: string, iref: string, imensaje: string) => retirarMensaje(fuenteDe(this, {}), tdespacio, iref, imensaje);
  },
  /** Crea sus tablas y les suma las columnas nuevas (idempotente): sirve también sin router. */
  async seed(this: ServerPlugin) {
    for (const c of this.list) {
      await c.seed();
      await c.syncSchema();
    }
  },
}) as ServerPluginDef;

/** `createServer(mensajesServer, runtime)` con los verbos tipados: publicar, raices, respuestas (por niveles), mensaje, retirar. */
export function crearMensajes(runtime: ServerPluginRuntime): ServerPlugin & VerbosMensajes {
  return createServer(mensajesServer, runtime) as ServerPlugin & VerbosMensajes;
}
