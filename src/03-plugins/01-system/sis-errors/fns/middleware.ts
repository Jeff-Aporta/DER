/**
 * fns/middleware.ts (plugin `errores`) — el MIDDLEWARE GLOBAL: el fallo de CUALQUIER ruta del API (una excepción o una
 * respuesta 5xx) entra en la tabla de errores.
 *
 * Lo que se guarda de cada fallo: la causa (la cadena de `cause`), el stack, la ruta, el método, la sesión que lo llevaba
 * y la huella que lo deduplica (el mismo fallo se cuenta, no se multiplica).
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/errores.md
 *
 * Este fichero NO sabe nada de PC ni de VPS: sólo del request y de la ruta que falló.
 */
import type { FailureMiddleware } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ErrorsConfig, FailureRegisterable, NamingErrors } from "../schemas.ts";
import { MAX_CAUSES, MAX_MESSAGE, MAX_ROUTE } from "../schemas.ts";

/** La cadena de causas de un error: `Error: algo ← caused by: algo más`. */
export function causeOf(error: unknown): string | null {
  if (!error) return null;
  const parts: string[] = [];
  let actual: unknown = error;
  for (let i = 0; i < MAX_CAUSES && actual; i++) {
    const e = actual as { message?: unknown; cause?: unknown };
    if (typeof e.message === "string" && e.message) parts.push(e.message);
    actual = e.cause;
  }
  return parts.length ? parts.join(" ← ") : null;
}
/** @deprecated Renombrado a `causeOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const causaDe = causeOf;


/** El mensaje de un fallo: el del error o, si no hay, el estado HTTP. */
export function messageOf(error: unknown, status: number): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  return `HTTP ${status}`;
}

/** El stack de un fallo (sólo si es un `Error`). */
export function stackOf(error: unknown): string | null {
  if (error instanceof Error && typeof error.stack === "string") return error.stack;
  return null;
}
/** @deprecated Renombrado a `stackOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const stackDe = stackOf;


/** ¿Esta ruta se ignora? (las del propio plugin y las que el consumidor excluye en `cfg.ignore`). */
export function ignoraRoute(cfg: ErrorsConfig, route: string, p: NamingErrors): boolean {
  if (!route) return true;
  const clean = (route.split("?")[0] ?? route).replace(/^\/+/, "");
  const primero = clean.split("/")[0] ?? "";
  if (primero === (p.def.plural ?? p.name) || primero === (p.def.singular ?? p.name)) return true;
  return cfg.ignore.some((pattern) => pattern && clean.includes(pattern));
}
/** @deprecated Renombrado a `ignoraRoute` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ignoraRuta = ignoraRoute;


/**
 * El fallo de una ruta, como lo guarda la tabla: la causa, el stack, la ruta, el método y la sesión.
 * `null` si la ruta no hay que mirarla.
 */
export function failureOfRoute(cfg: ErrorsConfig, failure: FailureMiddleware, p: NamingErrors): FailureRegisterable | null {
  const route = failure.ruta.path ?? "";
  if (ignoraRoute(cfg, route, p)) return null;
  const method = failure.ruta.method || failure.request.method;
  const message = messageOf(failure.error, failure.status);
  const stack = stackOf(failure.error);
  return {
    metodo: method,
    ruta: route.slice(0, MAX_ROUTE),
    status: failure.status,
    mensaje: message.slice(0, MAX_MESSAGE),
    causa: causeOf(failure.error),
    stack,
    controller: failure.ruta.entity ?? null,
    usuario: failure.sesion?.id ?? null,
    entrada: failure.entrada ?? null,
  };
}
/** @deprecated Renombrado a `failureOfRoute` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const falloDeRuta = failureOfRoute;


/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `messageOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const mensajeDe = messageOf;
