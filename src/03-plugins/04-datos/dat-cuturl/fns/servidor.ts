/**
 * fns/servidor.ts (plugin `cuturl`) — el CABLEADO del servidor: la configuración, el controller de enlaces como lo ve la
 * lógica, la empresa activa y las operaciones de cada ruta. Sin estado: recibe el plugin armado.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/cuturl.md
 */
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ExtraRouteInput, ServerCtx, ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { ahora, ctrl, fila } from "@Jeff-Aporta/DER/src/03-plugins/00-common/tablas.ts";
import { anularUrl, anularVarios, comoUrl, crearUrl, deBase62, listarUrls, porCodigo, separaFragmento, vencido } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/fns/logica.ts";
import type { ConfigUrl, ControladorCuturl, UrlAnulada, UrlAnuladas, UrlCreada, UrlCorta } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/schemas.ts";
import { CONTENT_TYPE_JSON_CUTURL, ESTADO_ACTIVO, ESTADO_ANULADO, ESTADO_USADO, ESTADO_VENCIDO, LARGO_MINIMO_CODIGO } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/schemas.ts";

/** Configuración con los defaults aplicados. */
export function cfgDe(p: ServerPlugin): ConfigUrl { return (p.cfg ?? {}) as ConfigUrl; }

/** El controller de enlaces como lo ve la lógica: filas planas y sin relaciones. */
export function controladorDe(p: ServerPlugin): ControladorCuturl {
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
export async function empresaDe(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<string | null> {
  const svc = p.services?.["contexto"] as ((req: Request, sesion: unknown) => Promise<{ iempresa?: string | null }> | { iempresa?: string | null }) | undefined;
  if (svc) {
    const r = await svc(i.request, ctx.session);
    if (r?.iempresa) return String(r.iempresa);
  }
  const cabecera = i.request.headers.get("x-empresa");
  return cabecera ? String(cabecera).trim().slice(0, 40) : null;
}

/** Un error del acortador en JSON (con su estado). */
function errorUrl(mensaje: string, estado: number): Response {
  return new Response(JSON.stringify({ error: mensaje }), { status: estado, headers: { "content-type": CONTENT_TYPE_JSON_CUTURL } });
}

/** El estado de un enlace que ya no sirve: 410 con su código y su estado. */
function estadoUrl(codigo: string, estado: string, codigoHttp: number): Response {
  return new Response(JSON.stringify({ codigo, estado }), { status: codigoHttp, headers: { "content-type": CONTENT_TYPE_JSON_CUTURL } });
}

/** `POST url`: crea un enlace corto y devuelve su código y su URL pública. */
export async function crearUrlEn(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<UrlCreada> {
  return crearUrl(controladorDe(p), cfgDe(p).basePublica ?? "", cfgDe(p).largoMinimo ?? LARGO_MINIMO_CODIGO, await empresaDe(p, i, ctx), i.body, ahora);
}

/** `GET url/{codigo}`: redirige al destino (302) si el enlace sirve; si no, contesta su estado. */
export async function resolverUrl(p: ServerPlugin, i: ExtraRouteInput): Promise<Response> {
  const pedido = (i.params["codigo"] ?? "").trim();
  if (!pedido) throw new HttpError(400, "Falta el codigo");
  const { codigo } = separaFragmento(pedido);
  if (!codigo || deBase62(codigo) === null) throw new HttpError(400, "El codigo no es valido");
  const f = await porCodigo(controladorDe(p), codigo);
  if (!f) return errorUrl("No existe ese enlace", 404);
  const estado = String(f["estado"] ?? ESTADO_ACTIVO);
  if (estado === ESTADO_ANULADO) return estadoUrl(codigo, estado, 410);
  if (estado === ESTADO_USADO) return estadoUrl(codigo, estado, 410);
  if (vencido(f)) return estadoUrl(codigo, ESTADO_VENCIDO, 410);
  // Consultar el destino (`?json=1`) NO consume el enlace: sólo abrirlo (la redirección) lo gasta.
  if (i.query.get("json") === "1") return new Response(JSON.stringify(comoUrl(f)), { status: 200, headers: { "content-type": CONTENT_TYPE_JSON_CUTURL } });
  const como = comoUrl(f);
  const c = ctrl(p, "urls");
  await c.put(c.pojo({ ...f, visitas: como.visitas + 1, ...(como.unSoloUso ? { estado: ESTADO_USADO } : {}), fhmod: ahora() }));
  return new Response(null, { status: 302, headers: { location: String(f["destino"] ?? "") } });
}

/** `POST url/{codigo}/anular`: mata el enlace (ya no resuelve). */
export function anularUrlEn(p: ServerPlugin, i: ExtraRouteInput): Promise<UrlAnulada> {
  return anularUrl(controladorDe(p), (i.params["codigo"] ?? "").trim(), ahora);
}

/** `POST urls/anular`: anula todos los enlaces de un origen (menos el que se conserva). */
export async function anularVariosUrl(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<UrlAnuladas> {
  return anularVarios(controladorDe(p), await empresaDe(p, i, ctx), i.body, ahora);
}

/** `GET urls?origin=&idorigin=&iempresa=&tipo=`: los enlaces del consumidor. */
export async function listarUrl(p: ServerPlugin, i: ExtraRouteInput, ctx: ServerCtx): Promise<UrlCorta[]> {
  const filtros = {
    origin: i.query.get("origin") ?? undefined,
    idorigin: i.query.get("idorigin") ?? undefined,
    iempresa: i.query.get("iempresa") ?? undefined,
    tipo: i.query.get("tipo") ?? undefined,
    limite: Number(i.query.get("limite")) || undefined,
  };
  return listarUrls(controladorDe(p), await empresaDe(p, i, ctx), filtros);
}
