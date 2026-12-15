/**
 * fns/logica.ts (plugin de apps) — la LÓGICA pura de la instancia de negocio (el `iapp`): normalizar la clave, resolver
 * el ambito de una peticion, la vista publica de una app y el filtro de la lista. Sin base de datos y sin HTTP: el server
 * cablea, esta funcion decide.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/apps.md
 */
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { SessionInfo } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { App, AppPublica, ContextoApp, ListaAppsFiltros } from "../schemas.ts";
import { CABECERA_APP, CABECERA_EMPRESA, CAMPO_IAPP, CAMPO_IEMPRESA, CAMPO_MODO, CAMPO_NOMBRE, CLAVE_ALTERNATIVA, FILTRO_BUSQUEDA, FILTRO_IEMPRESA, FILTRO_MODO, LONGITUD_IAPP, LONGITUD_IEMPRESA } from "../schemas.ts";

/**
 * El `iapp` normalizado: minusculas, sin espacios y solo `[a-z0-9._-]` ("Rio Go 24" y "rio go 24" son la misma app).
 */
export function normalizaIapp(v: string): string { return v.trim().toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9._-]/g, "").slice(0, LONGITUD_IAPP); }

/** Quita las claves vacias (una query `?x=undefined` romperia el filtro) y vuelve texto el resto. */
export function limpio(q: object | undefined): Record<string, string> | undefined {
  if (!q) return undefined;
  const e = Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== "");
  return e.length ? Object.fromEntries(e.map(([k, v]) => [k, String(v)])) : undefined;
}

/**
 * El ambito de la app de una peticion (la cabecera `X-App` o, si no, el claim `iapp` de la sesion); `null` si no trae
 * ninguno.
 */
export function ambitoDe(ctx: ContextoApp, cabecera = CABECERA_APP): string | null {
  const deCabecera = ctx.request?.headers.get(cabecera)?.trim() ?? "";
  if (deCabecera) return deCabecera.slice(0, LONGITUD_IAPP);
  const claims = (ctx.session?.claims ?? {}) as { iapp?: unknown };
  const deSesion = String(claims.iapp ?? "").trim();
  return deSesion ? deSesion.slice(0, LONGITUD_IAPP) : null;
}

/** El ambito de la app de una peticion (cabecera `X-App` o sesion): 400 si la peticion no trae ninguno. */
export function ambitoApp(ctx: ContextoApp, cabecera = CABECERA_APP): string {
  const iapp = ambitoDe(ctx, cabecera);
  if (!iapp) throw new HttpError(400, "Falta el ambito de la app: usa la cabecera " + cabecera.toUpperCase());
  return iapp;
}

/** La vista publica de la app: lo unico que el front puede ver (nada de datos internos). */
export function publicaDe(app: App): AppPublica { return { nombre: app.nombre, modo: app.modo, marca: app.marca ?? null, servidor: app.servidor ?? null, contacto_wa: app.contacto_wa ?? null }; }

/** La empresa de la sesion (claim `iempresa`) o de la cabecera `X-Empresa` (el consumidor decide como validarla). */
export function empresaDe(session: SessionInfo | null, request: Request): string {
  const claims = (session?.claims ?? {}) as { iempresa?: unknown };
  const valor = String(claims.iempresa ?? request.headers.get(CABECERA_EMPRESA) ?? "").trim();
  return valor.slice(0, LONGITUD_IEMPRESA);
}

/** Los filtros de la lista que pide la query (`modo`, `iempresa` y `q`). */
export function filtrosDeQuery(query: URLSearchParams): ListaAppsFiltros {
  const texto = (k: string): string | undefined => query.get(k) ?? undefined;
  const modo = texto(FILTRO_MODO);
  const iempresa = texto(FILTRO_IEMPRESA);
  const q = texto(FILTRO_BUSQUEDA);
  return {
    ...(modo === undefined ? {} : { modo }),
    ...(iempresa === undefined ? {} : { iempresa }),
    ...(q === undefined ? {} : { q }),
  };
}

/**
 * El filtro SQL de la lista: el ambito si lo hay; si no, la empresa (y si tampoco, todas). Con los filtros del
 * llamador encima.
 */
export function whereDe(filtros: ListaAppsFiltros, ambito: string | null, iempresa: string): Record<string, unknown> {
  const where: Record<string, unknown> = {};
  if (ambito) where[CAMPO_IAPP] = ambito;
  else if (iempresa) where[CAMPO_IEMPRESA] = iempresa;
  if (filtros.modo) where[CAMPO_MODO] = filtros.modo;
  if (filtros.iempresa) where[CAMPO_IEMPRESA] = filtros.iempresa;
  const q = filtros.q?.trim();
  if (q) where[CLAVE_ALTERNATIVA] = [{ [CAMPO_IAPP]: { contains: q } }, { [CAMPO_NOMBRE]: { contains: q } }];
  return where;
}
