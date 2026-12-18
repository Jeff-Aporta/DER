/**
 * lu/reactions.ts (plugin de reacciones) — la LÓGICA del plugin: las operaciones de negocio y las funciones puras.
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
import { MAX_ROWS_SUMMARY, MAX_ROWS_VOTERS, MAX_IREFS_SUMMARY, MAX_PAGE_VOTERS, PAGE_SIZE_VOTERS, ZReaccionar } from "../schemas.ts";
import type { ReactionsCatalog, CatalogSeen, ReactionsController, ReactionsContext, VoterOptions, PageVoters, ReaccionarInput, ReactionRow, ReactionsSummary, ReactionResult, ReactionType, ReactionVoter } from "../schemas.ts";

/** El catálogo de la app activa: sus tipos y el máximo por persona (si el app no tiene catálogo, el general). */
export function catalogOf(ctx: ReactionsContext): ReactionsCatalog {
  const key = ctx.iapp ?? "";
  return ctx.cfg.catalogo[key] ?? { tipos: [], maxPorUsuario: null };
}
/** @deprecated Renombrado a `catalogOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const catalogoDe = catalogOf;


/** Los tipos del catálogo, ordenados (los que no declaran orden, al final y por código). */
export function tiposOf(ctx: ReactionsContext): ReactionType[] {
  const tipos = [...catalogOf(ctx).tipos];
  return tipos.sort((a, b) => {
    const oa = a.orden ?? Number.MAX_SAFE_INTEGER;
    const ob = b.orden ?? Number.MAX_SAFE_INTEGER;
    if (oa !== ob) return oa - ob;
    return a.codigo.localeCompare(b.codigo);
  });
}
/** @deprecated Renombrado a `tiposOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const tiposDe = tiposOf;


/** Cuántas reacciones admite cada persona en esta app (una, si nadie dice otra cosa). */
export function maxOf(ctx: ReactionsContext): number { return catalogOf(ctx).maxPorUsuario ?? ctx.cfg.maxPorUsuario; }
/** @deprecated Renombrado a `maxOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const maxDe = maxOf;


/** El emoji de un código: el del catálogo o el propio código (si la app no tiene catálogo, el código es el emoji). */
export function emojiOf(ctx: ReactionsContext, code: string): string {
  const tipo = catalogOf(ctx).tipos.find((t) => t.codigo === code);
  return tipo ? tipo.emoji : code;
}
/** @deprecated Renombrado a `emojiOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const emojiDe = emojiOf;


/** Valida que el código sea del catálogo (si la app lo exige): devuelve el código ya limpio. */
export function validaTipo(ctx: ReactionsContext, code: string): string {
  const catalog = catalogOf(ctx);
  if (!catalog.tipos.length) return code;
  if (ctx.cfg.permitirCodigoLibre) return code;
  if (catalog.tipos.some((t) => t.codigo === code)) return code;
  throw new ValidationError(`El tipo de reacción "${code}" no está en el catálogo de la app`);
}

/** Valida la reacción con el contrato del plugin (400 si no cuadra). */
export function validateReaction(input: unknown): ReaccionarInput {
  const r = ZReaccionar.safeParse(input);
  if (!r.success) throw new ValidationError(zodMessage(r.error));
  return r.data;
}

/** Normaliza la paginación: la página desde 1 y el tamaño entre 1 y el máximo. */
export function pageOfVoters(page: number | null | undefined, pageSize: number | null | undefined): { page: number; pageSize: number } {
  const p = Math.max(1, Math.trunc(Number(page ?? 1)) || 1);
  const ps = Math.max(1, Math.trunc(Number(pageSize ?? PAGE_SIZE_VOTERS)) || PAGE_SIZE_VOTERS);
  return { page: p, pageSize: Math.min(MAX_PAGE_VOTERS, ps) };
}
/** @deprecated Renombrado a `pageOfVoters` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const paginaDeVotantes = pageOfVoters;


/** La fila plana de una reacción (la que sale de la base, con sus columnas sueltas). */
export function reactionOf(row: Record<string, unknown>): ReactionRow {
  return { tdespacio: String(row["tdespacio"] ?? ""), iref: String(row["iref"] ?? ""), iusuario: String(row["iusuario"] ?? ""), reaccion: String(row["reaccion"] ?? "") };
}

