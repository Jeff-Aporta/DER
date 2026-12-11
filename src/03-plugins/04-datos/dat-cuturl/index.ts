/**
 * Plugin `cuturl`: el acortador de URLs de DER.
 *
 * - Una tabla (`dat_urls`) con un id autoincremental y su CÓDIGO público en base 62 (sensible a mayúsculas).
 * - El enlace público lleva el TIPO de prefijo: `sitio.com#u-<tipo>-<codigo>` (por ejemplo `#u-login-000007`); el
 *   servidor resuelve igual el código pelado y el código con el prefijo.
 * - Un enlace puede ser de UN SOLO USO (al abrirlo se consume: la segunda vez contesta 410 `usado`) y puede caducar
 *   (`expira` o `ttlMinutos`).
 * - ANULAR un enlace es parte del contrato (para los pagos: al generar el link nuevo se anulan los anteriores del
 *   mismo pago, y así no se paga dos veces).
 * - Aislamiento por empresa (`iempresa`) y por origen (`origin` + `idorigin`): lo particular de cada app son sus
 *   tipos y sus reglas, no el plugin.
 *
 * ```ts
 * const urls = createClient(cuturlPlugin, { baseUrl: "/api" });
 * const { codigo, url } = await urls.crear({ destino: "https://wompi.co/l/pago/123", tipo: "pago" });
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/cuturl.md
 */
import { autoincrement, listar, nonNullable, pk, unique } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { BASE_OCULTA } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { UrlAnulada, UrlAnuladas, UrlCreada, UrlCorta } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/schemas.ts";
import { ZAnularVarios, ZCrearUrl } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/schemas.ts";
import { fragmentoUrl } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/fns/cuturl.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/schemas.ts";
export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/fns/cuturl.ts";

/** JSON transversal del acortador: la tabla de las URLs cortas y sus rutas. */
export const cuturlPlugin: PluginDef = {
  name: "cuturl",
  singular: "cuturl",
  plural: "cuturls",
  entities: {
    urls: {
      name: "@name.urlcorta",
      singular: "@singular",
      plural: "@plural",
      table: "dat_urls",
      ...BASE_OCULTA,
      schema: {
        columns: {
          idurl: { type: "int", pk, autoincrement, listar },
          codigo: { type: "string", length: 24, unique, listar },
          destino: { type: "text", nonNullable },
          tipo: { type: "string", length: 40, nonNullable, default: "pago", listar },
          iempresa: { type: "string", length: 40, listar },
          origin: { type: "string", length: 80, listar },
          idorigin: { type: "string", length: 120, listar },
          estado: { type: "string", length: 20, nonNullable, default: "activo", listar },
          expira: { type: "datetime" },
          visitas: { type: "int", default: 0, listar },
          unSoloUso: { type: "bool", default: false, listar },
          fhcre: { type: "datetime", listar },
          fhmod: { type: "datetime" },
        },
      },
    },
  },
  // %url -> url/{codigo} (el enlace corto, con su codigo)
  alias: { url: "url/{codigo}" },
  // "urls" es la familia plural (listar y anular varios): la define `listar` y la repite `$listar`.
  irregularPaths: {
    crear: {
      method: "POST",
      path: "url",
      security: "protected",
      zod: ZCrearUrl,
      returns: "json",
      action: {
        /** `POST url`: crea un enlace corto y devuelve su código y su URL pública. */
        fn: function crear(this: ClientPlugin, input: { destino: string; tipo?: string; iempresa?: string | null; origin?: string | null; idorigin?: string | null; expira?: string | null; unSoloUso?: boolean; ttlMinutos?: number}): Promise<UrlCreada> {
          return this.call<UrlCreada>("crear", input);
        },
      },
    },
    resolver: {
      method: "GET",
      path: "%url",
      security: "public",
      returns: "json",
      action: {
        /** `GET url/{codigo}`: el destino del enlace (o su estado si ya no sirve). */
        fn: function resolver(this: ClientPlugin, codigo: string): Promise<UrlCorta> {
          return this.call<UrlCorta>("resolver", undefined, { codigo });
        },
      },
      variant: {
        /** La URL pública del enlace (`basePublica#u-<tipo>-<codigo>`). */
        publica(this: ClientPlugin, codigo: string, basePublica = "", tipo?: string | null): string {
          const base = basePublica.replace(/#.*$/, "").replace(/\/+$/, "");
          return `${base}#${fragmentoUrl(codigo, tipo)}`;
        },
      },
    },
    anular: {
      method: "POST",
      path: "%url/anular",
      security: "protected",
      returns: "json",
      action: {
        /** `POST url/{codigo}/anular`: mata el enlace (ya no resuelve). */
        fn: function anular(this: ClientPlugin, codigo: string): Promise<UrlAnulada> {
          return this.call<UrlAnulada>("anular", undefined, { codigo });
        },
      },
    },
    anularVarios: {
      method: "POST",
      path: "$listar/anular",
      security: "protected",
      zod: ZAnularVarios,
      returns: "json",
      action: {
        /** `POST urls/anular`: anula todos los enlaces de un origen (menos el que se conserva). */
        fn: function anularVarios(this: ClientPlugin, input: { origin: string; idorigin: string; conservar?: string | null; iempresa?: string | null}): Promise<UrlAnuladas> {
          return this.call<UrlAnuladas>("anularVarios", input);
        },
      },
    },
    listar: {
      method: "GET",
      path: "urls",
      security: "protected",
      returns: "json",
      action: {
        /** `GET urls?origin=&idorigin=&iempresa=&tipo=`: los enlaces del consumidor. */
        fn: function listar(this: ClientPlugin, filtros?: { origin?: string; idorigin?: string; iempresa?: string; tipo?: string; limite?: number}): Promise<UrlCorta[]> {
          return this.call<UrlCorta[]>("listar", filtros);
        },
      },
    },
  },
};
