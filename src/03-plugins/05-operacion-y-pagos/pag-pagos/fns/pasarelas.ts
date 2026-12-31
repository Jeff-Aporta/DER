/**
 * fns/pasarelas.ts (plugin `pagos`) — las PASARELAS compartidas y su REPARTO por empresa: guardar el reparto entero de
 * una empresa (los pesos que dentro de cada metodo suman el 100 %) y el resumen de lo cobrado.
 *
 * - La pasarela es de la APP; la empresa tiene su reparto (que pasarela recibe que parte).
 * - El efectivo no lleva peso (no es una cuenta a la que se reparta) y una sola cuenta en el metodo vale el 100 %.
 * - Una pasarela con enlaces VIVOS (pagos sin pagar) o con repartos activos no se borra.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/pagos.md
 */
import { HttpError, ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ServerCtx } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import type { ContextoPagos, EntradaReparto, FilaPasarela, FilaReparto, GrupoReparto, RepartoGuardado, ResumenCuenta, ResumenPagos } from "../schemas.ts";
import { ESTADOS_ENLACE_VIVO, LIMITE_CONSULTA } from "../schemas.ts";
import { pesosNormales, validaReparto } from "./reparto.ts";
import { cifraLlaves, mascaraDe } from "./cifrado.ts";
import { appDe } from "./reglas.ts";

/** La fecha de ahora en ISO (las columnas `datetime` se guardan asi en todos los motores). */
function ahora(): string { return new Date().toISOString(); }

/** La app de la peticion (la de la cabecera `x-app` o la del claim de la sesion). */
export function appDePeticion(ctx: ServerCtx): string | null {
  return appDe(ctx.request?.headers.get("x-app") ?? "", (ctx.session?.claims ?? {})["iapp"]);
}

/** Las filas de una app (las de otra app no se ven: cada pasarela es de la suya). */
export function soloLaApp<T extends { iapp?: string | null }>(filas: T[], ctx: ServerCtx): T[] {
  const app = appDePeticion(ctx);
  if (!app) return filas;
  return filas.filter((f) => f.iapp === app);
}

/** La pasarela por su id (de la app). */
async function pasarelaPorId(ctx: ContextoPagos, iapp: string, ipasarela: string): Promise<FilaPasarela | null> {
  const fila = await ctx.pasarelas.get({ ipasarela });
  if (!fila) return null;
  const pasarela = fila as unknown as FilaPasarela;
  return pasarela.iapp === iapp ? pasarela : null;
}

/** Los repartos de una empresa (con su pasarela y su peso). */
async function repartoDeEmpresa(ctx: ContextoPagos, iapp: string, iempresa: string): Promise<FilaReparto[]> {
  const filas = await ctx.repartos.query({ where: { iapp, iempresa }, orderBy: "id", pageSize: LIMITE_CONSULTA });
  return filas as unknown as FilaReparto[];
}

/**
 * Las llaves de una pasarela se CIFRAN antes de guardarse (y solo sale su mascara). Devuelve el mensaje de error o
 * `null` (todo bien). Sin secreto de cifrado en la configuracion, las llaves no se guardan.
 */
export async function cifraLasLlaves(ctx: ContextoPagos, p: Record<string, unknown>): Promise<string | null> {
  const llaves = p["llaves"];
  if (!llaves || typeof llaves !== "object") return null;
  const secreto = ctx.cfg.cifrado?.secreto?.trim();
  if (!secreto) return "Falta el secreto de cifrado de las llaves (cfg.cifrado.secreto): no se pueden guardar";
  const plano = llaves as Record<string, unknown>;
  p["mascara"] = mascaraDe(plano);
  p["llaves"] = await cifraLlaves(plano, secreto);
  return null;
}

/**
 * Una cuenta necesita cuenta o llave Bre-B, y su metodo es el de su pasarela. Devuelve el mensaje de error o `null`.
 */
export async function validaLaCuenta(ctx: ContextoPagos, p: Record<string, unknown>): Promise<string | null> {
  const numero = String(p["numero"] ?? "").trim();
  const breb = String(p["breb_valor"] ?? "").trim();
  if (!numero && !breb) return "La cuenta necesita el número de la cuenta o la llave Bre-B";
  const ipasarela = String(p["ipasarela"] ?? "").trim();
  if (!ipasarela) return "La cuenta necesita su pasarela";
  const fila = await ctx.pasarelas.get({ ipasarela });
  if (!fila) return `La pasarela «${ipasarela}» no existe`;
  const pasarela = fila as unknown as FilaPasarela;
  p["metodo"] = pasarela.metodo;
  if (!p["iapp"]) p["iapp"] = pasarela.iapp;
  if (p["bactiva"] === undefined || p["bactiva"] === null) p["bactiva"] = true;
  return null;
}

