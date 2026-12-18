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
import { appsPlugin } from "./client.ts";
import { changeApp, changeAppBody, createApp, requireApp, iappOf, listApps, purgeApp } from "./fns/context.ts";
import { filtersOfQuery, publicOf } from "./fns/logic.ts";
import { RENAMES_APPS } from "./schemas.ts";
import type { App, AppPublic, VerbsApps } from "./schemas.ts";
import { MCP_APPS, PERMISSION_ADMINISTER, ZAppsConfig } from "./schemas.ts";

export * from "./client.ts";

/** JSON del server de apps: appsPlugin + handlers + verbos + seed. */
export const appsServer: ServerPluginDef = Obj.insert(appsPlugin, {
  renombres: RENAMES_APPS,
  mcp: MCP_APPS,
  acciones: [{ clave: PERMISSION_ADMINISTER, grupo: appsPlugin.name, descripcion: "Administrar las apps (crear, cambiar)" }],
  cfg: ZAppsConfig,
  irregularPaths: {
    publica: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<AppPublic> {
        return publicOf(await requireApp(this, iappOf(i)));
      },
    },
    listarApps: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<App[]> {
        const apps = await listApps(this, ctx, i.request, filtersOfQuery(i.query));
        return apps;
      },
    },
    crearApp: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<App> {
        const app = await createApp(this, i.body);
        return app;
      },
    },
    cambiarApp: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<App> {
        const app = await changeApp(this, iappOf(i), i.body);
        return app;
      },
    },
    cambiarAppCuerpo: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<App> {
        const app = await changeAppBody(this, i.body);
        return app;
      },
    },
  },
  /** En el server, los verbos son metodos directos (sin HTTP): las mismas funciones que usan los handlers. */
  setup(this: ServerPlugin) {
    const v: VerbsApps = {
      exigirApp: (iapp) => requireApp(this, iapp),
      purgarApp: (iapp, tables, options) => purgeApp(this, iapp, tables, options),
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

export { createApps } from "./fns/server.ts";
