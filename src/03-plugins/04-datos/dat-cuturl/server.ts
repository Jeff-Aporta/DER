/**
 * Plugin `cuturl` (server): el acortador de URLs. Aquí NO hay lógica: la lógica vive en `lu.ts` (el código en base 62,
 * el fragmento público, el alta, la resolución y la anulación); este fichero CABLEA (los handlers de las rutas y los
 * verbos).
 *
 * - Alta: se crea la fila y se quema el CÓDIGO (base 62 del id, con relleno al largo mínimo). El id lo pone el motor
 *   (autoincremental) y el código se deriva de él: corto, estable y sensible a mayúsculas.
 * - El enlace público lleva el TIPO de prefijo: `sitio.com#u-<tipo>-<codigo>` (por ejemplo `#u-login-000007`). El
 *   servidor resuelve igual el código pelado (`000007`) y el código con el prefijo (`login-000007`).
 * - Resolver: `GET url/{codigo}` redirige al destino (302) si el enlace está activo y no ha vencido; si está anulado,
 *   usado o vencido, contesta 410 con el estado; si no existe, 404. Cada visita suma al contador.
 * - Un enlace de UN SOLO USO se consume al abrirlo (la segunda vez contesta 410 `usado`); consultarlo con `?json=1`
 *   (para preguntar el destino) NO lo consume.
 * - Anular: `POST url/{codigo}/anular` mata un enlace; `POST urls/anular` mata todos los de un origen (menos el que se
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
import { ahora, ctrl, fila } from "@Jeff-Aporta/DER/src/03-plugins/00-common/tablas.ts";
import { cuturlPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/index.ts";
import { anularUrl, anularVarios, comoUrl, crearUrl, deBase62, listarUrls, porCodigo, separaFragmento, urlPublica, vencido } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/lu.ts";
import { type ConfigUrl, type ControladorCuturl, type UrlAnulada, type UrlAnuladas, type UrlCreada, type UrlCorta, ZUrlConfig, MCP_CUTURL } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/schemas.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/index.ts";

/** Configuración con los defaults aplicados. */
function cfg(p: ServerPlugin): ConfigUrl {
  return (p.cfg ?? {}) as ConfigUrl;
}

/** El controller de enlaces como lo ve la lógica: filas planas y sin relaciones. */
function controladorDe(p: ServerPlugin): ControladorCuturl {
  const c = ctrl(p, "urls");
  return {
    get: async (pk) => {
      const r = await c.get(c.pojo(pk), { include: {} });
      return r ? fila(r) : null;
    },
    post: async (datos) => fila(await c.post(c.pojo(datos))),
    put: async (datos) => fila(await c.put(c.pojo(datos))),
    delete: async (pk) => {
      await c.delete(c.pojo(pk));
    },
    query: async (consulta) => {
      const limite = c.entity.maxPageSize;
      const q = { ...consulta, pageSize: Math.min(Number(consulta["pageSize"] ?? limite), limite) };
      const rs = await c.query(q, { include: {} });
      return rs.map((r) => fila(r));
    },
  };
}

/** La empresa activa (del servicio `contexto` del consumidor o de la cabecera `x-empresa`). */
async function empresaDe(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<string | null> {
  const svc = p.services?.["contexto"] as ((req: Request, sesion: unknown) => Promise<{ iempresa?: string | null }> | { iempresa?: string | null }) | undefined;
  if (svc) {
    const r = await svc(i.request, ctx.session);
    if (r?.iempresa) return String(r.iempresa);
  }
  const cabecera = i.request.headers.get("x-empresa");
  return cabecera ? String(cabecera).trim().slice(0, 40) : null;
}

/** JSON del server del acortador: el alta, la resolución, la anulación y el listado. */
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
        return await crearUrl(controladorDe(this), cfg(this).basePublica ?? "", cfg(this).largoMinimo ?? 6, await empresaDe(this, i, ctx), i.body, ahora);
      },
    },
    resolver: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<Response> {
        const pedido = (i.params["codigo"] ?? "").trim();
        if (!pedido) throw new HttpError(400, "Falta el codigo");
        const { codigo } = separaFragmento(pedido);
        if (!codigo || deBase62(codigo) === null) throw new HttpError(400, "El codigo no es valido");
        const f = await porCodigo(controladorDe(this), codigo);
        if (!f) return new Response(JSON.stringify({ error: "No existe ese enlace" }), { status: 404, headers: { "content-type": "application/json" } });
        const estado = String(f["estado"] ?? "activo");
        if (estado === "anulado") return new Response(JSON.stringify({ codigo, estado }), { status: 410, headers: { "content-type": "application/json" } });
        if (estado === "usado") return new Response(JSON.stringify({ codigo, estado }), { status: 410, headers: { "content-type": "application/json" } });
        if (vencido(f)) return new Response(JSON.stringify({ codigo, estado: "vencido" }), { status: 410, headers: { "content-type": "application/json" } });
        // Consultar el destino (`?json=1`) NO consume el enlace: sólo abrirlo (la redirección) lo gasta.
        if (i.query.get("json") === "1") return new Response(JSON.stringify(comoUrl(f)), { status: 200, headers: { "content-type": "application/json" } });
        const como = comoUrl(f);
        const c = ctrl(this, "urls");
        await c.put(c.pojo({ ...f, visitas: como.visitas + 1, ...(como.unSoloUso ? { estado: "usado" } : {}), fhmod: ahora() }));
        return new Response(null, { status: 302, headers: { location: String(f["destino"] ?? "") } });
      },
    },
    anular: {
      async handler(this: ServerPlugin, i: ExtraRouteInput): Promise<UrlAnulada> {
        return await anularUrl(controladorDe(this), (i.params["codigo"] ?? "").trim(), ahora);
      },
    },
    anularVarios: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<UrlAnuladas> {
        return await anularVarios(controladorDe(this), await empresaDe(this, i, ctx), i.body, ahora);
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
        return await listarUrls(controladorDe(this), await empresaDe(this, i, ctx), filtros);
      },
    },
  },
  /** Verbos de codigo (lo que usa el servidor para resolver y anular sin HTTP). */
  setup(this: ServerPlugin) {
    this["crearUrl"] = (iempresa: string | null, input: unknown) => crearUrl(controladorDe(this), cfg(this).basePublica ?? "", cfg(this).largoMinimo ?? 6, iempresa, input, ahora);
    this["resolverUrl"] = async (codigo: string): Promise<UrlCorta | null> => {
      const f = await porCodigo(controladorDe(this), separaFragmento(codigo).codigo);
      return f ? comoUrl(f) : null;
    };
    this["anularUrl"] = (codigo: string) => anularUrl(controladorDe(this), codigo, ahora);
    this["anularVariosUrl"] = (iempresa: string | null, input: unknown) => anularVarios(controladorDe(this), iempresa, input, ahora);
    this["listarUrls"] = (iempresa: string | null, filtros: unknown) => listarUrls(controladorDe(this), iempresa, filtros);
    this["urlPublica"] = (codigo: string, tipo?: string | null) => urlPublica(cfg(this).basePublica ?? "", codigo, tipo);
  },
}) as ServerPluginDef;
