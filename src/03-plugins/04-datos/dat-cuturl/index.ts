/**
 * Plugin `cuturl`: el acortador de URLs de DER.
 *
 * - Una tabla (`dat_urls`) con un id autoincremental EN BASE 36 (la pk `b36`: la pone el motor, `n.toString(36)`).
 * - El GATEWAY: `GET /x/<id>` responde **302** al destino (y NADA más: sin JSON), así que un navegador, un `<a>`, un QR
 *   o un `fetch` llegan directo a lo que apunta la url corta. `/x/` es el prefijo COMODÍN de acortamiento: lo tiene
 *   RESERVADO este plugin (nadie más lo pisa).
 * - La MISMA fila se puede CONSULTAR en JSON (`GET url/{id}`): para quien necesita el destino sin ir (una vista previa).
 * - Un enlace puede ser de UN SOLO USO (al abrirlo se consume: la segunda vez contesta 410 `usado`) y puede caducar
 *   (`expira` o `ttlMinutos`).
 * - ANULAR un enlace es parte del contrato (para los pagos: al generar el link nuevo se anulan los anteriores del
 *   mismo pago, y así no se paga dos veces).
 * - Aislamiento por empresa (`iempresa`) y por origen (`origin` + `idorigin`): lo particular de cada app son sus
 *   tipos y sus reglas, no el plugin.
 *
 * ```ts
 * const urls = createClient(cuturlPlugin, { baseUrl: "/api" });
 * const { id, url } = await urls.crear({ destino: "https://wompi.co/l/pago/123", tipo: "pago" });
 * // url === "https://miapp.com/x/7"
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/cuturl.md
 */
import { b36, listar, nonNullable, pk } from "@Jeff-Aporta/DER/src/00-common/banderas.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { BASE_OCULTA } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { type UrlAnulada, type UrlAnuladas, type UrlCreada, type UrlCorta, ZAnularVarios, ZCrearUrl } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/schemas.ts";
import { urlPublica } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/fns/cuturl.ts";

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
          idurl: { type: "string", pk, b36, length: 40, listar },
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
  // %url -> url/{id} (el enlace corto, con su id)
  alias: { url: "url/{id}" },
  // "urls" es la familia plural (listar y anular varios): la define `listar` y la repite `$listar`.
  irregularPaths: {
    crear: {
      method: "POST",
      path: "url",
      security: "protected",
      zod: ZCrearUrl,
      returns: "json",
      ops: {
        /** `POST url`: crea un enlace corto y devuelve su id y su URL pública. */
        crear(this: ClientPlugin, input: { destino: string; tipo?: string; iempresa?: string | null; origin?: string | null; idorigin?: string | null; expira?: string | null; unSoloUso?: boolean; ttlMinutos?: number }): Promise<UrlCreada> {
          return this.call<UrlCreada>("crear", input);
        },
      },
    },
    resolver: {
      method: "GET",
      path: "%url",
      security: "public",
      returns: "json",
      ops: {
        /** `GET url/{id}`: el destino del enlace (o su estado si ya no sirve), en JSON y sin redirigir. */
        resolver(this: ClientPlugin, id: string): Promise<UrlCorta> {
          return this.call<UrlCorta>("resolver", undefined, { id });
        },
      },
    },
    anular: {
      method: "POST",
      path: "%url/anular",
      security: "protected",
      returns: "json",
      ops: {
        /** `POST url/{id}/anular`: mata el enlace (ya no resuelve). */
        anular(this: ClientPlugin, id: string): Promise<UrlAnulada> {
          return this.call<UrlAnulada>("anular", undefined, { id });
        },
      },
    },
    anularVarios: {
      method: "POST",
      path: "$listar/anular",
      security: "protected",
      zod: ZAnularVarios,
      returns: "json",
      ops: {
        /** `POST urls/anular`: anula todos los enlaces de un origen (menos el que se conserva). */
        anularVarios(this: ClientPlugin, input: { origin: string; idorigin: string; conservar?: string | null; iempresa?: string | null }): Promise<UrlAnuladas> {
          return this.call<UrlAnuladas>("anularVarios", input);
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
        listar(this: ClientPlugin, filtros?: { origin?: string; idorigin?: string; iempresa?: string; tipo?: string; limite?: number }): Promise<UrlCorta[]> {
          return this.call<UrlCorta[]>("listar", filtros);
        },
      },
    },
  },
  rootPaths: {
    gateway: {
      method: "GET",
      path: "x/{id}",
      security: "public",
      returns: "void",
      ops: {
        /** La URL pública del enlace (`<basePublica>/x/<id>`): el GATEWAY que redirige al destino. */
        enlace(this: ClientPlugin, id: string): string {
          return urlPublica(String(this.cfg["basePublica"] ?? ""), id);
        },
      },
    },
  },
};
