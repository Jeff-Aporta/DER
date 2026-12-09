/**
 * lu/reacciones.ts (plugin de reacciones) — la LÓGICA del plugin: las operaciones de negocio y las funciones puras.
 * Sin base de datos propia ni HTTP: las operaciones trabajan sobre el controller que les pasa el server (que lo cablea).
 *
 * - `reaccionar` (conmuta): si la persona ya tenía ese tipo, lo quita; si no, lo pone (y si la app admite una sola,
 *   cambia la que hubiera). `cambiar` deja exactamente el tipo que se pide.
 * - `resumen` / `votantes`: las métricas por TIPO y quién reaccionó (las reacciones no son anónimas).
 * - El catálogo es de la app: sus tipos (código + emoji) y cuántas reacciones admite cada persona.
 * - Las puras: el catálogo, el emoji, la validación del tipo, la paginación normalizada y el resumen construido.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/reacciones.md
 */
import { ValidationError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import { zodMessage } from "@Jeff-Aporta/DER/src/01-objects/zod.ts";
import { MAX_FILAS_RESUMEN, MAX_FILAS_VOTANTES, MAX_IREFS_RESUMEN, MAX_PAGE_VOTANTES, PAGE_SIZE_VOTANTES, ZReaccionar } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/schemas.ts";
import type { CatalogoReacciones, CatalogoVisto, ControladorReacciones, ContextoReacciones, OpcionesVotantes, PaginaVotantes, ReaccionarInput, ReaccionFila, ResumenReacciones, ResultadoReaccion, TipoReaccion, VotanteReaccion } from "@Jeff-Aporta/DER/src/03-plugins/03-comunicacion/com-reacciones/schemas.ts";

/** El catálogo de la app activa: sus tipos y el máximo por persona (si el app no tiene catálogo, el general). */
export function catalogoDe(ctx: ContextoReacciones): CatalogoReacciones {
  const clave = ctx.iapp ?? "";
  return ctx.cfg.catalogo[clave] ?? { tipos: [], maxPorUsuario: null };
}

/** Los tipos del catálogo, ordenados (los que no declaran orden, al final y por código). */
export function tiposDe(ctx: ContextoReacciones): TipoReaccion[] {
  const tipos = [...catalogoDe(ctx).tipos];
  return tipos.sort((a, b) => {
    const oa = a.orden ?? Number.MAX_SAFE_INTEGER;
    const ob = b.orden ?? Number.MAX_SAFE_INTEGER;
    if (oa !== ob) return oa - ob;
    return a.codigo.localeCompare(b.codigo);
  });
}

/** Cuántas reacciones admite cada persona en esta app (una, si nadie dice otra cosa). */
export function maxDe(ctx: ContextoReacciones): number { return catalogoDe(ctx).maxPorUsuario ?? ctx.cfg.maxPorUsuario; }

/** El emoji de un código: el del catálogo o el propio código (si la app no tiene catálogo, el código es el emoji). */
export function emojiDe(ctx: ContextoReacciones, codigo: string): string {
  const tipo = catalogoDe(ctx).tipos.find((t) => t.codigo === codigo);
  return tipo ? tipo.emoji : codigo;
}

/** Valida que el código sea del catálogo (si la app lo exige): devuelve el código ya limpio. */
export function validaTipo(ctx: ContextoReacciones, codigo: string): string {
  const catalogo = catalogoDe(ctx);
  if (!catalogo.tipos.length) return codigo;
  if (ctx.cfg.permitirCodigoLibre) return codigo;
  if (catalogo.tipos.some((t) => t.codigo === codigo)) return codigo;
  throw new ValidationError(`El tipo de reacción "${codigo}" no está en el catálogo de la app`);
}

/** Valida la reacción con el contrato del plugin (400 si no cuadra). */
export function validarReaccion(input: unknown): ReaccionarInput {
  const r = ZReaccionar.safeParse(input);
  if (!r.success) throw new ValidationError(zodMessage(r.error));
  return r.data;
}

/** Normaliza la paginación: la página desde 1 y el tamaño entre 1 y el máximo. */
export function paginaDeVotantes(page: number | null | undefined, pageSize: number | null | undefined): { page: number; pageSize: number } {
  const p = Math.max(1, Math.trunc(Number(page ?? 1)) || 1);
  const ps = Math.max(1, Math.trunc(Number(pageSize ?? PAGE_SIZE_VOTANTES)) || PAGE_SIZE_VOTANTES);
  return { page: p, pageSize: Math.min(MAX_PAGE_VOTANTES, ps) };
}

/** La fila plana de una reacción (la que sale de la base, con sus columnas sueltas). */
export function reaccionDe(fila: Record<string, unknown>): ReaccionFila {
  return { tdespacio: String(fila["tdespacio"] ?? ""), iref: String(fila["iref"] ?? ""), iusuario: String(fila["iusuario"] ?? ""), reaccion: String(fila["reaccion"] ?? "") };
}

/** El resumen de cada entidad: el total, cuántas por tipo y las del usuario que consulta. */
export function resumenDeReacciones(filas: readonly ReaccionFila[], usuario: string | null): Record<string, ResumenReacciones> {
  const out: Record<string, ResumenReacciones> = {};
  for (const f of filas) {
    const resumen = out[f.iref] ?? { total: 0, porTipo: {}, mias: [] };
    resumen.total++;
    resumen.porTipo[f.reaccion] = (resumen.porTipo[f.reaccion] ?? 0) + 1;
    if (usuario && f.iusuario === usuario && !resumen.mias.includes(f.reaccion)) resumen.mias.push(f.reaccion);
    out[f.iref] = resumen;
  }
  return out;
}

/** Los tipos que una persona tiene sobre una entidad (sus reacciones). */
export async function tiposDeUsuario(ctrl: ControladorReacciones, usuario: string, tdespacio: string, iref: string): Promise<string[]> {
  const filas = await ctrl.query({ where: { tdespacio, iref, iusuario: usuario }, select: ["reaccion"], orderBy: ["reaccion"], pageSize: MAX_FILAS_RESUMEN });
  return filas.map((f) => f.reaccion);
}

/** Reacciona (conmuta): si ya tenía ese tipo lo quita; si no, lo pone (y si la app admite una sola, cambia la que hubiera). */
export async function reaccionar(ctrl: ControladorReacciones, ctx: ContextoReacciones, usuario: string, input: unknown): Promise<ResultadoReaccion> {
  const i = validarReaccion(input);
  if (!usuario) throw new ValidationError("Reaccionar requiere iniciar sesión");
  const codigo = validaTipo(ctx, i.reaccion);
  const mias = await tiposDeUsuario(ctrl, usuario, i.tdespacio, i.iref);
  if (mias.includes(codigo)) {
    await ctrl.delete({ tdespacio: i.tdespacio, iref: i.iref, iusuario: usuario, reaccion: codigo });
    return { accion: "retirada", reaccion: codigo, emoji: emojiDe(ctx, codigo), anterior: null, mias: mias.filter((c) => c !== codigo) };
  }
  const max = maxDe(ctx);
  if (mias.length >= max) {
    if (max > 1) throw new ValidationError(`Ya tienes el máximo de reacciones que admite la app (${max})`);
    const anterior = mias[0] ?? null;
    for (const c of mias) await ctrl.delete({ tdespacio: i.tdespacio, iref: i.iref, iusuario: usuario, reaccion: c });
    await ctrl.post({ tdespacio: i.tdespacio, iref: i.iref, iusuario: usuario, reaccion: codigo });
    return { accion: "cambiada", reaccion: codigo, emoji: emojiDe(ctx, codigo), anterior, mias: [codigo] };
  }
  await ctrl.post({ tdespacio: i.tdespacio, iref: i.iref, iusuario: usuario, reaccion: codigo });
  return { accion: "puesta", reaccion: codigo, emoji: emojiDe(ctx, codigo), anterior: null, mias: [...mias, codigo] };
}

/** Cambia: la reacción de la persona sobre la entidad es EXACTAMENTE la que se pide (quita las demás). */
export async function cambiar(ctrl: ControladorReacciones, ctx: ContextoReacciones, usuario: string, input: unknown): Promise<ResultadoReaccion> {
  const i = validarReaccion(input);
  if (!usuario) throw new ValidationError("Cambiar la reacción requiere iniciar sesión");
  const codigo = validaTipo(ctx, i.reaccion);
  const mias = await tiposDeUsuario(ctrl, usuario, i.tdespacio, i.iref);
  for (const c of mias) await ctrl.delete({ tdespacio: i.tdespacio, iref: i.iref, iusuario: usuario, reaccion: c });
  await ctrl.post({ tdespacio: i.tdespacio, iref: i.iref, iusuario: usuario, reaccion: codigo });
  return { accion: mias.length ? "cambiada" : "puesta", reaccion: codigo, emoji: emojiDe(ctx, codigo), anterior: mias[0] ?? null, mias: [codigo] };
}

/** Retira la reacción de la persona (la de un tipo o todas): a diferencia de la calificación, se puede quitar. */
export async function quitar(ctrl: ControladorReacciones, ctx: ContextoReacciones, usuario: string, tdespacio: string, iref: string, reaccion: string | null): Promise<ResultadoReaccion> {
  if (!usuario) throw new ValidationError("Quitar la reacción requiere iniciar sesión");
  const mias = await tiposDeUsuario(ctrl, usuario, tdespacio, iref);
  const aQuitar = reaccion ? mias.filter((c) => c === reaccion) : mias;
  for (const c of aQuitar) await ctrl.delete({ tdespacio, iref, iusuario: usuario, reaccion: c });
  const quitada = aQuitar[0] ?? null;
  return { accion: "retirada", reaccion: quitada, emoji: quitada ? emojiDe(ctx, quitada) : null, anterior: null, mias: mias.filter((c) => !aQuitar.includes(c)) };
}

/** El resumen de VARIAS entidades en una sola consulta: el total, por tipo y las de `usuario`. */
export async function resumenReacciones(ctrl: ControladorReacciones, tdespacio: string, irefs: string[], usuario: string | null): Promise<Record<string, ResumenReacciones>> {
  const out: Record<string, ResumenReacciones> = {};
  for (const r of irefs) out[r] = { total: 0, porTipo: {}, mias: [] };
  if (!irefs.length) return out;
  const filas = await ctrl.query({ where: { tdespacio, iref: irefs.slice(0, MAX_IREFS_RESUMEN) }, select: ["iref", "iusuario", "reaccion"], pageSize: MAX_FILAS_RESUMEN });
  const calculado = resumenDeReacciones(filas, usuario);
  for (const iref of Object.keys(calculado)) {
    const resumen = calculado[iref];
    if (!resumen) continue;
    if (out[iref]) out[iref] = resumen;
  }
  return out;
}

/** Quién reaccionó (paginado; opcionalmente sólo un tipo): para el modal de votantes. */
export async function votantes(ctrl: ControladorReacciones, tdespacio: string, iref: string, opciones: OpcionesVotantes): Promise<PaginaVotantes> {
  const { page, pageSize } = paginaDeVotantes(opciones.page, opciones.pageSize);
  const where: Record<string, unknown> = { tdespacio, iref };
  if (opciones.reaccion) where["reaccion"] = opciones.reaccion;
  const filas = await ctrl.query({ where, select: ["iusuario", "reaccion"], orderBy: ["iusuario"], pageSize: MAX_FILAS_VOTANTES });
  const todos: VotanteReaccion[] = filas.map((f) => ({ iusuario: f.iusuario, reaccion: f.reaccion }));
  return { filas: todos.slice((page - 1) * pageSize, page * pageSize), total: todos.length, page, pageSize };
}

/** El catálogo que ve el front: los tipos de la app y cuántas reacciones admite cada persona. */
export function catalogoVisto(ctx: ContextoReacciones): CatalogoVisto {
  return { iapp: ctx.iapp, tipos: tiposDe(ctx), maxPorUsuario: maxDe(ctx) };
}

/** Las referencias de una consulta (`irefs=a,b,c`). */
export function irefsDe(texto: string): string[] { return texto.split(",").map((x) => x.trim()).filter(Boolean); }

/** Las opciones de la ruta de votantes (el tipo y la paginación; el tamaño por defecto es el del plugin). */
export function opcionesDeVotantes(query: URLSearchParams): OpcionesVotantes {
  return { reaccion: query.get("reaccion"), page: Number(query.get("page") ?? 1), pageSize: Number(query.get("pageSize") ?? PAGE_SIZE_VOTANTES) };
}
