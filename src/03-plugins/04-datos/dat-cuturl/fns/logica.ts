/**
 * fns/logica.ts (plugin `cuturl`) — la LÓGICA del plugin: el código en base 62, el fragmento público y las operaciones del
 * acortador. Sin base de datos propia ni HTTP: las operaciones trabajan sobre el controller que les pasa el server
 * (que lo cablea).
 *
 * - El código: base 62 SENSIBLE a mayúsculas (`a` no es `A`), derivado del id que pone el motor.
 * - El fragmento: `u-<tipo>-<codigo>` (el tipo va de prefijo). El servidor resuelve igual el código pelado y el
 *   fragmento con tipo.
 * - Crear: quema el código, guarda la fila y devuelve el enlace público.
 * - Resolver: redirige (302) si el enlace está activo y no ha vencido; si está anulado, usado o vencido, contesta 410;
 *   si no existe, 404. Cada visita suma el contador. Un enlace de UN SOLO USO se consume al abrirlo.
 * - Anular: mata un enlace (o todos de un origen menos el que se conserva): es lo que evita pagar dos veces.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/cuturl.md
 */
import type { z } from "zod";
import { NotFoundError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { zodMessage } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";
import type { ControladorCuturl, EstadoUrl, FilaUrl, UrlAnulada, UrlAnuladas, UrlCreada, UrlCorta } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/schemas.ts";
import { DIGITOS_BASE62, ESTADO_ACTIVO, ESTADO_ANULADO, ESTADO_USADO, ESTADO_VENCIDO, LARGO_MINIMO_CODIGO, PREFIJO_FRAGMENTO, TIPO_PAGO, ZAnularVarios, ZCrearUrl, ZListarUrl } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-cuturl/schemas.ts";

/** Valida con un Zod y lanza 400 con el detalle. */
function validado<T>(zod: z.ZodType<T>, v: unknown): T {
  const r = zod.safeParse(v);
  if (!r.success) throw new ValidationError(zodMessage(r.error));
  return r.data;
}

/**
 * Codifica un número en base 62 (sensible a mayúsculas). `0` → `0`, `61` → `z`, `62` → `A`.
 */
export function aBase62(n: number): string {
  let x = Math.max(0, Math.floor(n));
  if (x === 0) return DIGITOS_BASE62[0]!;
  let salida = "";
  while (x > 0) {
    salida = DIGITOS_BASE62[x % 62]! + salida;
    x = Math.floor(x / 62);
  }
  return salida;
}

/**
 * Decodifica un código en base 62. `null` si el código tiene un dígito que no es de la base.
 */
export function deBase62(codigo: string): number | null {
  if (!codigo) return null;
  let x = 0;
  for (const ch of codigo) {
    const i = DIGITOS_BASE62.indexOf(ch);
    if (i < 0) return null;
    x = x * 62 + i;
  }
  return x;
}

/** El código público de un id, con el largo mínimo pedido (relleno de ceros a la izquierda). */
export function codigoDe(id: number, largoMinimo = LARGO_MINIMO_CODIGO): string {
  return aBase62(id).padStart(largoMinimo, "0");
}

/**
 * El fragmento público del enlace: `u-<tipo>-<codigo>` (el tipo es el PREFIJO; sin tipo, `u-<codigo>`).
 */
export function fragmentoUrl(codigo: string, tipo?: string | null): string {
  const t = (tipo ?? "").trim();
  return t ? `${PREFIJO_FRAGMENTO}${t}-${codigo}` : `${PREFIJO_FRAGMENTO}${codigo}`;
}

/**
 * Separa un fragmento (`u-<tipo>-<codigo>` o `u-<codigo>`): devuelve el tipo (null si no lo hay) y el código.
 * El código nunca lleva guiones (es base 62), así que el último guion separa el tipo del código.
 */
export function separaFragmento(fragmento: string): { tipo: string | null; codigo: string } {
  const limpio = (fragmento ?? "").trim().replace(/^#/, "").replace(new RegExp(`^${PREFIJO_FRAGMENTO}`), "");
  const corte = limpio.lastIndexOf("-");
  if (corte <= 0) return { tipo: null, codigo: limpio };
  return { tipo: limpio.slice(0, corte), codigo: limpio.slice(corte + 1) };
}

/** La URL pública de un código (`basePublica#u-<tipo>-<codigo>`). */
export function urlPublica(basePublica: string, codigo: string, tipo?: string | null): string {
  const base = (basePublica ?? "").replace(/#.*$/, "").replace(/\/+$/, "");
  return `${base}#${fragmentoUrl(codigo, tipo)}`;
}

/** El enlace corto de una fila. */
export function comoUrl(f: FilaUrl): UrlCorta {
  return {
    codigo: String(f["codigo"] ?? ""),
    destino: String(f["destino"] ?? ""),
    tipo: String(f["tipo"] ?? TIPO_PAGO),
    iempresa: f["iempresa"] == null ? null : String(f["iempresa"]),
    origin: f["origin"] == null ? null : String(f["origin"]),
    idorigin: f["idorigin"] == null ? null : String(f["idorigin"]),
    estado: String(f["estado"] ?? ESTADO_ACTIVO) as EstadoUrl,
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

/** Crea un enlace corto y devuelve su código y su URL pública. */
export async function crearUrl(ctrl: ControladorCuturl, basePublica: string, largoMinimo: number, iempresa: string | null, input: unknown, ahora: () => string): Promise<UrlCreada> {
  const d = validado(ZCrearUrl, input);
  if (!/^https?:\/\//i.test(d.destino)) throw new ValidationError("El destino debe ser una URL http(s)");
  const expira = d.expira ?? (d.ttlMinutos ? new Date(Date.now() + d.ttlMinutos * 60000).toISOString() : null);
  const id = await ctrl.post({
    destino: d.destino,
    tipo: d.tipo ?? TIPO_PAGO,
    iempresa: d.iempresa ?? iempresa,
    origin: d.origin ?? null,
    idorigin: d.idorigin ?? null,
    estado: ESTADO_ACTIVO,
    expira,
    visitas: 0,
    unSoloUso: d.unSoloUso ?? false,
    fhcre: ahora(),
  });
  const codigo = codigoDe(Number(id["idurl"] ?? 0), largoMinimo);
  await ctrl.put({ ...id, codigo });
  return { codigo, url: urlPublica(basePublica, codigo, d.tipo ?? TIPO_PAGO), destino: d.destino, tipo: d.tipo ?? TIPO_PAGO, estado: ESTADO_ACTIVO, expira, unSoloUso: d.unSoloUso ?? false };
}

/** El enlace por su código (null si no existe). */
export async function porCodigo(ctrl: ControladorCuturl, codigo: string): Promise<FilaUrl | null> {
  const filas = await ctrl.query({ where: { codigo }, pageSize: 1 });
  const f = filas[0];
  return f ?? null;
}

/** Anula un enlace por su código (admite el código pelado o con el prefijo de tipo). */
export async function anularUrl(ctrl: ControladorCuturl, pedido: string, ahora: () => string): Promise<UrlAnulada> {
  const codigo = separaFragmento(pedido).codigo;
  const f = await porCodigo(ctrl, codigo);
  if (!f) throw new NotFoundError("No existe ese enlace");
  if (String(f["estado"]) === ESTADO_ANULADO) return { codigo, estado: ESTADO_ANULADO };
  await ctrl.put({ ...f, estado: ESTADO_ANULADO, fhmod: ahora() });
  return { codigo, estado: ESTADO_ANULADO };
}

/** Anula todos los enlaces de un origen, menos el que se conserva. */
export async function anularVarios(ctrl: ControladorCuturl, iempresa: string | null, input: unknown, ahora: () => string): Promise<UrlAnuladas> {
  const d = validado(ZAnularVarios, input);
  const where: Record<string, unknown> = { origin: d.origin, idorigin: d.idorigin, estado: ESTADO_ACTIVO };
  const empresa = d.iempresa ?? iempresa;
  if (empresa) where["iempresa"] = empresa;
  const candidatos = await ctrl.query({ where, pageSize: 500 });
  const anulados: string[] = [];
  for (const f of candidatos) {
    const codigo = String(f["codigo"] ?? "");
    if (d.conservar && codigo === d.conservar) continue;
    await ctrl.put({ ...f, estado: ESTADO_ANULADO, fhmod: ahora() });
    anulados.push(codigo);
  }
  return { anulados };
}

/** Los enlaces del consumidor, con los filtros pedidos. */
export async function listarUrls(ctrl: ControladorCuturl, iempresa: string | null, filtros: unknown): Promise<UrlCorta[]> {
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

/** El estado de un enlace para el que se pide el destino (sin gastarlo). */
export function estadoDeUrl(f: FilaUrl): { codigo: string; estado: string } {
  const codigo = String(f["codigo"] ?? "");
  const estado = String(f["estado"] ?? ESTADO_ACTIVO);
  if (estado === ESTADO_ANULADO || estado === ESTADO_USADO) return { codigo, estado };
  if (vencido(f)) return { codigo, estado: ESTADO_VENCIDO };
  return { codigo, estado: ESTADO_ACTIVO };
}
