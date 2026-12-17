/**
 * Plugin de calificaciones (server): el transversal con sus particularidades (`Obj.insert`).
 *
 * - Quien califica es la sesión; el `iusuario` de la fila es el de la sesión (el front no lo inventa).
 * - No hay borrado: una calificación se cambia (hasta 0, que es neutro) pero nunca se elimina.
 *
 * Aquí NO hay lógica: este fichero CABLEA (los handlers de las rutas, los hooks, los verbos y la semilla); la lógica vive
 * en `fns/logic.ts` y los contratos en `schemas.ts`.
 *
 * ```ts
 * const calificaciones = createServer(ratingsServer, { db, cfg: {} });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/calificaciones.md
 */
import { Obj, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ctrl, validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { ratingsPlugin } from "./client.ts";
import { rateRating, calificadores, ratingsSummary } from "./fns/logic.ts";
import { RENOMBRES_CALIFICACIONES } from "./schemas.ts";
import { ZCalificar, MCP_CALIFICACIONES } from "./schemas.ts";
import type { Rating, CalificarInput, RaterOptions } from "./schemas.ts";

export * from "./client.ts";
export * from "./fns/logic.ts";
export { createRatings } from "./fns/factory.ts";

/** JSON del server de calificaciones: `ratingsPlugin` + el autor de la sesión y la regla de no borrar. */
export const ratingsServer: ServerPluginDef = Obj.insert(ratingsPlugin, {
  renombres: RENOMBRES_CALIFICACIONES,
  mcp: MCP_CALIFICACIONES,
  entities: {
    calificaciones: {
      hooks: {
        /** Quien califica es la sesión. */
        prePost(c: Rating, ctx: ServerCtx) {
          if (!c.iusuario && ctx.session?.id) c.iusuario = String(ctx.session.id);
          return null;
        },
        /** En un cambio, la calificación sigue siendo de quien la puso. */
        prePut(c: Rating, ctx: ServerCtx) {
          if (!c.iusuario && ctx.session?.id) c.iusuario = String(ctx.session.id);
          return null;
        },
      },
      actions: {
        /** Las calificaciones no se borran: se cambian (0 = neutro). */
        delete() { throw new ValidationError("Las calificaciones no se borran: ponle 0 (neutro)"); },
        deleteList() { throw new ValidationError("Las calificaciones no se borran: ponle 0 (neutro)"); },
      },
      paths: {
        calificar: {
          /** Califica (o recalifica) la entidad: el valor es el de la sesión. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Rating> {
            const input = validado<CalificarInput>(ZCalificar, i.body);
            const iusuario = ctx.session?.id ? String(ctx.session.id) : "";
            const calificada = await rateRating(ctrl(this, "calificaciones"), iusuario, input, ctx);
            return calificada;
          },
        },
      },
    },
  },
  /** En el server, los verbos son métodos directos (sin HTTP). */
  setup(this: ServerPlugin) {
    this["calificar"] = (usuario: string, input: CalificarInput) => rateRating(ctrl(this, "calificaciones"), usuario, validado<CalificarInput>(ZCalificar, input));
    this["resumen"] = (tdespacio: string, irefs: string[], usuario?: string | null) => ratingsSummary(ctrl(this, "calificaciones"), tdespacio, irefs, usuario ?? null);
    this["calificadores"] = (tdespacio: string, iref: string, opciones?: RaterOptions) => calificadores(ctrl(this, "calificaciones"), tdespacio, iref, opciones ?? {});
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
/** @deprecated Renombrado a `ratingsServer` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const calificacionesServer = ratingsServer;
