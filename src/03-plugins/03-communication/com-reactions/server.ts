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
import { catalogoVisto, cambiar, irefsDe, votersOptions, quitar, reaccionar, reactionsSummary, validateReaction, votantes } from "./fns/reactions.ts";
import { migrateReactionsPk } from "./fns/migration.ts";
import { notifyReaction, reactionsContext, reactionsVerbContext, reactionsController, reactionsUserOf } from "./fns/server.ts";
import { RENOMBRES_REACCIONES } from "./schemas.ts";
import { MCP_REACCIONES, ZRemoveReaction, ZReaccionar, ZReactionsConfig } from "./schemas.ts";
import type { CatalogoVisto, VoterOptions, PaginaVotantes, ReaccionarInput, ReactionsSummary, ReactionResult } from "./schemas.ts";

export * from "./client.ts";
export * from "./fns/migration.ts";
export * from "./fns/reactions.ts";
export * from "./fns/server.ts";
export { createReactions } from "./fns/server.ts";

/** JSON del server de reacciones: `reactionsPlugin` + handlers, MCP, verbos y seed. */
export const reactionsServer: ServerPluginDef = Obj.insert(reactionsPlugin, {
  renombres: RENOMBRES_REACCIONES,
  mcp: MCP_REACCIONES,
  cfg: ZReactionsConfig,
  entities: {
    reacciones: {
      indexes: [{ columns: ["tdespacio", "iref"], name: "ix_com_reacciones_espacio" }],
      paths: {
        reaccionar: {
          /** `POST reacciones/reaccionar`: conmuta la reacción de la sesión (si la tenía, la quita). */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ReactionResult> {
            const entrada = validado(ZReaccionar, i.body);
            const contexto = await reactionsContext(this, i, ctx);
            const usuario = reactionsUserOf(ctx);
            const resultado = await reaccionar(reactionsController(this), contexto, usuario, entrada);
            await notifyReaction(this, contexto, usuario, resultado, entrada.tdespacio, entrada.iref);
            return resultado;
          },
        },
        cambiar: {
          /** `POST reacciones/cambiar`: la reacción de la sesión sobre la entidad es exactamente la que se pide. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ReactionResult> {
            const entrada = validado(ZReaccionar, i.body);
            const contexto = await reactionsContext(this, i, ctx);
            const usuario = reactionsUserOf(ctx);
            const resultado = await cambiar(reactionsController(this), contexto, usuario, entrada);
            await notifyReaction(this, contexto, usuario, resultado, entrada.tdespacio, entrada.iref);
            return resultado;
          },
        },
        quitar: {
          /** `POST reacciones/quitar`: retira la reacción de la sesión (la de un tipo o todas). */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ReactionResult> {
            const entrada = validado(ZRemoveReaction, i.body);
            const contexto = await reactionsContext(this, i, ctx);
            const usuario = reactionsUserOf(ctx);
            const resultado = await quitar(reactionsController(this), contexto, usuario, entrada.tdespacio, entrada.iref, entrada.reaccion ?? null);
            await notifyReaction(this, contexto, usuario, resultado, entrada.tdespacio, entrada.iref);
            return resultado;
          },
        },
        resumen: {
          /** `GET reacciones/resumen?tdespacio=&irefs=a,b,c`: resumen de varias entidades a la vez (las de la sesión en `mias`). */
          handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Record<string, ReactionsSummary>> {
            const irefs = irefsDe(i.query.get("irefs") ?? "");
            const usuario = reactionsUserOf(ctx);
            return reactionsSummary(reactionsController(this), i.query.get("tdespacio") ?? "", irefs, usuario || null);
          },
        },
        votantes: {
          /** `GET reacciones/votantes?tdespacio=&iref=&reaccion=&page=&pageSize=`: quién reaccionó (no es anónimo). */
          handler(this: ServerPlugin, i: ExtraRouteInput): Promise<PaginaVotantes> {
            const opciones: VoterOptions = votersOptions(i.query);
            return votantes(reactionsController(this), i.query.get("tdespacio") ?? "", i.query.get("iref") ?? "", opciones);
          },
        },
        catalogo: {
          /** `GET reacciones/catalogo?iapp=`: los tipos de reacción de la app y cuántas admite cada persona. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CatalogoVisto> {
            const pedida = i.query.get("iapp")?.trim() ?? "";
            const contexto = pedida ? reactionsVerbContext(this, pedida) : await reactionsContext(this, i, ctx);
            return catalogoVisto(contexto);
          },
        },
      },
    },
  },
  /** En el server, los verbos son métodos directos (sin HTTP): el consumidor pone su propia sesión delante. */
  setup(this: ServerPlugin) {
    this["reaccionar"] = async (usuario: string, input: ReaccionarInput, iapp?: string | null): Promise<ReactionResult> => {
      const entrada = validateReaction(input);
      const contexto = reactionsVerbContext(this, iapp ?? null);
      const resultado = await reaccionar(reactionsController(this), contexto, usuario, entrada);
      await notifyReaction(this, contexto, usuario, resultado, entrada.tdespacio, entrada.iref);
      return resultado;
    };
    this["cambiar"] = async (usuario: string, input: ReaccionarInput, iapp?: string | null): Promise<ReactionResult> => {
      const entrada = validateReaction(input);
      const contexto = reactionsVerbContext(this, iapp ?? null);
      const resultado = await cambiar(reactionsController(this), contexto, usuario, entrada);
      await notifyReaction(this, contexto, usuario, resultado, entrada.tdespacio, entrada.iref);
      return resultado;
    };
    this["quitar"] = async (usuario: string, tdespacio: string, iref: string, reaccion?: string | null, iapp?: string | null): Promise<ReactionResult> => {
      const contexto = reactionsVerbContext(this, iapp ?? null);
      const resultado = await quitar(reactionsController(this), contexto, usuario, tdespacio, iref, reaccion ?? null);
      await notifyReaction(this, contexto, usuario, resultado, tdespacio, iref);
      return resultado;
    };
    this["resumen"] = (tdespacio: string, irefs: string[], usuario?: string | null) => reactionsSummary(reactionsController(this), tdespacio, irefs, usuario ?? null);
    this["votantes"] = (tdespacio: string, iref: string, opciones?: VoterOptions) => votantes(reactionsController(this), tdespacio, iref, opciones ?? {});
    this["catalogo"] = (iapp?: string | null) => catalogoVisto(reactionsVerbContext(this, iapp ?? null));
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