/** El resumen de cada entidad: el total, cuántas por tipo y las del usuario que consulta. */
export function reactionsSummaryOf(rows: readonly ReactionRow[], usuario: string | null): Record<string, ReactionsSummary> {
  const out: Record<string, ReactionsSummary> = {};
  for (const f of rows) {
    const summary = out[f.iref] ?? { total: 0, porTipo: {}, mias: [] };
    summary.total++;
    summary.porTipo[f.reaccion] = (summary.porTipo[f.reaccion] ?? 0) + 1;
    if (usuario && f.iusuario === usuario && !summary.mias.includes(f.reaccion)) summary.mias.push(f.reaccion);
    out[f.iref] = summary;
  }
  return out;
}

/** Los tipos que una persona tiene sobre una entidad (sus reacciones). */
export async function tiposOfUsuario(ctrl: ReactionsController, usuario: string, tdespacio: string, iref: string): Promise<string[]> {
  const rows = await ctrl.query({ where: { tdespacio, iref, iusuario: usuario }, select: ["reaccion"], orderBy: ["reaccion"], pageSize: MAX_ROWS_SUMMARY });
  return rows.map((f) => f.reaccion);
}
/** @deprecated Renombrado a `tiposOfUsuario` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const tiposDeUsuario = tiposOfUsuario;


/** Reacciona (conmuta): si ya tenía ese tipo lo quita; si no, lo pone (y si la app admite una sola, cambia la que hubiera). */
export async function reaccionar(ctrl: ReactionsController, ctx: ReactionsContext, usuario: string, input: unknown): Promise<ReactionResult> {
  const i = validateReaction(input);
  if (!usuario) throw new ValidationError("Reaccionar requiere iniciar sesión");
  const code = validaTipo(ctx, i.reaccion);
  const mias = await tiposOfUsuario(ctrl, usuario, i.tdespacio, i.iref);
  if (mias.includes(code)) {
    await ctrl.delete({ tdespacio: i.tdespacio, iref: i.iref, iusuario: usuario, reaccion: code });
    return { accion: "retirada", reaccion: code, emoji: emojiOf(ctx, code), anterior: null, mias: mias.filter((c) => c !== code) };
  }
  const max = maxOf(ctx);
  if (mias.length >= max) {
    if (max > 1) throw new ValidationError(`Ya tienes el máximo de reacciones que admite la app (${max})`);
    const previous = mias[0] ?? null;
    for (const c of mias) await ctrl.delete({ tdespacio: i.tdespacio, iref: i.iref, iusuario: usuario, reaccion: c });
    await ctrl.post({ tdespacio: i.tdespacio, iref: i.iref, iusuario: usuario, reaccion: code });
    return { accion: "cambiada", reaccion: code, emoji: emojiOf(ctx, code), anterior: previous, mias: [code] };
  }
  await ctrl.post({ tdespacio: i.tdespacio, iref: i.iref, iusuario: usuario, reaccion: code });
  return { accion: "puesta", reaccion: code, emoji: emojiOf(ctx, code), anterior: null, mias: [...mias, code] };
}

