/**
 * fns/logic.ts (plugin de apps) — la LÓGICA pura de la instancia de negocio (el `iapp`): normalizar la clave, resolver
 * el ambito de una peticion, la vista publica de una app y el filtro de la lista. Sin base de datos y sin HTTP: el server
 * cablea, esta funcion decide.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/apps.md
 */
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { App, AppPublic, ContextApp, ListAppsFilters } from "../schemas.ts";
import { HEADER_APP, HEADER_COMPANY, FIELD_IAPP, FIELD_IEMPRESA, FIELD_MODE, FIELD_NAME, KEY_ALTERNATIVE, FILTER_SEARCH, FILTER_IEMPRESA, FILTER_MODE, LENGTH_IAPP, LENGTH_IEMPRESA } from "../schemas.ts";

/**
 * El `iapp` normalizado: minusculas, sin espacios y solo `[a-z0-9._-]` ("Rio Go 24" y "rio go 24" son la misma app).
 */
export function normalizeIapp(v: string): string { return v.trim().toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9._-]/g, "").slice(0, LENGTH_IAPP); }
/** @deprecated Renombrado a `normalizeIapp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const normalizaIapp = normalizeIapp;


/** Quita las claves vacias (una query `?x=undefined` romperia el filtro) y vuelve texto el resto. */
export function clean(q: object | undefined): Record<string, string> | undefined {
  if (!q) return undefined;
  const e = Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== "");
  return e.length ? Object.fromEntries(e.map(([k, v]) => [k, String(v)])) : undefined;
}
/** @deprecated Renombrado a `clean` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const limpio = clean;


/**
 * El ambito de la app de una peticion (la cabecera `X-App` o, si no, el claim `iapp` de la sesion); `null` si no trae
 * ninguno.
 */
export function scopeOf(ctx: ContextApp, header = HEADER_APP): string | null {
  const ofHeader = ctx.request?.headers.get(header)?.trim() ?? "";
  if (ofHeader) return ofHeader.slice(0, LENGTH_IAPP);
  const claims = (ctx.session?.claims ?? {}) as { iapp?: unknown };
  const ofSession = String(claims.iapp ?? "").trim();
  return ofSession ? ofSession.slice(0, LENGTH_IAPP) : null;
}
/** @deprecated Renombrado a `scopeOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ambitoDe = scopeOf;


/** El ambito de la app de una peticion (cabecera `X-App` o sesion): 400 si la peticion no trae ninguno. */
export function scopeApp(ctx: ContextApp, header = HEADER_APP): string {
  const iapp = scopeOf(ctx, header);
  if (!iapp) throw new HttpError(400, "Falta el ambito de la app: usa la cabecera " + header.toUpperCase());
  return iapp;
}
/** @deprecated Renombrado a `scopeApp` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ambitoApp = scopeApp;


/** La vista publica de la app: lo unico que el front puede ver (nada de datos internos). */
export function publicOf(app: App): AppPublic { return { nombre: app.nombre, modo: app.modo, marca: app.marca ?? null, servidor: app.servidor ?? null, contacto_wa: app.contacto_wa ?? null }; }
/** @deprecated Renombrado a `publicOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const publicaDe = publicOf;


/** La empresa de la sesion (claim `iempresa`) o de la cabecera `X-Empresa` (el consumidor decide como validarla). */
export function companyOf(session: SessionInfo | null, request: Request): string {
  const claims = (session?.claims ?? {}) as { iempresa?: unknown };
  const value = String(claims.iempresa ?? request.headers.get(HEADER_COMPANY) ?? "").trim();
  return value.slice(0, LENGTH_IEMPRESA);
}
/** @deprecated Renombrado a `companyOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const empresaDe = companyOf;


/** Los filtros de la lista que pide la query (`modo`, `iempresa` y `q`). */
export function filtersOfQuery(query: URLSearchParams): ListAppsFilters {
  const text = (k: string): string | undefined => query.get(k) ?? undefined;
  const mode = text(FILTER_MODE);
  const iempresa = text(FILTER_IEMPRESA);
  const q = text(FILTER_SEARCH);
  return {
    ...(mode === undefined ? {} : { modo: mode }),
    ...(iempresa === undefined ? {} : { iempresa }),
    ...(q === undefined ? {} : { q }),
  };
}
/** @deprecated Renombrado a `filtersOfQuery` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const filtrosDeQuery = filtersOfQuery;


/**
 * El filtro SQL de la lista: el ambito si lo hay; si no, la empresa (y si tampoco, todas). Con los filtros del
 * llamador encima.
 */
export function whereOf(filters: ListAppsFilters, scope: string | null, iempresa: string): Record<string, unknown> {
  const where: Record<string, unknown> = {};
  if (scope) where[FIELD_IAPP] = scope;
  else if (iempresa) where[FIELD_IEMPRESA] = iempresa;
  if (filters.modo) where[FIELD_MODE] = filters.modo;
  if (filters.iempresa) where[FIELD_IEMPRESA] = filters.iempresa;
  const q = filters.q?.trim();
  if (q) where[KEY_ALTERNATIVE] = [{ [FIELD_IAPP]: { contains: q } }, { [FIELD_NAME]: { contains: q } }];
  return where;
}
/** @deprecated Renombrado a `whereOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const whereDe = whereOf;

