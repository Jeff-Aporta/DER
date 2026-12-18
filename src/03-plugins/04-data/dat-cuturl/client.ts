/**
 * Plugin `cuturl`: el acortador de URLs de DER.
 *
 * - Una tabla (`dat_urls`) con un id EN BASE 36 (la pk `b36`: la pone el motor, `n.toString(36)`).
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
import { b36, list, nonNullable, pk } from "@Jeff-Aporta/DER/src/00-common/flags.ts";
import type { ClientPlugin, PluginDef } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { BASE_HIDDEN } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { UrlAnulada, UrlAnuladas, UrlCreada, UrlCorta } from "./schemas.ts";
import { ZRevokeSeveral, ZCreateUrl } from "./schemas.ts";
import { publicUrl } from "./fns/cuturl.ts";

export * from "./schemas.ts";
export * from "./fns/cuturl.ts";

/** JSON transversal del acortador: la tabla de las URLs cortas y sus rutas. */
export const cuturlPlugin: PluginDef = {
  name: "cuturl",
  description: "El acortador de URLs de DER: crea enlaces cortos en base 36 que redirigen (302) al destino desde `/x/<id>`, con caducidad, uso único y anulación. Aislado por empresa y por origen.",
  singular: "cuturl",
  plural: "cuturls",
  entities: {
    urls: {
      name: "@name.urlcorta",
      description: "Un enlace corto: su id en base 36, el destino al que redirige y su estado; puede caducar, ser de un solo uso o anularse.",
      singular: "@singular",
      plural: "@plural",
      table: "dat_urls",
      ...BASE_HIDDEN,
      schema: {
        description: "Enlaces cortos con su destino, su estado, sus visitas y su origen.",
        columns: {
          idurl: { type: "string", pk, b36, length: 40, listar: list, description: "Id del enlace en base 36, que pone el motor; es el que va en `/x/<id>`." },
          destino: { type: "text", nonNullable, description: "URL a la que redirige el enlace corto." },
          tipo: { type: "string", length: 40, nonNullable, default: "pago", listar: list, description: "Clase de enlace (por ejemplo `pago`); `pago` por defecto." },
          iempresa: { type: "string", length: 40, listar: list, description: "Empresa dueña del enlace, para aislar por empresa." },
          origin: { type: "string", length: 80, listar: list, description: "Origen que generó el enlace (por ejemplo `pago`); junto con `idorigin` permite anular los enlaces anteriores." },
          idorigin: { type: "string", length: 120, listar: list, description: "Id del objeto del origen al que pertenece el enlace." },
          estado: { type: "string", length: 20, nonNullable, default: "activo", listar: list, description: "Estado del enlace: `activo` por defecto; pasa a `usado` o `anulado` y 410 cuando ya no sirve." },
          expira: { type: "datetime", description: "Fecha y hora en que caduca el enlace; vacío si no caduca." },
          visitas: { type: "int", default: 0, listar: list, description: "Cuántas veces se ha abierto el enlace." },
          unSoloUso: { type: "bool", default: false, listar: list, description: "Si es true, el enlace se consume al abrirlo y la segunda vez responde 410." },
          fhcre: { type: "datetime", listar: list, description: "Fecha y hora de creación del enlace." },
          fhmod: { type: "datetime", description: "Fecha y hora del último cambio del enlace (visita, uso o anulación)." },
        },
      },
    },
  },
  // %url -> url/{id} (el enlace corto, con su id)
  alias: { url: "url/{id}" },
  // "urls" es la familia plural (listar y anular varios): la define `listar` y la repite `$listar`.
  irregularPaths: {
    crear: {
      description: "`POST url`: crea un enlace corto y devuelve su id y su URL pública.",
      method: "POST",
      path: "url",
      security: "protected",
      zod: ZCreateUrl,
      returns: "json",
      action: {
        /** `POST url`: crea un enlace corto y devuelve su id y su URL pública. */
        fn: function crear(this: ClientPlugin, input: { destino: string; tipo?: string; iempresa?: string | null; origin?: string | null; idorigin?: string | null; expira?: string | null; unSoloUso?: boolean; ttlMinutos?: number }): Promise<UrlCreada> {
          return this.call<UrlCreada>("crear", input);
        },
      },
    },
    resolver: {
      description: "`GET url/{id}`: el destino del enlace o su estado si ya no sirve, en JSON y sin redirigir.",
      method: "GET",
      path: "%url",
      security: "public",
      returns: "json",
      action: {
        /** `GET url/{id}`: el destino del enlace (o su estado si ya no sirve), en JSON y sin redirigir. */
        fn: function resolver(this: ClientPlugin, id: string): Promise<UrlCorta> {
          return this.call<UrlCorta>("resolver", undefined, { id });
        },
      },
    },
    anular: {
      description: "`POST url/{id}/anular`: anula el enlace para que ya no resuelva.",
      method: "POST",
      path: "%url/anular",
      security: "protected",
      returns: "json",
      action: {
        /** `POST url/{id}/anular`: mata el enlace (ya no resuelve). */
        fn: function anular(this: ClientPlugin, id: string): Promise<UrlAnulada> {
          return this.call<UrlAnulada>("anular", undefined, { id });
        },
      },
    },
    anularVarios: {
      description: "`POST urls/anular`: anula todos los enlaces activos de un origen, menos el que se conserva.",
      method: "POST",
      path: "$listar/anular",
      security: "protected",
      zod: ZRevokeSeveral,
      returns: "json",
      action: {
        /** `POST urls/anular`: anula todos los enlaces de un origen (menos el que se conserva). */
        fn: function anularVarios(this: ClientPlugin, input: { origin: string; idorigin: string; conservar?: string | null; iempresa?: string | null }): Promise<UrlAnuladas> {
          return this.call<UrlAnuladas>("anularVarios", input);
        },
      },
    },
    listar: {
      description: "`GET urls`: los enlaces del consumidor, filtrables por origen, empresa y tipo.",
      method: "GET",
      path: "urls",
      security: "protected",
      returns: "json",
      action: {
        /** `GET urls?origin=&idorigin=&iempresa=&tipo=`: los enlaces del consumidor. */
        fn: function listar(this: ClientPlugin, filters?: { origin?: string; idorigin?: string; iempresa?: string; tipo?: string; limite?: number }): Promise<UrlCorta[]> {
          return this.call<UrlCorta[]>("listar", filters);
        },
      },
    },
  },
  rootPaths: {
    gateway: {
      description: "`GET x/{id}`: el gateway público; responde 302 al destino si el enlace está activo y 410 si ya no sirve.",
      method: "GET",
      path: "x/{id}",
      security: "public",
      returns: "void",
      action: {
        /** La URL pública del enlace (`<basePublica>/x/<id>`): el GATEWAY que redirige al destino. */
        nombre: "enlace",
        fn: function gateway(this: ClientPlugin, id: string): string {
          return publicUrl(String(this.cfg["basePublica"] ?? ""), id);
        },
      },
    },
  },
};
