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
import { cleanQuery } from "@Jeff-Aporta/DER/src/00-common/utiles.ts";
import { listar, nonNullable, pk, security } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { App, AppCambio, AppInput, AppPublica, ListaAppsFiltros } from "./schemas.ts";
import { PERMISO_ADMINISTRAR, ZAppCambio, ZAppCambioCuerpo, ZAppInput } from "./schemas.ts";

export * from "./schemas.ts";
export * from "./fns/logica.ts";

/** JSON transversal de apps: la entidad de las instancias de negocio y sus rutas (publica, lista, alta y cambio). */
export const appsPlugin: PluginDef = {
  name: "apps",
  description: "Instancias de negocio (apps) aisladas y removibles: cada una guarda su marca, su modo y si es demo. Su `iapp` viaja en `X-App` y filtra las entidades de su ámbito.",
  singular: "app",
  plural: "apps",
  entities: {
    apps: {
      name: "@name.app",
      singular: "@singular",
      plural: "@plural",
      table: "sis_apps",
      description: "Una app (instancia de negocio): su nombre, modo, empresa, marca y datos de contacto por WhatsApp.",
      exposed: false,
      administrable: false,
      security,
      schema: {
        description: "Tabla de las apps: una fila por instancia de negocio, con la marca que pinta el front y la marca de demo para poder purgar sus datos.",
        columns: {
          iapp: { type: "string", pk, length: 40, listar, description: "Identificador de la app: el que viaja en la cabecera `X-App`; se deduce del nombre si no se da." },
          nombre: { type: "string", length: 160, nonNullable, listar, description: "Nombre visible de la app." },
          modo: { type: "string", nonNullable, listar, description: "Modo de la app: decide la plantilla, los textos y el flujo; el catálogo de modos lo declara cada app." },
          iempresa: { type: "string", length: 40, listar, description: "Empresa del CRM que administra la app (la del claim `iempresa` de la sesión); vacío si no tiene." },
          bdemo: { type: "bool", default: false, listar, description: "Si la app es de demostración (por defecto no): permite purgar sus datos." },
          servidor: { type: "string", length: 300, description: "Dirección del servidor de la app, que el front recibe en su vista pública." },
          marca: { type: "json", description: "Marca de la app (JSON): lo que pinta el front, como logo y colores." },
          soporte_wa: { type: "bool", default: false, description: "Si la app ofrece soporte por WhatsApp (por defecto no)." },
          contacto_wa: { type: "string", length: 60, description: "Número de contacto de WhatsApp de la app; se muestra en su vista pública." },
          fhcre: { type: "datetime", nonNullable, listar, description: "Fecha y hora en que se creó la app." },
        },
      },
    },
  },
  irregularPaths: {
    publica: {
      method: "GET",
      path: "@apps#plural/{iapp}/publica",
      description: "Devuelve la app tal como la ve el front (nombre, modo, marca, servidor y contacto de WhatsApp), sin sesión y sin datos internos.",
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
      description: "Lista las apps del ámbito (la del `X-App` si viene; si no, las de la empresa), filtrables por modo, empresa y texto `q`. Requiere el permiso `apps.administrar`.",
      security: { action: PERMISO_ADMINISTRAR },
      returns: "json",
      action: {
        /** `GET apps?modo=&iempresa=&q=`: las apps del ambito (la del `X-App`, si lo hay; si no, las de la empresa). */
        fn: function listarApps(this: ClientPlugin, filtros?: ListaAppsFiltros): Promise<App[]> {
          return this.call<App[]>("listarApps", cleanQuery(filtros));
        },
      },
    },
    crearApp: {
      method: "POST",
      path: "$listarApps",
      description: "Crea una app; si no se da el `iapp`, el servidor lo deduce del nombre. Requiere el permiso `apps.administrar`.",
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
      description: "Cambia lo editable de la app `iapp` (el `iapp` no cambia). Requiere el permiso `apps.administrar`.",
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
      description: "Cambia lo editable de una app llevando el `iapp` en el cuerpo en vez de en la ruta. Requiere el permiso `apps.administrar`.",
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
