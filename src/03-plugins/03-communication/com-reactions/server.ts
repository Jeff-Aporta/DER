/**
 * Plugin de reacciones (server): el JSON transversal con sus particularidades inyectadas (`Obj.insert`).
 * Aquí NO hay lógica: la lógica vive en `lu/` (reaccionar, cambiar, quitar, resumen, votantes, el catálogo, la
 * migración y el puente con el server); este fichero CABLEA (los handlers de las rutas, `setup`, `seed` y los verbos).
 *
 * - Quien reacciona es la sesión; el `iusuario` de la fila es el de la sesión (el front no lo inventa).
 * - El catálogo y la política (una reacción o varias) los declara la app en su configuración (`cfg`).
 * - La reacción avisa hacia las notificaciones: el consumidor da `services.alReaccionar` y lo cablea a su campana.
 *
 * ```ts
 * const reacciones = createServer(reactionsServer, { db, cfg: {} });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/reacciones.md
 */
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { reactionsPlugin } from "./client.ts";
import { catalogSeen, change, irefsOf, votersOptions, remove, reaccionar, reactionsSummary, validateReaction, voters } from "./fns/reactions.ts";
import { migrateReactionsPk } from "./fns/migration.ts";
import { notifyReaction, reactionsContext, reactionsVerbContext, reactionsController, reactionsUserOf } from "./fns/server.ts";
import { RENAMES_REACTIONS } from "./schemas.ts";
import { MCP_REACTIONS, ZRemoveReaction, ZReaccionar, ZReactionsConfig } from "./schemas.ts";
import type { CatalogSeen, VoterOptions, PageVoters, ReaccionarInput, ReactionsSummary, ReactionResult } from "./schemas.ts";

export * from "./client.ts";
export * from "./fns/migration.ts";
export * from "./fns/reactions.ts";
export * from "./fns/server.ts";
export { createReactions } from "./fns/server.ts";

/** JSON del server de reacciones: `reactionsPlugin` + handlers, MCP, verbos y seed. */
export const reactionsServer: ServerPluginDef = Obj.insert(reactionsPlugin, {
  renombres: RENAMES_REACTIONS,
  mcp: MCP_REACTIONS,
  cfg: ZReactionsConfig,
  entities: {
    reacciones: {
      indexes: [{ columns: ["tdespacio", "iref"], name: "ix_com_reacciones_espacio" }],
      paths: {
        reaccionar: {
          /** `POST reacciones/reaccionar`: conmuta la reacción de la sesión (si la tenía, la quita). */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ReactionResult> {
            const input = validado(ZReaccionar, i.body);
            const context = await reactionsContext(this, i, ctx);
            const usuario = reactionsUserOf(ctx);
            const result = await reaccionar(reactionsController(this), context, usuario, input);
            await notifyReaction(this, context, usuario, result, input.tdespacio, input.iref);
            return result;
          },
        },
        cambiar: {
          /** `POST reacciones/cambiar`: la reacción de la sesión sobre la entidad es exactamente la que se pide. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ReactionResult> {
            const input = validado(ZReaccionar, i.body);
            const context = await reactionsContext(this, i, ctx);
            const usuario = reactionsUserOf(ctx);
            const result = await change(reactionsController(this), context, usuario, input);
            await notifyReaction(this, context, usuario, result, input.tdespacio, input.iref);
            return result;
          },
        },
        quitar: {
          /** `POST reacciones/quitar`: retira la reacción de la sesión (la de un tipo o todas). */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ReactionResult> {
            const input = validado(ZRemoveReaction, i.body);
            const context = await reactionsContext(this, i, ctx);
            const usuario = reactionsUserOf(ctx);
            const result = await remove(reactionsController(this), context, usuario, input.tdespacio, input.iref, input.reaccion ?? null);
            await notifyReaction(this, context, usuario, result, input.tdespacio, input.iref);
            return result;
          },
        },
        resumen: {
          /** `GET reacciones/resumen?tdespacio=&irefs=a,b,c`: resumen de varias entidades a la vez (las de la sesión en `mias`). */
          handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Record<string, ReactionsSummary>> {
            const irefs = irefsOf(i.query.get("irefs") ?? "");
            const usuario = reactionsUserOf(ctx);
            return reactionsSummary(reactionsController(this), i.query.get("tdespacio") ?? "", irefs, usuario || null);
          },
        },
        votantes: {
          /** `GET reacciones/votantes?tdespacio=&iref=&reaccion=&page=&pageSize=`: quién reaccionó (no es anónimo). */
          handler(this: ServerPlugin, i: ExtraRouteInput): Promise<PageVoters> {
            const options: VoterOptions = votersOptions(i.query);
            return voters(reactionsController(this), i.query.get("tdespacio") ?? "", i.query.get("iref") ?? "", options);
          },
        },
        catalogo: {
          /** `GET reacciones/catalogo?iapp=`: los tipos de reacción de la app y cuántas admite cada persona. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CatalogSeen> {
            const pedida = i.query.get("iapp")?.trim() ?? "";
            const context = pedida ? reactionsVerbContext(this, pedida) : await reactionsContext(this, i, ctx);
            return catalogSeen(context);
          },
        },
      },
    },
  },
  /** En el server, los verbos son métodos directos (sin HTTP): el consumidor pone su propia sesión delante. */
  setup(this: ServerPlugin) {
    this["reaccionar"] = async (usuario: string, input: ReaccionarInput, iapp?: string | null): Promise<ReactionResult> => {
      const entrada = validateReaction(input);
      const context = reactionsVerbContext(this, iapp ?? null);
      const result = await reaccionar(reactionsController(this), context, usuario, entrada);
      await notifyReaction(this, context, usuario, result, entrada.tdespacio, entrada.iref);
      return result;
    };
    this["cambiar"] = async (usuario: string, input: ReaccionarInput, iapp?: string | null): Promise<ReactionResult> => {
      const entrada = validateReaction(input);
      const context = reactionsVerbContext(this, iapp ?? null);
      const result = await change(reactionsController(this), context, usuario, entrada);
      await notifyReaction(this, context, usuario, result, entrada.tdespacio, entrada.iref);
      return result;
    };
    this["quitar"] = async (usuario: string, tdespacio: string, iref: string, reaccion?: string | null, iapp?: string | null): Promise<ReactionResult> => {
      const context = reactionsVerbContext(this, iapp ?? null);
      const result = await remove(reactionsController(this), context, usuario, tdespacio, iref, reaccion ?? null);
      await notifyReaction(this, context, usuario, result, tdespacio, iref);
      return result;
    };
    this["resumen"] = (tdespacio: string, irefs: string[], usuario?: string | null) => reactionsSummary(reactionsController(this), tdespacio, irefs, usuario ?? null);
    this["votantes"] = (tdespacio: string, iref: string, options?: VoterOptions) => voters(reactionsController(this), tdespacio, iref, options ?? {});
    this["catalogo"] = (iapp?: string | null) => catalogSeen(reactionsVerbContext(this, iapp ?? null));
  },
  /** Migra la tabla si venía del modelo viejo (una reacción por persona) y crea sus tablas (idempotente). */
  async seed(this: ServerPlugin) {
    await migrateReactionsPk(this);
    for (const c of this.list) {
      await c.seed();
      await c.syncSchema();
    }
  },
}) as ServerPluginDef;

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `reactionsServer` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const reaccionesServer = reactionsServer;