/**
 * El reparto de una empresa: su metodo y su app salen de su pasarela. Devuelve el mensaje de error o `null`.
 */
export async function validaElReparto(ctx: ContextoPagos, p: Record<string, unknown>): Promise<string | null> {
  const ipasarela = String(p["ipasarela"] ?? "").trim();
  if (!ipasarela) return "El reparto necesita su pasarela";
  const fila = await ctx.pasarelas.get({ ipasarela });
  if (!fila) return `La pasarela «${ipasarela}» no existe`;
  const pasarela = fila as unknown as FilaPasarela;
  p["metodo"] = pasarela.metodo;
  if (!p["iapp"]) p["iapp"] = pasarela.iapp;
  if (!p["iempresa"]) return "El reparto necesita su empresa";
  if (p["bactivo"] === undefined || p["bactivo"] === null) p["bactivo"] = true;
  return null;
}

/**
 * Los valores de fabrica: la fecha del valor (la pone el servidor). Devuelve el mensaje de error o `null`.
 */
export function validaElValor(p: Record<string, unknown>): string | null {
  if (!p["fhactual"]) p["fhactual"] = new Date().toISOString();
  return null;
}

/**
 * Guarda el reparto ENTERO de una empresa: si los pesos de un metodo no suman el 100 % no se guarda NADA (422 con lo que
 * falta o lo que sobra). El efectivo no lleva peso y una sola pasarela en el metodo vale el 100 %.
 */
export async function guardarReparto(ctx: ContextoPagos, iapp: string, entrada: EntradaReparto): Promise<RepartoGuardado> {
  const iempresa = entrada.iempresa.trim();
  if (!iempresa) throw new ValidationError("Falta la empresa del reparto");
  const vistos = new Set<string>();
  const grupos: GrupoReparto[] = [];
  for (const r of entrada.repartos) {
    if (vistos.has(r.ipasarela)) throw new HttpError(422, `La pasarela «${r.ipasarela}» está repetida en el reparto`);
    vistos.add(r.ipasarela);
    const pasarela = await pasarelaPorId(ctx, iapp, r.ipasarela);
    if (!pasarela) throw new ValidationError(`La pasarela «${r.ipasarela}» no existe`);
    grupos.push({ metodo: pasarela.metodo, ipasarela: r.ipasarela, peso_bp: r.peso_bp });
  }
  const normalizados = pesosNormales(grupos);
  const descuadre = validaReparto(normalizados);
  if (descuadre) {
    const que = descuadre.faltan > 0 ? `faltan ${descuadre.faltan}` : `sobran ${descuadre.sobran}`;
    throw new HttpError(422, `El reparto de «${iempresa}» no suma el 100 % en «${descuadre.metodo}»: ${que} puntos básicos`, { metodo: descuadre.metodo, faltan: descuadre.faltan, sobran: descuadre.sobran });
  }
  const existentes = await repartoDeEmpresa(ctx, iapp, iempresa);
  const porPasarela = new Map(existentes.map((r) => [r.ipasarela, r]));
  for (const previa of existentes) {
    if (!vistos.has(previa.ipasarela)) await ctx.repartos.delete({ id: previa.id });
  }
  const guardados: FilaReparto[] = [];
  for (const g of normalizados) {
    const previa = porPasarela.get(g.ipasarela);
    const cambia = !previa || previa.peso_bp !== g.peso_bp;
    const fila = { iapp, iempresa, ipasarela: g.ipasarela, metodo: g.metodo, peso_bp: g.peso_bp, bactiva: true, fhcre: cambia ? ahora() : (previa?.fhcre ?? ahora()) };
    const guardado = previa ? await ctx.repartos.put({ ...previa, ...fila }) : await ctx.repartos.post(fila);
    guardados.push(guardado as unknown as FilaReparto);
  }
  return { iempresa, repartos: guardados };
}

