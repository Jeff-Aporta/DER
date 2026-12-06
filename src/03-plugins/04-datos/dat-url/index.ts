/**
 * Plugin `url`: el acortador de URLs de DER.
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
 * const urls = createClient(urlPlugin, { baseUrl: "/api" });
 * const { codigo, url } = await urls.crear({ destino: "https://wompi.co/l/pago/123", tipo: "pago" });
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/url.md
 */
import { autoincrement, listar, pk, security, unique } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { type UrlCreada, type UrlCorta, ZAnularVarios, ZCrearUrl, fragmentoUrl } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-url/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-url/schemas.ts";

/** La puerta de la entidad: no se publica por CRUD (el plugin la sirve por sus rutas). */
const base = { exposed: false, administrable: false, security } as const;

/** JSON transversal del acortador: la tabla de las URLs cortas y sus rutas. */
export const urlPlugin: PluginDef = {
  name: "url",
  entities: {
    urls: {
      name: "url.urlcorta",
      singular: "url",
      plural: "urls",
      table: "dat_urls",
      ...base,
      schema: {
        columns: {
          idurl: { type: "int", pk, autoincrement, listar },
          codigo: { type: "string", length: 24, unique, listar },
          destino: { type: "text", nullable: false },
          tipo: { type: "string", length: 40, nullable: false, default: "pago", listar },
          iempresa: { type: "string", length: 40, listar },
          origin: { type: "string", length: 80, listar },
          idorigin: { type: "string", length: 120, listar },
          estado: { type: "string", length: 20, nullable: false, default: "activo", listar },
          expira: { type: "datetime" },
          visitas: { type: "int", default: 0, listar },
          unSoloUso: { type: "bool", default: false, listar },
          fhcre: { type: "datetime", listar },
          fhmod: { type: "datetime" },
        },
      },
    },
  },
  irregularPaths: {
    crear: {
      method: "POST",
      path: "url",
      security: "protected",
      zod: ZCrearUrl,
      returns: "json",
      ops: {
        /** `POST url`: crea un enlace corto y devuelve su código y su URL pública. */
        crear(this: ClientPlugin, input: { destino: string; tipo?: string | undefined; iempresa?: string | null | undefined; origin?: string | null | undefined; idorigin?: string | null | undefined; expira?: string | null | undefined; unSoloUso?: boolean | undefined; ttlMinutos?: number | undefined }): Promise<UrlCreada> {
          return this.call<UrlCreada>("crear", input);
        },
      },
    },
    resolver: {
      method: "GET",
      path: "url/{codigo}",
      security: "public",
      returns: "json",
      ops: {
        /** `GET url/{codigo}`: el destino del enlace (o su estado si ya no sirve). */
        resolver(this: ClientPlugin, codigo: string): Promise<UrlCorta> {
          return this.call<UrlCorta>("resolver", undefined, { codigo });
        },
        /** La URL pública del enlace (`basePublica#u-<tipo>-<codigo>`). */
        publica(this: ClientPlugin, codigo: string, basePublica = "", tipo?: string | null): string {
          const base = basePublica.replace(/#.*$/, "").replace(/\/+$/, "");
          return `${base}#${fragmentoUrl(codigo, tipo)}`;
        },
      },
    },
    anular: {
      method: "POST",
      path: "url/{codigo}/anular",
      security: "protected",
      returns: "json",
      ops: {
        /** `POST url/{codigo}/anular`: mata el enlace (ya no resuelve). */
        anular(this: ClientPlugin, codigo: string): Promise<{ codigo: string; estado: string }> {
          return this.call<{ codigo: string; estado: string }>("anular", undefined, { codigo });
        },
      },
    },
    anularVarios: {
      method: "POST",
      path: "urls/anular",
      security: "protected",
      zod: ZAnularVarios,
      returns: "json",
      ops: {
        /** `POST urls/anular`: anula todos los enlaces de un origen (menos el que se conserva). */
        anularVarios(this: ClientPlugin, input: { origin: string; idorigin: string; conservar?: string | null | undefined; iempresa?: string | null | undefined }): Promise<{ anulados: string[] }> {
          return this.call<{ anulados: string[] }>("anularVarios", input);
        },
      },
    },
    listar: {
      method: "GET",
      path: "urls",
      security: "protected",
      returns: "json",
      ops: {
        /** `GET urls?origin=&idorigin=&iempresa=&tipo=`: los enlaces del consumidor. */
        listar(this: ClientPlugin, filtros?: { origin?: string | undefined; idorigin?: string | undefined; iempresa?: string | undefined; tipo?: string | undefined; limite?: number | undefined }): Promise<UrlCorta[]> {
          return this.call<UrlCorta[]>("listar", filtros);
        },
      },
    },
  },
};
