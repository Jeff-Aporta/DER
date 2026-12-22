/**
 * Plugin `plugins`: el REGISTRO de los plugins transversales que una app adopta.
 *
 * - Un plugin se adopta por su MANIFIESTO: qué es, de dónde sale (`url` o `api`), qué hash tiene su contenido y a qué
 *   apps se concede. En lo público, el `sha` (40 hex) es obligatorio: es el commit exacto del que se carga.
 * - Al cargarlo, el servidor verifica el HASH del contenido (si no coincide, no se admite) y guarda el manifiesto.
 * - Lo PRIVADO exige el token de una APP (un JWT HS256 con `tipo: "app"`): un usuario humano nunca carga un plugin
 *   privado, y una app sin permiso tampoco (los permisos están cerrados por defecto).
 *
 * ```ts
 * const plugins = createClient(pluginsPlugin, { baseUrl: "/api" });
 * await plugins.cargar({ nombre: "wompi", origen: "publico", url: "https://cdn.jsdelivr.net/gh/Jeff-Aporta/wompi@abc/plugin.json", sha: "…", hash: "…" });
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import { listar, nonNullable, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { BASE_OCULTA } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { EntradaCarga, PluginRegistrado, ResultadoCarga } from "./schemas.ts";
import { ZCargaPlugin, ZConsultaPlugin } from "./schemas.ts";

export * from "./schemas.ts";

/** JSON transversal del registro de plugins: la tabla de los plugins adoptados y sus rutas. */
export const pluginsPlugin: PluginDef = {
  name: "plugins",
  description: "El registro de los plugins transversales que una app adopta: cada plugin entra por su manifiesto (de dónde sale, su SHA y su hash) y el servidor verifica la integridad de su contenido y los permisos de la app que lo carga. Lo privado exige el token de una app.",
  singular: "plugin",
  plural: "plugins",
  entities: {
    plugins: {
      name: "@name.plugin",
      description: "Un plugin adoptado: su manifiesto (de dónde sale, su hash y su SHA), las apps a las que se concede y si está protegido.",
      singular: "@singular",
      plural: "@plural",
      table: "dat_plugins",
      ...BASE_OCULTA,
      schema: {
        description: "Los plugins adoptados por la app: su manifiesto, su hash, su SHA y las apps que pueden cargarlos.",
        columns: {
          nombre: { type: "string", pk, length: 80, listar, description: "Nombre del plugin adoptado (es su llave)." },
          origen: { type: "string", length: 20, nonNullable, default: "publico", listar, description: "De dónde sale el plugin: `publico` (un repo o un CDN) o `privado` (lo expone una app)." },
          url: { type: "string", length: 500, description: "La URL de donde se descarga el plugin (su repo o su CDN)." },
          api: { type: "string", length: 500, description: "El endpoint de la app que expone el plugin (cuando es privado)." },
          sha: { type: "string", length: 40, description: "El commit exacto del que se carga el plugin (obligatorio en lo público)." },
          hash: { type: "string", length: 64, nonNullable, listar, description: "El hash sha-256 del contenido del plugin: es lo que se verifica al cargarlo." },
          ruta: { type: "string", length: 300, description: "La ruta del plugin dentro de su carpeta (relativa y segura)." },
          apps: { type: "string", length: 500, description: "Las apps a las que se concede el plugin (en JSON)." },
          expuesto: { type: "bool", default: true, listar, description: "Si el plugin se puede servir sin token (lo público)." },
          protegido: { type: "bool", default: false, listar, description: "Si el plugin exige el token de una app para cargarlo." },
          fhcre: { type: "datetime", listar, description: "Fecha y hora en que se registró el plugin." },
          fhmod: { type: "datetime", description: "Fecha y hora del último cambio del plugin." },
        },
      },
    },
  },
  irregularPaths: {
    cargar: {
      description: "`POST plugins/cargar`: carga un plugin por su manifiesto; verifica el hash de su contenido y los permisos de la app que lo pide.",
      method: "POST",
      path: "@plural/cargar",
      security: "public",
      zod: ZCargaPlugin,
      returns: "json",
      action: {
        /** `POST plugins/cargar`: carga un plugin por su manifiesto (y lo registra si su hash coincide). */
        fn: function cargar(this: ClientPlugin, input: EntradaCarga): Promise<ResultadoCarga> {
          return this.call<ResultadoCarga>("cargar", input);
        },
      },
    },
    consultar: {
      description: "`GET plugins/consultar?nombre=`: el manifiesto del plugin registrado con ese nombre.",
      method: "GET",
      path: "@plural/consultar",
      security: "public",
      zod: ZConsultaPlugin,
      returns: "json",
      action: {
        /** `GET plugins/consultar?nombre=`: el manifiesto del plugin registrado con ese nombre. */
        fn: function consultar(this: ClientPlugin, nombre: string): Promise<PluginRegistrado> {
          return this.call<PluginRegistrado>("consultar", { nombre });
        },
      },
    },
    listar: {
      description: "`GET plugins/listar`: los plugins que esta app ha adoptado (los registrados).",
      method: "GET",
      path: "@plural/listar",
      security: "public",
      returns: "json",
      action: {
        /** `GET plugins/listar`: los plugins que esta app ha adoptado. */
        fn: function listar(this: ClientPlugin): Promise<PluginRegistrado[]> {
          return this.call<PluginRegistrado[]>("listar");
        },
      },
    },
  },
};
