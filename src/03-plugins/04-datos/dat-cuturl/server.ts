/**
 * Plugin `cuturl` (server): el acortador de URLs. Aquí NO hay lógica: la lógica vive en el catálogo (`fns/`: el id en
 * base 36, el enlace público, el alta, el GATEWAY de redirección y la anulación); este fichero CABLEA (los handlers de
 * las rutas y los verbos).
 *
 * - El GATEWAY: `GET /x/<id>` (ruta de RAÍZ, en el ORIGEN) responde **302** con la cabecera `Location` y NADA más (sin
 *   cuerpo): un navegador, un `<a>`, un QR o un `fetch` llegan directo al destino. Es el camino principal.
 *   - 302 (no 301): los destinos pueden cambiar y el 301 se cachea para siempre.
 *   - 410 con texto plano si el enlace está anulado, usado (uno solo) o vencido; 404 si el id no existe o no es válido.
 *   - Sólo redirige a destinos REGISTRADOS (los de la tabla) y sólo `http(s)`: nunca a un parámetro del request (no hay
 *     redirección abierta) ni a `javascript:`, `data:` o `file:`.
 * - Consultar sin ir: `GET url/{id}` devuelve el destino (o su estado) en JSON; NO consume el enlace.
 * - Un enlace de UN SOLO USO se consume al ABRIRLO por el GATEWAY (la segunda vez contesta 410 `usado`).
 * - Anular: `POST url/{id}/anular` mata un enlace; `POST urls/anular` mata todos los de un origen (menos el que se
 *   conserva): es lo que evita pagar dos veces el mismo pago.
 * - Aislamiento: la empresa sale del `services.contexto` del consumidor (o de la cabecera); si no hay, no se filtra.
 *
 * ```ts
 * const urls = createServer(cuturlServer, { db, cfg: { basePublica: "https://miapp.com" }, services: { contexto } });
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/cuturl.md
 */
import { HttpError, Obj } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ahora } from "@Jeff-Aporta/DER/src/03-plugins/00-common/tablas.ts";
import { cuturlPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/index.ts";
import { anularUrl, anularVarios, comoUrl, crearUrl, estadoDeUrl, idDe, listarUrls, porId, redirigirUrl, urlPublica } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/fns/cuturl.ts";
import { cfg, controladorDe, empresaDe } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/fns/servidor.ts";
import { type UrlAnulada, type UrlAnuladas, type UrlCreada, type UrlCorta, ZUrlConfig, MCP_CUTURL } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/index.ts";

/** JSON del server del acortador: el alta, la consulta, el GATEWAY de redirección, la anulación y el listado. */
export const cuturlServer: ServerPluginDef = Obj.insert(cuturlPlugin, {
  mcp: MCP_CUTURL,
  cfg: ZUrlConfig,
  entities: {
    urls: {
      indexes: [{ columns: ["tipo"], name: "ix_dat_urls_tipo" }, { columns: ["origin", "idorigin"], name: "ix_dat_urls_origen" }],
    },
  },
  irregularPaths: {
    crear: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<UrlCreada> {
        return crearUrl(controladorDe(this), cfg(this).basePublica ?? "", await empresaDe(this, i, ctx), i.body, ahora);
      },
    },
    resolver: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<UrlCorta> {
        const id = idDe(String(i.params["id"] ?? ""));
        if (!id) throw new HttpError(404, "No existe ese enlace");
        const f = await porId(controladorDe(this), id);
        if (!f) throw new HttpError(404, "No existe ese enlace");
        return { ...comoUrl(f), estado: estadoDeUrl(f).estado };
      },
    },
    anular: {
      handler(this: ServerPlugin, i: ExtraRouteInput): Promise<UrlAnulada> {
        return anularUrl(controladorDe(this), String(i.params["id"] ?? "").trim(), ahora);
      },
    },
    anularVarios: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<UrlAnuladas> {
        return anularVarios(controladorDe(this), await empresaDe(this, i, ctx), i.body, ahora);
      },
    },
    listar: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<UrlCorta[]> {
        const filtros = {
          origin: i.query.get("origin") ?? undefined,
          idorigin: i.query.get("idorigin") ?? undefined,
          iempresa: i.query.get("iempresa") ?? undefined,
          tipo: i.query.get("tipo") ?? undefined,
          limite: Number(i.query.get("limite")) || undefined,
        };
        return listarUrls(controladorDe(this), await empresaDe(this, i, ctx), filtros);
      },
    },
  },
  rootPaths: {
    gateway: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<Response> {
        const r = await redirigirUrl(controladorDe(this), String(i.params["id"] ?? ""), ahora);
        if (r.ok) return new Response(null, { status: 302, headers: { location: r.destino } });
        if (r.estado === "anulado" || r.estado === "usado" || r.estado === "vencido") {
          return new Response(`El enlace ya no sirve (${r.estado})`, { status: 410, headers: { "content-type": "text/plain; charset=utf-8" } });
        }
        return new Response("No existe ese enlace", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
      },
    },
  },
  /** Verbos de codigo (lo que usa el servidor para resolver y anular sin HTTP). */
  setup(this: ServerPlugin) {
    this["crearUrl"] = (iempresa: string | null, input: unknown) => crearUrl(controladorDe(this), cfg(this).basePublica ?? "", iempresa, input, ahora);
    this["resolverUrl"] = async (id: string): Promise<UrlCorta | null> => {
      const normal = idDe(id);
      if (!normal) return null;
      const f = await porId(controladorDe(this), normal);
      return f ? { ...comoUrl(f), estado: estadoDeUrl(f).estado } : null;
    };
    this["anularUrl"] = (id: string) => anularUrl(controladorDe(this), id, ahora);
    this["anularVariosUrl"] = (iempresa: string | null, input: unknown) => anularVarios(controladorDe(this), iempresa, input, ahora);
    this["listarUrls"] = (iempresa: string | null, filtros: unknown) => listarUrls(controladorDe(this), iempresa, filtros);
    this["urlPublica"] = (id: string) => urlPublica(cfg(this).basePublica ?? "", id);
  },
}) as ServerPluginDef;
