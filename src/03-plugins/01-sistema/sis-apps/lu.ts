/**
 * lu.ts (plugin de apps) — la LÓGICA pura de la instancia de negocio (el `iapp`): normalizar la clave, resolver el
 * ámbito de una petición, la vista pública de una app y el filtro de la lista. Sin base de datos y sin HTTP: el server
 * cablea, esta función decide.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/apps.md
 */
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { type App, type AppPublica, type ContextoApp, type ListaAppsFiltros, CABECERA_APP } from "@Jeff-Aporta/DER/src/03-plugins/01-sistema/sis-apps/schemas.ts";

/**
 * El `iapp` normalizado: minúsculas, sin espacios y sólo `[a-z0-9._-]` ("Rio Go 24" y "rio go 24" son la misma app).
 */
export function normalizaIapp(v: string): string {
  return v.trim().toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9._-]/g, "").slice(0, 40);
}

/** Quita las claves vacías (una query `?x=undefined` rompería el filtro) y vuelve texto el resto. */
export function limpio(q: object | undefined): Record<string, string> | undefined {
  if (!q) return undefined;
  const e = Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== "");
  return e.length ? Object.fromEntries(e.map(([k, v]) => [k, String(v)])) : undefined;
}

/**
 * El ámbito de la app de una petición (la cabecera `X-App` o, si no, el claim `iapp` de la sesión); `null` si no trae
 * ninguno.
 */
export function ambitoDe(ctx: ContextoApp, cabecera = CABECERA_APP): string | null {
  const deCabecera = ctx.request?.headers.get(cabecera)?.trim() ?? "";
  if (deCabecera) return deCabecera.slice(0, 40);
  const claims = (ctx.session?.claims ?? {}) as { iapp?: unknown };
  const deSesion = String(claims.iapp ?? "").trim();
  return deSesion ? deSesion.slice(0, 40) : null;
}

/** El ámbito de la app de una petición (cabecera `X-App` o sesión): 400 si la petición no trae ninguno. */
export function ambitoApp(ctx: ContextoApp, cabecera = CABECERA_APP): string {
  const iapp = ambitoDe(ctx, cabecera);
  if (!iapp) throw new HttpError(400, "Falta el ambito de la app: usa la cabecera " + cabecera.toUpperCase());
  return iapp;
}

/** La vista pública de la app: lo único que el front puede ver (nada de datos internos). */
export function publicaDe(app: App): AppPublica {
  return { nombre: app.nombre, modo: app.modo, marca: app.marca ?? null, servidor: app.servidor ?? null, contacto_wa: app.contacto_wa ?? null };
}

/** La empresa de la sesión (claim `iempresa`) o de la cabecera `X-Empresa` (el consumidor decide cómo validarla). */
export function empresaDe(session: SessionInfo | null, request: Request): string {
  const claims = (session?.claims ?? {}) as { iempresa?: unknown };
  const valor = String(claims.iempresa ?? request.headers.get("x-empresa") ?? "").trim();
  return valor.slice(0, 40);
}

/** Los filtros de la lista que pide la query (`modo`, `iempresa` y `q`). */
export function filtrosDeQuery(query: URLSearchParams): ListaAppsFiltros {
  const texto = (k: string): string | undefined => query.get(k) ?? undefined;
  return { modo: texto("modo"), iempresa: texto("iempresa"), q: texto("q") };
}

/**
 * El filtro SQL de la lista: el ámbito si lo hay; si no, la empresa (y si tampoco, todas). Con los filtros del
 * llamador encima.
 */
export function whereDe(filtros: ListaAppsFiltros, ambito: string | null, iempresa: string): Record<string, unknown> {
  const where: Record<string, unknown> = {};
  if (ambito) where["iapp"] = ambito;
  else if (iempresa) where["iempresa"] = iempresa;
  if (filtros.modo) where["modo"] = filtros.modo;
  if (filtros.iempresa) where["iempresa"] = filtros.iempresa;
  const q = filtros.q?.trim();
  if (q) where["$or"] = [{ iapp: { contains: q } }, { nombre: { contains: q } }];
  return where;
}
