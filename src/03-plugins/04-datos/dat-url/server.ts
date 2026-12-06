/**
 * Plugin `url` (server): el acortador de URLs.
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
 * const urls = createServer(urlServer, { db, cfg: { basePublica: "https://miapp.com" }, services: { contexto } });
 * ```
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/url.md
 */
import { HttpError, NotFoundError, Obj, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin, ServerPluginDef } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ahora, ctrl, fila, validado } from "@Jeff-Aporta/DER/src/03-plugins/common/tablas.ts";
import { type ConfigUrl, type EstadoUrl, type UrlCorta, type UrlCreada, ZAnularVarios, ZCrearUrl, ZUrlConfig, codigoDe, deBase62, fragmentoUrl, separaFragmento } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-url/schemas.ts";
import { urlPlugin } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-url/index.ts";

export * from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-url/index.ts";

/** Configuración con los defaults aplicados. */
function cfg(p: ServerPlugin): ConfigUrl {
  return (p.cfg ?? {}) as ConfigUrl;
}

/** La URL pública de un código (`basePublica#u-<tipo>-<codigo>`). */
export function urlPublica(p: ServerPlugin, codigo: string, tipo?: string | null): string {
  const base = (cfg(p).basePublica ?? "").replace(/#.*$/, "").replace(/\/+$/, "");
  return `${base}#${fragmentoUrl(codigo, tipo)}`;
}

/** El enlace corto de una fila. */
function comoUrl(f: Record<string, unknown>): UrlCorta {
  return {
    codigo: String(f["codigo"] ?? ""),
    destino: String(f["destino"] ?? ""),
    tipo: String(f["tipo"] ?? "pago"),
    iempresa: f["iempresa"] == null ? null : String(f["iempresa"]),
    origin: f["origin"] == null ? null : String(f["origin"]),
    idorigin: f["idorigin"] == null ? null : String(f["idorigin"]),
    estado: String(f["estado"] ?? "activo") as EstadoUrl,
    expira: f["expira"] == null ? null : String(f["expira"]),
    visitas: Number(f["visitas"] ?? 0),
    unSoloUso: f["unSoloUso"] === true || f["unSoloUso"] === 1 || f["unSoloUso"] === "1",
    fhcre: f["fhcre"] == null ? null : String(f["fhcre"]),
  };
}

/** ¿El enlace ya venció? */
function vencido(f: Record<string, unknown>): boolean {
  const expira = f["expira"];
  if (!expira) return false;
  const t = Date.parse(String(expira));
  return !Number.isNaN(t) && t < Date.now();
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

/** Crea un enlace corto y devuelve su código y su URL pública. */
async function crearUrl(p: ServerPlugin, iempresa: string | null, input: unknown): Promise<UrlCreada> {
  const d = validado<{ destino: string; tipo?: string | undefined; iempresa?: string | null | undefined; origin?: string | null | undefined; idorigin?: string | null | undefined; expira?: string | null | undefined; unSoloUso?: boolean | undefined; ttlMinutos?: number | undefined }>(ZCrearUrl, input);
  if (!/^https?:\/\//i.test(d.destino)) throw new ValidationError("El destino debe ser una URL http(s)");
  const c = ctrl(p, "urls");
  const largo = cfg(p).largoMinimo ?? 6;
  const expira = d.expira ?? (d.ttlMinutos ? new Date(Date.now() + d.ttlMinutos * 60000).toISOString() : null);
  const id = await c.post(c.pojo({ destino: d.destino, tipo: d.tipo ?? "pago", iempresa: d.iempresa ?? iempresa, origin: d.origin ?? null, idorigin: d.idorigin ?? null, estado: "activo", expira, visitas: 0, unSoloUso: d.unSoloUso ?? false, fhcre: ahora() }));
  const f = fila(id) as Record<string, unknown>;
  const numero = Number(f["idurl"] ?? 0);
  const codigo = codigoDe(numero, largo);
  await c.put(c.pojo({ ...f, codigo }));
  return { codigo, url: urlPublica(p, codigo, d.tipo ?? "pago"), destino: d.destino, tipo: d.tipo ?? "pago", estado: "activo", expira, unSoloUso: d.unSoloUso ?? false };
}

/** El enlace por su código (null si no existe). */
async function porCodigo(p: ServerPlugin, codigo: string): Promise<Record<string, unknown> | null> {
  const c = ctrl(p, "urls");
  const r = await c.query({ where: { codigo }, pageSize: 1 } as never);
  const f = (r as unknown[])[0];
  return f ? (fila(f) as Record<string, unknown>) : null;
}

/** Anula un enlace por su código (admite el código pelado o con el prefijo de tipo). */
async function anularUrl(p: ServerPlugin, pedido: string): Promise<{ codigo: string; estado: string }> {
  const codigo = separaFragmento(pedido).codigo;
  const f = await porCodigo(p, codigo);
  if (!f) throw new NotFoundError("No existe ese enlace");
  if (String(f["estado"]) === "anulado") return { codigo, estado: "anulado" };
  const c = ctrl(p, "urls");
  await c.put(c.pojo({ ...f, estado: "anulado", fhmod: ahora() }));
  return { codigo, estado: "anulado" };
}

/** Anula todos los enlaces de un origen, menos el que se conserva. */
async function anularVarios(p: ServerPlugin, iempresa: string | null, input: unknown): Promise<{ anulados: string[] }> {
  const d = validado<{ origin: string; idorigin: string; conservar?: string | null | undefined; iempresa?: string | null | undefined }>(ZAnularVarios, input);
  const where: Record<string, unknown> = { origin: d.origin, idorigin: d.idorigin, estado: "activo" };
  const empresa = d.iempresa ?? iempresa;
  if (empresa) where["iempresa"] = empresa;
  const c = ctrl(p, "urls");
  const candidatos = await c.query({ where, pageSize: 500 } as never);
  const anulados: string[] = [];
  for (const x of candidatos) {
    const f = fila(x) as Record<string, unknown>;
    const codigo = String(f["codigo"] ?? "");
    if (d.conservar && codigo === d.conservar) continue;
    await c.put(c.pojo({ ...f, estado: "anulado", fhmod: ahora() }));
    anulados.push(codigo);
  }
  return { anulados };
}

/** Los enlaces del consumidor, con los filtros pedidos. */
async function listarUrls(p: ServerPlugin, iempresa: string | null, filtros: { origin?: string | undefined; idorigin?: string | undefined; iempresa?: string | undefined; tipo?: string | undefined; limite?: number | undefined }): Promise<UrlCorta[]> {
  const where: Record<string, unknown> = {};
  if (filtros.origin) where["origin"] = filtros.origin;
  if (filtros.idorigin) where["idorigin"] = filtros.idorigin;
  if (filtros.tipo) where["tipo"] = filtros.tipo;
  const empresa = filtros.iempresa ?? iempresa;
  if (empresa) where["iempresa"] = empresa;
  const c = ctrl(p, "urls");
  const filasUrl = await c.query({ where, orderBy: "-idurl", pageSize: filtros.limite ?? 100 } as never);
  return filasUrl.map((x: unknown) => comoUrl(fila(x) as Record<string, unknown>));
}

/** JSON del server del acortador: el alta, la resolución, la anulación y el listado. */
export const urlServer: ServerPluginDef = Obj.insert(urlPlugin, {
  cfg: ZUrlConfig,
  entities: {
    urls: {
      indexes: [{ columns: ["tipo"], name: "ix_dat_urls_tipo" }, { columns: ["origin", "idorigin"], name: "ix_dat_urls_origen" }],
    },
  },
  irregularPaths: {
    crear: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<UrlCreada> {
        return await crearUrl(this, await empresaDe(this, i, ctx), i.body);
      },
    },
    resolver: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, _ctx: ServerCtx): Promise<Response> {
        const pedido = (i.params["codigo"] ?? "").trim();
        if (!pedido) throw new HttpError(400, "Falta el codigo");
        const { codigo } = separaFragmento(pedido);
        if (!codigo || deBase62(codigo) === null) throw new HttpError(400, "El codigo no es valido");
        const f = await porCodigo(this, codigo);
        if (!f) return new Response(JSON.stringify({ error: "No existe ese enlace" }), { status: 404, headers: { "content-type": "application/json" } });
        const estado = String(f["estado"] ?? "activo");
        if (estado === "anulado") return new Response(JSON.stringify({ codigo, estado }), { status: 410, headers: { "content-type": "application/json" } });
        if (estado === "usado") return new Response(JSON.stringify({ codigo, estado }), { status: 410, headers: { "content-type": "application/json" } });
        if (vencido(f)) return new Response(JSON.stringify({ codigo, estado: "vencido" }), { status: 410, headers: { "content-type": "application/json" } });
        const c = ctrl(this, "urls");
        // Consultar el destino (`?json=1`) NO consume el enlace: sólo abrirlo (la redirección) lo gasta.
        if (i.query.get("json") === "1") return new Response(JSON.stringify(comoUrl(f)), { status: 200, headers: { "content-type": "application/json" } });
        const como = comoUrl(f);
        await c.put(c.pojo({ ...f, visitas: como.visitas + 1, ...(como.unSoloUso ? { estado: "usado" } : {}), fhmod: ahora() }));
        return new Response(null, { status: 302, headers: { location: String(f["destino"] ?? "") } });
      },
    },
    anular: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, _ctx: ServerCtx): Promise<{ codigo: string; estado: string }> {
        return await anularUrl(this, (i.params["codigo"] ?? "").trim());
      },
    },
    anularVarios: {
      async handler(this: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<{ anulados: string[] }> {
        return await anularVarios(this, await empresaDe(this, i, ctx), i.body);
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
        return await listarUrls(this, await empresaDe(this, i, ctx), filtros);
      },
    },
  },
  /** Verbos de codigo (lo que usa el servidor para resolver y anular sin HTTP). */
  setup(this: ServerPlugin) {
    this["crearUrl"] = (iempresa: string | null, input: unknown) => crearUrl(this, iempresa, input);
    this["resolverUrl"] = async (codigo: string): Promise<UrlCorta | null> => {
      const f = await porCodigo(this, separaFragmento(codigo).codigo);
      return f ? comoUrl(f) : null;
    };
    this["anularUrl"] = (codigo: string) => anularUrl(this, codigo);
    this["anularVariosUrl"] = (iempresa: string | null, input: unknown) => anularVarios(this, iempresa, input);
    this["listarUrls"] = (iempresa: string | null, filtros: Parameters<typeof listarUrls>[2]) => listarUrls(this, iempresa, filtros);
    this["urlPublica"] = (codigo: string, tipo?: string | null) => urlPublica(this, codigo, tipo);
  },
}) as ServerPluginDef;
