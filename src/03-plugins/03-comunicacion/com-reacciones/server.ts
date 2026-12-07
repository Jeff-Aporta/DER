/**
 * Plugin de reacciones (server): el JSON transversal con sus particularidades inyectadas (`Obj.insert`).
 * Aquí NO hay lógica: la lógica vive en `lu.ts` (reaccionar, quitar, resumen, votantes y las funciones puras);
 * este fichero CABLEA (los handlers de las rutas, los hooks de entidad, `setup`, `seed` y los verbos).
 *
 * - Quien reacciona es la sesión; el `iusuario` de la fila es el de la sesión (el front no lo inventa).
 * - La reacción se puede retirar (borrar la fila): a diferencia de la calificación, no es un voto permanente.
 *
 * ```ts
 * const reacciones = createServer(reaccionesServer, { db, cfg: {} });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/reacciones.md
 */
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef, ServerPluginRuntime } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ctrl, fila } from "@Jeff-Aporta/DER/src/03-plugins/00-common/tablas.ts";
import { reaccionesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/index.ts";
import { quitar, reaccionar, reaccionDe, resumenReacciones, votantes } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/lu.ts";
import type { ControladorReacciones, OpcionesVotantes, PaginaVotantes, ReaccionarInput, ReaccionFila, ResumenReacciones, VerbosReacciones } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/lu.ts";

/** El controller de reacciones como lo ve la lógica: filas planas y sin relaciones. */
function controladorDe(p: ServerPlugin): ControladorReacciones {
  const c = ctrl(p, "reacciones");
  return {
    get: async (clave, _ctx) => {
      const r = await c.get(c.pojo(clave), { include: {} });
      return r ? reaccionDe(fila(r)) : null;
    },
    post: async (datos) => reaccionDe(fila(await c.post(c.pojo(datos)))),
    put: async (datos) => reaccionDe(fila(await c.put(c.pojo(datos)))),
    delete: async (clave) => {
      const r = await c.delete(c.pojo(clave));
      return r ? reaccionDe(fila(r)) : null;
    },
    query: async (consulta, _ctx) => {
      const limite = c.entity.maxPageSize;
      const q = { ...consulta, pageSize: Math.min(consulta.pageSize ?? limite, limite) };
      const rs = await c.query(q, { include: {} });
      return rs.map((r) => reaccionDe(fila(r)));
    },
  };
}

/** JSON del server de reacciones: `reaccionesPlugin` + el autor de la sesión. */
export const reaccionesServer: ServerPluginDef = Obj.insert(reaccionesPlugin, {
  entities: {
    reacciones: {
      hooks: {
        /** Quien reacciona es la sesión. */
        prePost(r: ReaccionFila, ctx: ServerCtx) {
          if (!r.iusuario && ctx.session?.id) r.iusuario = String(ctx.session.id);
          return null;
        },
        /** En un cambio, la reacción sigue siendo de quien la puso. */
        prePut(r: ReaccionFila, ctx: ServerCtx) {
          if (!r.iusuario && ctx.session?.id) r.iusuario = String(ctx.session.id);
          return null;
        },
      },
      paths: {
        reaccionar: {
          /** Reacciona (o cambia la reacción) sobre la entidad: la reacción es de la sesión. */
          handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ReaccionFila> {
            return reaccionar(controladorDe(this), ctx.session?.id ? String(ctx.session.id) : "", i.body);
          },
        },
        resumen: {
          /** `?tdespacio=&irefs=a,b,c`: resumen de varias entidades a la vez (la de la sesión en `mia`). */
          handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Record<string, ResumenReacciones>> {
            const irefs = (i.query.get("irefs") ?? "").split(",").map((x) => x.trim()).filter(Boolean);
            const usuario = ctx.session?.id ? String(ctx.session.id) : null;
            return resumenReacciones(controladorDe(this), i.query.get("tdespacio") ?? "", irefs, usuario);
          },
        },
        votantes: {
          /** `?tdespacio=&iref=&reaccion=&page=&pageSize=`: quién reaccionó (no es anónimo). */
          handler(this: ServerPlugin, i: ExtraRouteInput): Promise<PaginaVotantes> {
            const opciones: OpcionesVotantes = { reaccion: i.query.get("reaccion"), page: Number(i.query.get("page") ?? 1), pageSize: Number(i.query.get("pageSize") ?? 20) };
            return votantes(controladorDe(this), i.query.get("tdespacio") ?? "", i.query.get("iref") ?? "", opciones);
          },
        },
      },
    },
  },
  /** En el server, los verbos son métodos directos (sin HTTP): el consumidor pone su sesión delante. */
  setup(this: ServerPlugin) {
    this["reaccionar"] = (usuario: string, input: ReaccionarInput) => reaccionar(controladorDe(this), usuario, input);
    this["quitar"] = (usuario: string, tdespacio: string, iref: string) => quitar(controladorDe(this), usuario, tdespacio, iref);
    this["resumen"] = (tdespacio: string, irefs: string[], usuario?: string | null) => resumenReacciones(controladorDe(this), tdespacio, irefs, usuario ?? null);
    this["votantes"] = (tdespacio: string, iref: string, opciones?: OpcionesVotantes) => votantes(controladorDe(this), tdespacio, iref, opciones ?? {});
  },
  /** Crea sus tablas y les suma las columnas nuevas (idempotente): sirve también sin router. */
  async seed(this: ServerPlugin) {
    for (const c of this.list) {
      await c.seed();
      await c.syncSchema();
    }
  },
}) as ServerPluginDef;

/** `createServer(reaccionesServer, runtime)` con los verbos tipados: reaccionar, quitar, resumen (varias), votantes. */
export function crearReacciones(runtime: ServerPluginRuntime): ServerPlugin & VerbosReacciones {
  return createServer(reaccionesServer, runtime) as ServerPlugin & VerbosReacciones;
}
