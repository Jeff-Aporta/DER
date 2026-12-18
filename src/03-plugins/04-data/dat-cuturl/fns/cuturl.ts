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
import type { CuturlController, StateUrl, RowUrl, Redirect, UrlAnulada, UrlAnuladas, UrlCreada, UrlCorta } from "../schemas.ts";
import { CODES_LEGACY, PREFIX_GATEWAY, ZRevokeSeveral, ZCreateUrl, ZListUrl } from "../schemas.ts";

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
export function idOf(token: string): string | null {
  const bruto = (token ?? "").trim();
  if (!bruto) return null;
  const legado = CODES_LEGACY[bruto];
  if (legado) return legado;
  const clean = bruto.toLowerCase();
  if (!/^[0-9a-z]+$/.test(clean)) return null;
  const n = parseInt(clean, 36);
  if (!Number.isFinite(n)) return null;
  return n.toString(36);
}
/** @deprecated Renombrado a `idOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const idDe = idOf;


/** La URL pública de un id (`<basePublica>/x/<id>`): el GATEWAY que redirige al destino. */
export function publicUrl(basePublic: string, id: string): string {
  const base = (basePublic ?? "").replace(/#.*$/, "").replace(/\/+$/, "");
  return `${base}/${PREFIX_GATEWAY}/${id}`;
}

/** El enlace corto de una fila. */
export function likeUrl(f: RowUrl): UrlCorta {
  return {
    id: String(f["idurl"] ?? ""),
    destino: String(f["destino"] ?? ""),
    tipo: String(f["tipo"] ?? "pago"),
    iempresa: f["iempresa"] == null ? null : String(f["iempresa"]),
    origin: f["origin"] == null ? null : String(f["origin"]),
    idorigin: f["idorigin"] == null ? null : String(f["idorigin"]),
    estado: String(f["estado"] ?? "activo") as StateUrl,
    expira: f["expira"] == null ? null : String(f["expira"]),
    visitas: Number(f["visitas"] ?? 0),
    unSoloUso: f["unSoloUso"] === true || f["unSoloUso"] === 1 || f["unSoloUso"] === "1",
    fhcre: f["fhcre"] == null ? null : String(f["fhcre"]),
  };
}
/** @deprecated Renombrado a `likeUrl` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const comoUrl = likeUrl;


/** ¿El enlace ya venció? */
export function expired(f: RowUrl): boolean {
  const expires = f["expira"];
  if (!expires) return false;
  const t = Date.parse(String(expires));
  return !Number.isNaN(t) && t < Date.now();
}
/** @deprecated Renombrado a `expired` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const vencido = expired;


/** ¿El destino es una URL que se puede redirigir? (sólo `http`/`https`: nunca `javascript:`, `data:` ni `file:`). */
export function targetSecure(target: string): boolean { return /^https?:\/\//i.test((target ?? "").trim()); }
/** @deprecated Renombrado a `targetSecure` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const destinoSeguro = targetSecure;


/** Crea un enlace corto y devuelve su id y su URL pública. */
export async function createUrl(ctrl: CuturlController, basePublic: string, iempresa: string | null, input: unknown, ahora: () => string): Promise<UrlCreada> {
  const d = validado(ZCreateUrl, input);
  if (!targetSecure(d.destino)) throw new ValidationError("El destino debe ser una URL http(s)");
  const expires = d.expira ?? (d.ttlMinutos ? new Date(Date.now() + d.ttlMinutos * 60000).toISOString() : null);
  const row = await ctrl.post({
    destino: d.destino,
    tipo: d.tipo ?? "pago",
    iempresa: d.iempresa ?? iempresa,
    origin: d.origin ?? null,
    idorigin: d.idorigin ?? null,
    estado: "activo",
    expira: expires,
    visitas: 0,
    unSoloUso: d.unSoloUso ?? false,
    fhcre: ahora(),
  });
  const id = String(row["idurl"] ?? "");
  return { id, url: publicUrl(basePublic, id), destino: d.destino, tipo: d.tipo ?? "pago", estado: "activo", expira: expires, unSoloUso: d.unSoloUso ?? false };
}

/** El enlace por su id (null si no existe). */
export async function porId(ctrl: CuturlController, id: string): Promise<RowUrl | null> {
  const row = await ctrl.get({ idurl: id });
  return row ?? null;
}

/** El estado de un enlace para el que se pide el destino (sin gastarlo). */
export function urlState(f: RowUrl): { id: string; estado: StateUrl } {
  const id = String(f["idurl"] ?? "");
  const state = String(f["estado"] ?? "activo");
  if (state === "anulado" || state === "usado") return { id, estado: state };
  if (expired(f)) return { id, estado: "vencido" };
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
export async function redirectUrl(ctrl: CuturlController, token: string, ahora: () => string): Promise<Redirect> {
  const id = idOf(token);
  if (!id) return { ok: false, id: String(token ?? "").trim(), estado: "invalido" };
  const f = await porId(ctrl, id);
  if (!f) return { ok: false, id, estado: "inexistente" };
  const state = urlState(f).estado;
  if (state === "anulado" || state === "usado" || state === "vencido") return { ok: false, id, estado: state };
  if (state !== "activo") return { ok: false, id, estado: "inexistente" };
  const target = String(f["destino"] ?? "");
  if (!targetSecure(target)) return { ok: false, id, estado: "inexistente" };
  const like = likeUrl(f);
  await ctrl.put({ ...f, visitas: like.visitas + 1, ...(like.unSoloUso ? { estado: "usado" } : {}), fhmod: ahora() });
  return { ok: true, id, destino: target };
}
/** @deprecated Renombrado a `redirectUrl` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const redirigirUrl = redirectUrl;


/** Anula un enlace por su id (admite el id pelado o un código legado). */
export async function revokeUrl(ctrl: CuturlController, pedido: string, ahora: () => string): Promise<UrlAnulada> {
  const id = idOf(pedido);
  if (!id) throw new NotFoundError("No existe ese enlace");
  const f = await porId(ctrl, id);
  if (!f) throw new NotFoundError("No existe ese enlace");
  if (String(f["estado"]) === "anulado") return { id, estado: "anulado" };
  await ctrl.put({ ...f, estado: "anulado", fhmod: ahora() });
  return { id, estado: "anulado" };
}
/** @deprecated Renombrado a `revokeUrl` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const anularUrl = revokeUrl;


/** Anula todos los enlaces de un origen, menos el que se conserva. */
export async function revokeSeveral(ctrl: CuturlController, iempresa: string | null, input: unknown, ahora: () => string): Promise<UrlAnuladas> {
  const d = validado(ZRevokeSeveral, input);
  const where: Record<string, unknown> = { origin: d.origin, idorigin: d.idorigin, estado: "activo" };
  const company = d.iempresa ?? iempresa;
  if (company) where["iempresa"] = company;
  const conservar = d.conservar ? idOf(d.conservar) : null;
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
/** @deprecated Renombrado a `revokeSeveral` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const anularVarios = revokeSeveral;


/** Los enlaces del consumidor, con los filtros pedidos. */
export async function listUrls(ctrl: CuturlController, iempresa: string | null, filters: unknown): Promise<UrlCorta[]> {
  const d = validado(ZListUrl, filters ?? {});
  const where: Record<string, unknown> = {};
  if (d.origin) where["origin"] = d.origin;
  if (d.idorigin) where["idorigin"] = d.idorigin;
  if (d.tipo) where["tipo"] = d.tipo;
  const company = d.iempresa ?? iempresa;
  if (company) where["iempresa"] = company;
  const rows = await ctrl.query({ where, orderBy: "-idurl", pageSize: d.limite ?? 100 });
  return rows.map((f) => likeUrl(f));
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `publicUrl` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const urlPublic = publicUrl
/** @deprecated Renombrado a `urlPublic` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const urlPublica = urlPublic;
;
/** @deprecated Renombrado a `createUrl` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const crearUrl = createUrl;
/** @deprecated Renombrado a `urlState` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const stateOfUrl = urlState
/** @deprecated Renombrado a `stateOfUrl` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const estadoDeUrl = stateOfUrl;
;
/** @deprecated Renombrado a `listUrls` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const listarUrls = listUrls;