/** Cambia: la reacción de la persona sobre la entidad es EXACTAMENTE la que se pide (quita las demás). */
export async function change(ctrl: ReactionsController, ctx: ReactionsContext, usuario: string, input: unknown): Promise<ReactionResult> {
  const i = validateReaction(input);
  if (!usuario) throw new ValidationError("Cambiar la reacción requiere iniciar sesión");
  const code = validaTipo(ctx, i.reaccion);
  const mias = await tiposOfUsuario(ctrl, usuario, i.tdespacio, i.iref);
  for (const c of mias) await ctrl.delete({ tdespacio: i.tdespacio, iref: i.iref, iusuario: usuario, reaccion: c });
  await ctrl.post({ tdespacio: i.tdespacio, iref: i.iref, iusuario: usuario, reaccion: code });
  return { accion: mias.length ? "cambiada" : "puesta", reaccion: code, emoji: emojiOf(ctx, code), anterior: mias[0] ?? null, mias: [code] };
}
/** @deprecated Renombrado a `change` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const cambiar = change;


/** Retira la reacción de la persona (la de un tipo o todas): a diferencia de la calificación, se puede quitar. */
export async function remove(ctrl: ReactionsController, ctx: ReactionsContext, usuario: string, tdespacio: string, iref: string, reaccion: string | null): Promise<ReactionResult> {
  if (!usuario) throw new ValidationError("Quitar la reacción requiere iniciar sesión");
  const mias = await tiposOfUsuario(ctrl, usuario, tdespacio, iref);
  const aRemove = reaccion ? mias.filter((c) => c === reaccion) : mias;
  for (const c of aRemove) await ctrl.delete({ tdespacio, iref, iusuario: usuario, reaccion: c });
  const quitada = aRemove[0] ?? null;
  return { accion: "retirada", reaccion: quitada, emoji: quitada ? emojiOf(ctx, quitada) : null, anterior: null, mias: mias.filter((c) => !aRemove.includes(c)) };
}
/** @deprecated Renombrado a `remove` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const quitar = remove;


/** El resumen de VARIAS entidades en una sola consulta: el total, por tipo y las de `usuario`. */
export async function reactionsSummary(ctrl: ReactionsController, tdespacio: string, irefs: string[], usuario: string | null): Promise<Record<string, ReactionsSummary>> {
  const out: Record<string, ReactionsSummary> = {};
  for (const r of irefs) out[r] = { total: 0, porTipo: {}, mias: [] };
  if (!irefs.length) return out;
  const rows = await ctrl.query({ where: { tdespacio, iref: irefs.slice(0, MAX_IREFS_SUMMARY) }, select: ["iref", "iusuario", "reaccion"], pageSize: MAX_ROWS_SUMMARY });
  const calculado = reactionsSummaryOf(rows, usuario);
  for (const iref of Object.keys(calculado)) {
    const summary = calculado[iref];
    if (!summary) continue;
    if (out[iref]) out[iref] = summary;
  }
  return out;
}

/** Quién reaccionó (paginado; opcionalmente sólo un tipo): para el modal de votantes. */
export async function voters(ctrl: ReactionsController, tdespacio: string, iref: string, options: VoterOptions): Promise<PageVoters> {
  const { page, pageSize } = pageOfVoters(options.page, options.pageSize);
  const where: Record<string, unknown> = { tdespacio, iref };
  if (options.reaccion) where["reaccion"] = options.reaccion;
  const rows = await ctrl.query({ where, select: ["iusuario", "reaccion"], orderBy: ["iusuario"], pageSize: MAX_ROWS_VOTERS });
  const todos: ReactionVoter[] = rows.map((f) => ({ iusuario: f.iusuario, reaccion: f.reaccion }));
  return { filas: todos.slice((page - 1) * pageSize, page * pageSize), total: todos.length, page, pageSize };
}
/** @deprecated Renombrado a `voters` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const votantes = voters;


/** El catálogo que ve el front: los tipos de la app y cuántas reacciones admite cada persona. */
export function catalogSeen(ctx: ReactionsContext): CatalogSeen {
  return { iapp: ctx.iapp, tipos: tiposOf(ctx), maxPorUsuario: maxOf(ctx) };
}
/** @deprecated Renombrado a `catalogSeen` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const catalogoVisto = catalogSeen;


/** Las referencias de una consulta (`irefs=a,b,c`). */
export function irefsOf(text: string): string[] { return text.split(",").map((x) => x.trim()).filter(Boolean); }
/** @deprecated Renombrado a `irefsOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const irefsDe = irefsOf;


/** Las opciones de la ruta de votantes (el tipo y la paginación; el tamaño por defecto es el del plugin). */
export function votersOptions(query: URLSearchParams): VoterOptions {
  return { reaccion: query.get("reaccion"), page: Number(query.get("page") ?? 1), pageSize: Number(query.get("pageSize") ?? PAGE_SIZE_VOTERS) };
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `validateReaction` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const validarReaccion = validateReaction;
/** @deprecated Renombrado a `reactionOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const reaccionOf = reactionOf
/** @deprecated Renombrado a `reaccionOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const reaccionDe = reaccionOf;
;
/** @deprecated Renombrado a `reactionsSummaryOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const summaryOfReactions = reactionsSummaryOf
/** @deprecated Renombrado a `summaryOfReactions` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const resumenDeReacciones = summaryOfReactions;
;
/** @deprecated Renombrado a `reactionsSummary` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const summaryReactions = reactionsSummary
/** @deprecated Renombrado a `summaryReactions` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const resumenReacciones = summaryReactions;
;
/** @deprecated Renombrado a `votersOptions` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const optionsOfVoters = votersOptions
/** @deprecated Renombrado a `optionsOfVoters` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const opcionesDeVotantes = optionsOfVoters;
;
