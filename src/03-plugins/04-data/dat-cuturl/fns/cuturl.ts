/**
 * Catálogo de funciones (plugin `cuturl`) — la LÓGICA del plugin: el id en base 36, el enlace público, el GATEWAY de
 * redirección y las operaciones del acortador. Sin base de datos propia ni HTTP: las operaciones trabajan sobre el
 * controller que les pasa el server (que lo cablea).
 *
 * - El id: el autoincremental del motor en BASE 36 (la pk `b36`: `1`, `2`… `z`, `10`…). El código en base 62 se
 *   eliminó (8-dic-2026): los códigos legados se reconocen con la tabla `CODIGOS_LEGADOS`.
 * - El enlace público: `<basePublica>/x/<id>` (el GATEWAY `GET /x/<id>` responde 302 al destino).
 * - Crear: guarda la fila (el motor pone el id) y devuelve el enlace público.
 * - Redirigir (el GATEWAY): 302 al destino si el enlace está activo y no ha vencido; 410 si está anulado, usado o
 *   vencido; 404 si el id no existe o no es válido. Cada visita suma al contador. Un enlace de UN SOLO USO se
 *   consume al abrirlo.
 * - Anular: mata un enlace (o todos los de un origen menos el que se conserva): es lo que evita pagar dos veces.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/cuturl.md
 */
