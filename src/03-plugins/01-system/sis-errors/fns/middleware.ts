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
import type { FalloMiddleware } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { ErroresConfig, FalloRegistrable, NomenclaturaErrores } from "../schemas.ts";
import { MAX_CAUSAS, MAX_MENSAJE, MAX_RUTA } from "../schemas.ts";

/** La cadena de causas de un error: `Error: algo ← caused by: algo más`. */
export function causaDe(error: unknown): string | null {
  if (!error) return null;
  const partes: string[] = [];
  let actual: unknown = error;
  for (let i = 0; i < MAX_CAUSAS && actual; i++) {
    const e = actual as { message?: unknown; cause?: unknown };
    if (typeof e.message === "string" && e.message) partes.push(e.message);
    actual = e.cause;
  }
  return partes.length ? partes.join(" ← ") : null;
}

/** El mensaje de un fallo: el del error o, si no hay, el estado HTTP. */
export function messageOf(error: unknown, status: number): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  return `HTTP ${status}`;
}

/** El stack de un fallo (sólo si es un `Error`). */
export function stackDe(error: unknown): string | null {
  if (error instanceof Error && typeof error.stack === "string") return error.stack;
  return null;
}

/** ¿Esta ruta se ignora? (las del propio plugin y las que el consumidor excluye en `cfg.ignore`). */
export function ignoraRuta(cfg: ErroresConfig, ruta: string, p: NomenclaturaErrores): boolean {
  if (!ruta) return true;
  const limpio = (ruta.split("?")[0] ?? ruta).replace(/^\/+/, "");
  const primero = limpio.split("/")[0] ?? "";
  if (primero === (p.def.plural ?? p.name) || primero === (p.def.singular ?? p.name)) return true;
  return cfg.ignore.some((patron) => patron && limpio.includes(patron));
}

/**
 * El fallo de una ruta, como lo guarda la tabla: la causa, el stack, la ruta, el método y la sesión.
 * `null` si la ruta no hay que mirarla.
 */
export function falloDeRuta(cfg: ErroresConfig, fallo: FalloMiddleware, p: NomenclaturaErrores): FalloRegistrable | null {
  const ruta = fallo.ruta.path ?? "";
  if (ignoraRuta(cfg, ruta, p)) return null;
  const metodo = fallo.ruta.method || fallo.request.method;
  const mensaje = messageOf(fallo.error, fallo.status);
  const stack = stackDe(fallo.error);
  return {
    metodo,
    ruta: ruta.slice(0, MAX_RUTA),
    status: fallo.status,
    mensaje: mensaje.slice(0, MAX_MENSAJE),
    causa: causaDe(fallo.error),
    stack,
    controller: fallo.ruta.entity ?? null,
    usuario: fallo.sesion?.id ?? null,
    entrada: fallo.entrada ?? null,
  };
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `messageOf` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const mensajeDe = messageOf;