/** El reparto pedido de una empresa: el peso de cada pasarela (en puntos basicos). */
async function pesosPedidos(ctx: ContextoPagos, iapp: string): Promise<Map<string, number>> {
  const filas = await ctx.repartos.query({ where: { iapp, bactiva: true }, pageSize: LIMITE_CONSULTA });
  const pesos = new Map<string, number>();
  for (const f of filas as unknown as FilaReparto[]) {
    const clave = `${f.iempresa}::${f.ipasarela}`;
    pesos.set(clave, f.peso_bp);
  }
  return pesos;
}

/** El resumen de los cobros: el total y, por cuenta, lo recibido, los cobros y los porcentajes (real y pedido). */
export async function resumenDe(ctx: ContextoPagos, iapp: string, iempresa: string | null, desde: string | null, hasta: string | null): Promise<ResumenPagos> {
  const where: Record<string, unknown> = { iapp, estado: "aprobado" };
  if (iempresa) where["iempresa"] = iempresa;
  const filas = await ctx.intentos.query({ where, pageSize: LIMITE_CONSULTA });
  const pesos = await pesosPedidos(ctx, iapp);
  const cuentas = new Map<string, { ipasarela: string; iempresa: string | null; recibido: number; cobros: number }>();
  let total = 0;
  let cobros = 0;
  for (const f of filas as unknown as { iempresa: string | null; ipasarela: string | null; monto: number; fh_pago: string | null; fhcre: string | null }[]) {
    const fecha = f.fh_pago ?? f.fhcre ?? "";
    if (desde && fecha && fecha < desde) continue;
    if (hasta && fecha && fecha > hasta) continue;
    if (!f.ipasarela) continue;
    const clave = `${f.iempresa ?? ""}::${f.ipasarela}`;
    const previa = cuentas.get(clave);
    const recibido = (previa?.recibido ?? 0) + Number(f.monto ?? 0);
    cuentas.set(clave, { ipasarela: f.ipasarela, iempresa: f.iempresa, recibido, cobros: (previa?.cobros ?? 0) + 1 });
    total += Number(f.monto ?? 0);
    cobros += 1;
  }
  const pasarelas = await ctx.pasarelas.query({ where: { iapp }, pageSize: LIMITE_CONSULTA });
  const porId = new Map((pasarelas as unknown as FilaPasarela[]).map((p) => [p.ipasarela, p]));
  const lista: ResumenCuenta[] = [];
  for (const c of cuentas.values()) {
    const pasarela = porId.get(c.ipasarela);
    const peso = pesos.get(`${c.iempresa ?? ""}::${c.ipasarela}`) ?? 0;
    lista.push({ ipasarela: c.ipasarela, iempresa: c.iempresa, nombre: pasarela?.nombre ?? "", metodo: pasarela?.metodo ?? "linea", proveedor: pasarela?.proveedor ?? "manual", recibido: c.recibido, cobros: c.cobros, pct_real: total > 0 ? Math.round((c.recibido / total) * 10000) / 100 : 0, pct_pedido: Math.round((peso / 10000) * 10000) / 100 });
  }
  lista.sort((a, b) => b.recibido - a.recibido);
  return { iempresa, total, cobros, cuentas: lista };
}

/** Por que no se puede borrar una pasarela (o `null` si se puede): el efectivo es de fabrica y no se borra nunca. */
export async function motivoDeBorrado(ctx: ContextoPagos, iapp: string, pasarela: FilaPasarela): Promise<string | null> {
  if (pasarela.metodo === "efectivo") return "La pasarela de efectivo es de fábrica y no se borra";
  const enlaces = await ctx.intentos.query({ where: { iapp, ipasarela: pasarela.ipasarela }, pageSize: LIMITE_CONSULTA });
  const vivosReal = (enlaces as unknown as { estado: string }[]).filter((f) => (ESTADOS_ENLACE_VIVO as readonly string[]).includes(f.estado));
  if (vivosReal.length) return `La pasarela tiene ${vivosReal.length} enlace(s) vivo(s): no se borra`;
  const repartos = await ctx.repartos.query({ where: { iapp, ipasarela: pasarela.ipasarela, bactiva: true }, pageSize: LIMITE_CONSULTA });
  const empresas = new Set((repartos as unknown as FilaReparto[]).map((r) => r.iempresa));
  if (empresas.size) return `La usan ${empresas.size} empresa(s) en su reparto: no se borra`;
  return null;
}
