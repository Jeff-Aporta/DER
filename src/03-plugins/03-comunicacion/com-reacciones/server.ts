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
 * const reacciones = createServer(reaccionesServer, { db, cfg: {} });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/reacciones.md
 */
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { createServer } from "@Jeff-Aporta/DER/src/02-controllers/server/plugin.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef, ServerPluginRuntime } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { validado } from "@Jeff-Aporta/DER/src/03-plugins/00-common/tablas.ts";
import { reaccionesPlugin } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/index.ts";
import { catalogoVisto, cambiar, quitar, reaccionar, resumenReacciones, validarReaccion, votantes } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/lu/reacciones.ts";
import { migraPkReacciones } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/lu/migracion.ts";
import { avisarReaccion, contextoDeReacciones, contextoDeVerboReacciones, controladorDeReacciones, usuarioDeReacciones } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/lu/servidor.ts";
import { type CatalogoVisto, MCP_REACCIONES, type OpcionesVotantes, type PaginaVotantes, type ReaccionarInput, type ResumenReacciones, type ResultadoReaccion, type VerbosReacciones, ZQuitarReaccion, ZReaccionar, ZReaccionesConfig } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/index.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/lu/index.ts";

/** JSON del server de reacciones: `reaccionesPlugin` + handlers, MCP, verbos y seed. */
export const reaccionesServer: ServerPluginDef = Obj.insert(reaccionesPlugin, {
  mcp: MCP_REACCIONES,
  cfg: ZReaccionesConfig,
  entities: {
    reacciones: {
      indexes: [{ columns: ["tdespacio", "iref"], name: "ix_com_reacciones_espacio" }],
      paths: {
        reaccionar: {
          /** `POST reacciones/reaccionar`: conmuta la reacción de la sesión (si la tenía, la quita). */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ResultadoReaccion> {
            const entrada = validado(ZReaccionar, i.body);
            const contexto = await contextoDeReacciones(this, i, ctx);
            const usuario = usuarioDeReacciones(ctx);
            const resultado = await reaccionar(controladorDeReacciones(this), contexto, usuario, entrada);
            await avisarReaccion(this, contexto, usuario, resultado, entrada.tdespacio, entrada.iref);
            return resultado;
          },
        },
        cambiar: {
          /** `POST reacciones/cambiar`: la reacción de la sesión sobre la entidad es exactamente la que se pide. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ResultadoReaccion> {
            const entrada = validado(ZReaccionar, i.body);
            const contexto = await contextoDeReacciones(this, i, ctx);
            const usuario = usuarioDeReacciones(ctx);
            const resultado = await cambiar(controladorDeReacciones(this), contexto, usuario, entrada);
            await avisarReaccion(this, contexto, usuario, resultado, entrada.tdespacio, entrada.iref);
            return resultado;
          },
        },
        quitar: {
          /** `POST reacciones/quitar`: retira la reacción de la sesión (la de un tipo o todas). */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<ResultadoReaccion> {
            const entrada = validado(ZQuitarReaccion, i.body);
            const contexto = await contextoDeReacciones(this, i, ctx);
            const usuario = usuarioDeReacciones(ctx);
            const resultado = await quitar(controladorDeReacciones(this), contexto, usuario, entrada.tdespacio, entrada.iref, entrada.reaccion ?? null);
            await avisarReaccion(this, contexto, usuario, resultado, entrada.tdespacio, entrada.iref);
            return resultado;
          },
        },
        resumen: {
          /** `GET reacciones/resumen?tdespacio=&irefs=a,b,c`: resumen de varias entidades a la vez (las de la sesión en `mias`). */
          handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<Record<string, ResumenReacciones>> {
            const irefs = (i.query.get("irefs") ?? "").split(",").map((x) => x.trim()).filter(Boolean);
            const usuario = usuarioDeReacciones(ctx);
            return resumenReacciones(controladorDeReacciones(this), i.query.get("tdespacio") ?? "", irefs, usuario || null);
          },
        },
        votantes: {
          /** `GET reacciones/votantes?tdespacio=&iref=&reaccion=&page=&pageSize=`: quién reaccionó (no es anónimo). */
          handler(this: ServerPlugin, i: ExtraRouteInput): Promise<PaginaVotantes> {
            const opciones: OpcionesVotantes = { reaccion: i.query.get("reaccion"), page: Number(i.query.get("page") ?? 1), pageSize: Number(i.query.get("pageSize") ?? 20) };
            return votantes(controladorDeReacciones(this), i.query.get("tdespacio") ?? "", i.query.get("iref") ?? "", opciones);
          },
        },
        catalogo: {
          /** `GET reacciones/catalogo?iapp=`: los tipos de reacción de la app y cuántas admite cada persona. */
          async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<CatalogoVisto> {
            const pedida = (i.query.get("iapp") ?? "").trim();
            const contexto = pedida ? contextoDeVerboReacciones(this, pedida) : await contextoDeReacciones(this, i, ctx);
            return catalogoVisto(contexto);
          },
        },
      },
    },
  },
  /** En el server, los verbos son métodos directos (sin HTTP): el consumidor pone su propia sesión delante. */
  setup(this: ServerPlugin) {
    this["reaccionar"] = async (usuario: string, input: ReaccionarInput, iapp?: string | null): Promise<ResultadoReaccion> => {
      const entrada = validarReaccion(input);
      const contexto = contextoDeVerboReacciones(this, iapp ?? null);
      const resultado = await reaccionar(controladorDeReacciones(this), contexto, usuario, entrada);
      await avisarReaccion(this, contexto, usuario, resultado, entrada.tdespacio, entrada.iref);
      return resultado;
    };
    this["cambiar"] = async (usuario: string, input: ReaccionarInput, iapp?: string | null): Promise<ResultadoReaccion> => {
      const entrada = validarReaccion(input);
      const contexto = contextoDeVerboReacciones(this, iapp ?? null);
      const resultado = await cambiar(controladorDeReacciones(this), contexto, usuario, entrada);
      await avisarReaccion(this, contexto, usuario, resultado, entrada.tdespacio, entrada.iref);
      return resultado;
    };
    this["quitar"] = async (usuario: string, tdespacio: string, iref: string, reaccion?: string | null, iapp?: string | null): Promise<ResultadoReaccion> => {
      const contexto = contextoDeVerboReacciones(this, iapp ?? null);
      const resultado = await quitar(controladorDeReacciones(this), contexto, usuario, tdespacio, iref, reaccion ?? null);
      await avisarReaccion(this, contexto, usuario, resultado, tdespacio, iref);
      return resultado;
    };
    this["resumen"] = (tdespacio: string, irefs: string[], usuario?: string | null) => resumenReacciones(controladorDeReacciones(this), tdespacio, irefs, usuario ?? null);
    this["votantes"] = (tdespacio: string, iref: string, opciones?: OpcionesVotantes) => votantes(controladorDeReacciones(this), tdespacio, iref, opciones ?? {});
    this["catalogo"] = (iapp?: string | null) => catalogoVisto(contextoDeVerboReacciones(this, iapp ?? null));
  },
  /** Migra la tabla si venía del modelo viejo (una reacción por persona) y crea sus tablas (idempotente). */
  async seed(this: ServerPlugin) {
    await migraPkReacciones(this);
    for (const c of this.list) {
      await c.seed();
      await c.syncSchema();
    }
  },
}) as ServerPluginDef;

/** `createServer(reaccionesServer, runtime)` con los verbos tipados: reaccionar, cambiar, quitar, resumen, votantes y catálogo. */
export function crearReacciones(runtime: ServerPluginRuntime): ServerPlugin & VerbosReacciones {
  return createServer(reaccionesServer, runtime) as ServerPlugin & VerbosReacciones;
}
