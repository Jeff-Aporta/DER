/**
 * Plugin `plugins` (server): el registro de los plugins que la app adopta. Aquí NO hay lógica: la lógica vive en el
 * catálogo (`fns/`: el manifiesto, el hash, la identidad de las apps y los permisos); este fichero CABLEA (los
 * handlers de las rutas y los verbos).
 *
 * - `POST plugins/cargar`: carga un plugin por su manifiesto. El orden es el que manda: manifiesto (400 si no
 *   encaja), permisos (401 sin token de app, 403 si la app no puede), integridad (400 si el contenido no coincide con
 *   el hash) y, sólo entonces, el registro.
 * - `GET plugins/consultar?nombre=` y `GET plugins/listar`: los plugins que la app ha adoptado.
 * - El token de una app lo emite el CONSUMIDOR (con su propia puerta): el verbo `emitirTokenApp` lo firma con el
 *   secreto de `cfg` (caduca siempre y lleva su `jti`).
 *
 * ```ts
 * const plugins = createServer(pluginsServer, { db, cfg: { secreto: "env:PLUGINS_SECRET", apps: { "mi-app": ["wompi"] } } });
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { NotFoundError, Obj, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ExtraRouteInput, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ahora } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import { pluginsPlugin } from "./client.ts";
import { appDelToken, audita, cargaPlugin, cfg, controladorDe, contenidoDe, emiteTokenApp, normalizaManifiesto, pluginRegistrado, pluginsRegistrados, tokenDe, validaCarga, verificaPermisos } from "./fns/index.ts";
import type { PluginRegistrado, ResultadoCarga } from "./schemas.ts";
import { MCP_PLUGINS, ZPluginsConfig } from "./schemas.ts";

export * from "./client.ts";

/** JSON del server del registro de plugins: la carga, la consulta y el listado de los plugins adoptados. */
export const pluginsServer: ServerPluginDef = Obj.insert(pluginsPlugin, {
  mcp: MCP_PLUGINS,
  cfg: ZPluginsConfig,
  irregularPaths: {
    cargar: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<ResultadoCarga> {
        const manifiesto = normalizaManifiesto(validaCarga(i.body));
        const token = tokenDe(i.request);
        const identidad = manifiesto.protegido && token ? await appDelToken(token, cfg(this).secreto ?? "") : null;
        verificaPermisos(manifiesto, identidad, cfg(this));
        const contenido = await contenidoDe(this, i, manifiesto);
        const resultado = await cargaPlugin(controladorDe(this), manifiesto, identidad, contenido, ahora());
        await audita(this, "plugins.cargar", resultado.app, {
          plugin: resultado.nombre,
          origen: resultado.origen,
          hash: resultado.hash,
        });
        return resultado;
      },
    },
    consultar: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<PluginRegistrado> {
        const nombre = (i.query.get("nombre") ?? "").trim();
        if (!nombre) throw new ValidationError("Falta el nombre del plugin que se quiere consultar");
        const plugin = await pluginRegistrado(controladorDe(this), nombre);
        if (!plugin) throw new NotFoundError(`No está registrado el plugin «${nombre}»`);
        return plugin;
      },
    },
    listar: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<PluginRegistrado[]> {
        const origen = i.query.get("origen") ?? undefined;
        return await pluginsRegistrados(controladorDe(this), origen);
      },
    },
  },
  /** Verbos de codigo (lo que usa el servidor sin HTTP): el token de una app y los plugins adoptados. */
  setup(this: ServerPlugin) {
    this["emitirTokenApp"] = (app: string, permisos: string[] = [], vida?: number): Promise<string> =>
      emiteTokenApp(app, permisos, cfg(this).secreto ?? "", vida ?? 3600);
    this["pluginsRegistrados"] = (): Promise<PluginRegistrado[]> => pluginsRegistrados(controladorDe(this));
  },
}) as ServerPluginDef;
