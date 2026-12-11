/**
 * Plugin de apps: el JSON TRANSVERSAL de la INSTANCIA DE NEGOCIO (el `iapp`). Una app es un clon aislable y removible:
 * su `iapp` viaja en la cabecera `X-App` (o en la sesion) y TODA entidad de su ambito lo filtra. La app guarda su marca
 * (lo que pinta el front), su modo (que decide plantilla, textos y flujo) y si es demo (para poder purgar sus datos).
 *
 *   sis_apps  (iapp, nombre, modo, iempresa, bdemo, servidor, marca, soporte_wa, contacto_wa, fhcre)
 *
 * Rutas: la publica (sin sesion y sin datos internos), la lista y el alta/cambio (permiso `apps.administrar`).
 * El ambito (`ambitoApp`) lo resuelven el resto de plugins: catalogo, pedidos, pagos y reservas lo filtran siempre.
 *
 * ```ts
 * const apps = createClient(appsPlugin, { baseUrl: "/api", headers: { "x-app": "riogo24" } });
 * const publica = await apps.publica("riogo24");            // { nombre, modo, marca, servidor, contacto_wa }
 * await apps.cambiarApp("riogo24", { modo: "restaurante" });
 * ```
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md · https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/apps.md
 */
import { listar, nonNullable, pk, security } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { App, AppCambio, AppInput, AppPublica, ListaAppsFiltros } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/schemas.ts";
import { NOMBRE_PLUGIN, PERMISO_ADMINISTRAR, PLURAL_APPS, SINGULAR_APP, TABLA_SIS_APPS, ZAppCambio, ZAppCambioCuerpo, ZAppInput } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/schemas.ts";
import { limpio } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/fns/logica.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/schemas.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/fns/logica.ts";

/** JSON transversal de apps: la entidad de las instancias de negocio y sus rutas (publica, lista, alta y cambio). */
export const appsPlugin: PluginDef = {
  name: NOMBRE_PLUGIN,
  singular: SINGULAR_APP,
  plural: PLURAL_APPS,
  entities: {
    apps: {
      name: "@name.app",
      singular: "@singular",
      plural: "@plural",
      table: TABLA_SIS_APPS,
      exposed: false,
      administrable: false,
      security,
      schema: {
        columns: {
          iapp: { type: "string", pk, length: 40, listar },
          nombre: { type: "string", length: 160, nonNullable, listar },
          modo: { type: "string", nonNullable, listar },
          iempresa: { type: "string", length: 40, listar },
          bdemo: { type: "bool", default: false, listar },
          servidor: { type: "string", length: 300 },
          marca: { type: "json" },
          soporte_wa: { type: "bool", default: false },
          contacto_wa: { type: "string", length: 60 },
          fhcre: { type: "datetime", nonNullable, listar },
        },
      },
    },
  },
  irregularPaths: {
    publica: {
      method: "GET",
      path: "@apps#plural/{iapp}/publica",
      security: "public",
      returns: "json",
      action: {
        /** `GET apps/{iapp}/publica`: la app tal como la ve el front (sin datos internos). */
        fn: function publica(this: ClientPlugin, iapp: string): Promise<AppPublica> {
          return this.call<AppPublica>("publica", undefined, { iapp });
        },
      },
    },
    listarApps: {
      method: "GET",
      path: "@apps#plural",
      security: { action: PERMISO_ADMINISTRAR },
      returns: "json",
      action: {
        /** `GET apps?modo=&iempresa=&q=`: las apps del ambito (la del `X-App`, si lo hay; si no, las de la empresa). */
        fn: function listarApps(this: ClientPlugin, filtros?: ListaAppsFiltros): Promise<App[]> {
          return this.call<App[]>("listarApps", limpio(filtros));
        },
      },
    },
    crearApp: {
      method: "POST",
      path: "$listarApps",
      security: { action: PERMISO_ADMINISTRAR },
      zod: ZAppInput,
      returns: "json",
      action: {
        /** `POST apps`: crea la app (el `iapp` lo deduce el servidor del nombre si no viene). */
        fn: function crearApp(this: ClientPlugin, input: AppInput): Promise<App> {
          return this.call<App>("crearApp", input);
        },
      },
    },
    cambiarApp: {
      method: "PUT",
      path: "@apps#plural/{iapp}",
      security: { action: PERMISO_ADMINISTRAR },
      zod: ZAppCambio,
      returns: "json",
      action: {
        /** `PUT apps/{iapp}`: cambia lo editable de la app (el `iapp` NO cambia). */
        fn: function cambiarApp(this: ClientPlugin, iapp: string, cambio: AppCambio): Promise<App> {
          return this.call<App>("cambiarApp", cambio, { iapp });
        },
      },
    },
    cambiarAppCuerpo: {
      method: "PUT",
      path: "$listarApps",
      security: { action: PERMISO_ADMINISTRAR },
      zod: ZAppCambioCuerpo,
      returns: "json",
      action: {
        /** `PUT apps` (la `iapp` va en el cuerpo): cambia lo editable de la app. */
        fn: function cambiarAppCuerpo(this: ClientPlugin, iapp: string, cambio: AppCambio): Promise<App> {
          return this.call<App>("cambiarAppCuerpo", { ...cambio, iapp });
        },
      },
    },
  },
};
