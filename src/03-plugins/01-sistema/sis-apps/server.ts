/**
 * Plugin de apps (server): la instancia de negocio (el `iapp`) con su marca, su modo y su purga. Es el CABLEADO: las
 * rutas, los verbos y el MCP. Toda la logica vive en `fns/`.
 *
 * - Aislamiento: el ambito de la peticion (cabecera `X-App` o claim `iapp` de la sesion) decide que apps se ven. Con
 *   ambito, la lista devuelve SOLO esa app (nunca las de otro `iapp`); sin ambito, las de la empresa de la sesion
 *   (claim `iempresa` o cabecera `X-Empresa`); sin empresa tampoco, todas (el instalador).
 * - Publica: `GET apps/{iapp}/publica` no exige sesion y entrega SOLO lo que el front puede pintar (nombre, modo, marca,
 *   servidor y contacto de WhatsApp): ni la empresa, ni si es demo, ni cuando se creo.
 * - Permiso: la lista, el alta y el cambio exigen la accion `apps.administrar` (la puerta la trae el plugin `permissions`).
 * - Purga: `purgarApp` borra todas las filas con ese `iapp` en las tablas indicadas (en cascada, en la misma base). Solo
 *   se purga una app demo (`bdemo`); para las demas hace falta `forzar`.
 *
 * ```ts
 * const apps = crearApps({ db, cfg: { cabecera: "x-app" } });
 * await apps.purgarApp("riogo24", ["apps", "catalogo_productos", "pagos_intentos"]);
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md · https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/apps.md
 */
import { Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { appsPlugin } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/index.ts";
import { cambiarApp, cambiarAppCuerpo, crearApp, exigirApp, iappDe, listarApps, purgarApp } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/fns/contexto.ts";
import { filtrosDeQuery, publicaDe } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/fns/logica.ts";
import type { App, AppPublica, VerbosApps } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/schemas.ts";
import { MCP_APPS, NOMBRE_PLUGIN, PERMISO_ADMINISTRAR, ZAppsConfig } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/index.ts";

/** JSON del server de apps: appsPlugin + handlers + verbos + seed. */
export const appsServer: ServerPluginDef = Obj.insert(appsPlugin, {
  mcp: MCP_APPS,
  acciones: [{ clave: PERMISO_ADMINISTRAR, grupo: NOMBRE_PLUGIN, descripcion: "Administrar las apps (crear, cambiar)" }],
  cfg: ZAppsConfig,
  irregularPaths: {
    publica: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<AppPublica> {
        return publicaDe(await exigirApp(this, iappDe(i)));
      },
    },
    listarApps: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<App[]> {
        const apps = await listarApps(this, ctx, i.request, filtrosDeQuery(i.query));
        return apps;
      },
    },
    crearApp: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<App> {
        const app = await crearApp(this, i.body);
        return app;
      },
    },
    cambiarApp: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<App> {
        const app = await cambiarApp(this, iappDe(i), i.body);
        return app;
      },
    },
    cambiarAppCuerpo: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<App> {
        const app = await cambiarAppCuerpo(this, i.body);
        return app;
      },
    },
  },
  /** En el server, los verbos son metodos directos (sin HTTP): las mismas funciones que usan los handlers. */
  setup(this: ServerPlugin) {
    const v: VerbosApps = {
      exigirApp: (iapp) => exigirApp(this, iapp),
      purgarApp: (iapp, tablas, opciones) => purgarApp(this, iapp, tablas, opciones),
    };
    Object.assign(this, v);
  },
  /** Crea sus tablas (y les suma columnas nuevas). */
  async seed(this: ServerPlugin) {
    for (const c of this.list) {
      await c.seed();
      await c.syncSchema();
    }
  },
}) as ServerPluginDef;

export { crearApps } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/fns/servidor.ts";