import type { z } from "zod";
import { NotFoundError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { zodMessage } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";
import type { CuturlController, EstadoUrl, FilaUrl, Redirect, UrlAnulada, UrlAnuladas, UrlCreada, UrlCorta } from "../schemas.ts";
import { CODIGOS_LEGADOS, PREFIJO_GATEWAY, ZAnularVarios, ZCrearUrl, ZListarUrl } from "../schemas.ts";

/** Valida con un Zod y lanza 400 con el detalle. */
function validado<T>(zod: z.ZodType<T>, v: unknown): T {
  const r = zod.safeParse(v);
  if (!r.success) throw new ValidationError(zodMessage(r.error));
  return r.data;
}

/**
 * El id en base 36 de un token pedido (el del GATEWAY o el de una consulta): `null` si no es un id válido.
 *
 * - Un código LEGADO (base 62, con relleno: `00000A`) se traduce a su id (`10`) con la tabla de equivalencias.
 * - El resto se normaliza: espacios fuera y MAYÚSCULAS dentro (`" 1A "` → `1a`): el id es en minúsculas.
 */
export function idDe(token: string): string | null {
  const bruto = (token ?? "").trim();
  if (!bruto) return null;
  const legado = CODIGOS_LEGADOS[bruto];
  if (legado) return legado;
  const limpio = bruto.toLowerCase();
  if (!/^[0-9a-z]+$/.test(limpio)) return null;
  const n = parseInt(limpio, 36);
  if (!Number.isFinite(n)) return null;
  return n.toString(36);
}

/** La URL pública de un id (`<basePublica>/x/<id>`): el GATEWAY que redirige al destino. */
export function publicUrl(basePublica: string, id: string): string {
  const base = (basePublica ?? "").replace(/#.*$/, "").replace(/\/+$/, "");
  return `${base}/${PREFIJO_GATEWAY}/${id}`;
}

/** El enlace corto de una fila. */
export function comoUrl(f: FilaUrl): UrlCorta {
  return {
    id: String(f["idurl"] ?? ""),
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
export function vencido(f: FilaUrl): boolean {
  const expira = f["expira"];
  if (!expira) return false;
  const t = Date.parse(String(expira));
  return !Number.isNaN(t) && t < Date.now();
}

/** ¿El destino es una URL que se puede redirigir? (sólo `http`/`https`: nunca `javascript:`, `data:` ni `file:`). */
export function destinoSeguro(destino: string): boolean {
  return /^https?:\/\//i.test((destino ?? "").trim());
}

/** Crea un enlace corto y devuelve su id y su URL pública. */
export async function createUrl(ctrl: CuturlController, basePublica: string, iempresa: string | null, input: unknown, ahora: () => string): Promise<UrlCreada> {
  const d = validado(ZCrearUrl, input);
  if (!destinoSeguro(d.destino)) throw new ValidationError("El destino debe ser una URL http(s)");
  const expira = d.expira ?? (d.ttlMinutos ? new Date(Date.now() + d.ttlMinutos * 60000).toISOString() : null);
  const fila = await ctrl.post({
    destino: d.destino,
    tipo: d.tipo ?? "pago",
    iempresa: d.iempresa ?? iempresa,
    origin: d.origin ?? null,
    idorigin: d.idorigin ?? null,
    estado: "activo",
    expira,
    visitas: 0,
    unSoloUso: d.unSoloUso ?? false,
    fhcre: ahora(),
  });
  const id = String(fila["idurl"] ?? "");
  return { id, url: publicUrl(basePublica, id), destino: d.destino, tipo: d.tipo ?? "pago", estado: "activo", expira, unSoloUso: d.unSoloUso ?? false };
}

/** El enlace por su id (null si no existe). */
export async function porId(ctrl: CuturlController, id: string): Promise<FilaUrl | null> {
  const fila = await ctrl.get({ idurl: id });
  return fila ?? null;
}

/** El estado de un enlace para el que se pide el destino (sin gastarlo). */
export function urlState(f: FilaUrl): { id: string; estado: EstadoUrl } {
  const id = String(f["idurl"] ?? "");
  const estado = String(f["estado"] ?? "activo");
  if (estado === "anulado" || estado === "usado") return { id, estado };
  if (vencido(f)) return { id, estado: "vencido" };
  return { id, estado: "activo" };
}

/**
 * El GATEWAY: qué hay que contestar para un token pedido.
 *
 * - `ok`: el destino registrado (el que se pone en la cabecera `Location`): sólo `http`/`https` y sólo de una fila
 *   registrada (nunca de un parámetro del request: no hay redirección abierta).
 * - `anulado`/`usado`/`vencido`: 410 (el enlace ya no sirve).
 * - `inexistente`/`invalido`: 404 (no hay ese enlace).
 */
export async function redirigirUrl(ctrl: CuturlController, token: string, ahora: () => string): Promise<Redirect> {
  const id = idDe(token);
  if (!id) return { ok: false, id: String(token ?? "").trim(), estado: "invalido" };
  const f = await porId(ctrl, id);
  if (!f) return { ok: false, id, estado: "inexistente" };
  const estado = urlState(f).estado;
  if (estado === "anulado" || estado === "usado" || estado === "vencido") return { ok: false, id, estado };
  if (estado !== "activo") return { ok: false, id, estado: "inexistente" };
  const destino = String(f["destino"] ?? "");
  if (!destinoSeguro(destino)) return { ok: false, id, estado: "inexistente" };
  const como = comoUrl(f);
  await ctrl.put({ ...f, visitas: como.visitas + 1, ...(como.unSoloUso ? { estado: "usado" } : {}), fhmod: ahora() });
  return { ok: true, id, destino };
}

/** Anula un enlace por su id (admite el id pelado o un código legado). */
export async function anularUrl(ctrl: CuturlController, pedido: string, ahora: () => string): Promise<UrlAnulada> {
  const id = idDe(pedido);
  if (!id) throw new NotFoundError("No existe ese enlace");
  const f = await porId(ctrl, id);
  if (!f) throw new NotFoundError("No existe ese enlace");
  if (String(f["estado"]) === "anulado") return { id, estado: "anulado" };
  await ctrl.put({ ...f, estado: "anulado", fhmod: ahora() });
  return { id, estado: "anulado" };
}

/** Anula todos los enlaces de un origen, menos el que se conserva. */
export async function anularVarios(ctrl: CuturlController, iempresa: string | null, input: unknown, ahora: () => string): Promise<UrlAnuladas> {
  const d = validado(ZAnularVarios, input);
  const where: Record<string, unknown> = { origin: d.origin, idorigin: d.idorigin, estado: "activo" };
  const empresa = d.iempresa ?? iempresa;
  if (empresa) where["iempresa"] = empresa;
  const conservar = d.conservar ? idDe(d.conservar) : null;
  const candidatos = await ctrl.query({ where, pageSize: 500 });
  const anulados: string[] = [];
  for (const f of candidatos) {
    const id = String(f["idurl"] ?? "");
    if (conservar && id === conservar) continue;
    await ctrl.put({ ...f, estado: "anulado", fhmod: ahora() });
    anulados.push(id);
  }
  return { anulados };
}

/** Los enlaces del consumidor, con los filtros pedidos. */
export async function listUrls(ctrl: CuturlController, iempresa: string | null, filtros: unknown): Promise<UrlCorta[]> {
  const d = validado(ZListarUrl, filtros ?? {});
  const where: Record<string, unknown> = {};
  if (d.origin) where["origin"] = d.origin;
  if (d.idorigin) where["idorigin"] = d.idorigin;
  if (d.tipo) where["tipo"] = d.tipo;
  const empresa = d.iempresa ?? iempresa;
  if (empresa) where["iempresa"] = empresa;
  const filas = await ctrl.query({ where, orderBy: "-idurl", pageSize: d.limite ?? 100 });
  return filas.map((f) => comoUrl(f));
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `publicUrl` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const urlPublica = publicUrl;
/** @deprecated Renombrado a `createUrl` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const crearUrl = createUrl;
/** @deprecated Renombrado a `urlState` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const estadoDeUrl = urlState;
/** @deprecated Renombrado a `listUrls` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const listarUrls = listUrls;
