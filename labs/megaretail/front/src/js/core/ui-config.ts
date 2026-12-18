/**
 * ui-config.ts — carga y valida (Zod, `safeParse`) los JSON de UI: `ui/app.json`, `ui/entities/<plural>.json`,
 * `ui/flujos.json` y `ui/reportes.json`, con caché. Un JSON de entidad que no existe es `{}` (todo derivado del schema).
 */
import { ZAppUi, ZEntityUi, ZFlujosUi, ZReportsUi } from "../consts/schemas.ts";
import type { AppUi, EntityUi, FlujoUi, ReportUi } from "../consts/schemas.ts";
import type { z } from "zod";

const base = "./ui/";
const cache = new Map<string, Promise<unknown>>();


async function read<T>(route: string, schema: z.ZodType<T>, opcional: boolean): Promise<T> {
  const key = route;
  if (!cache.has(key)) {
    cache.set(key, (async () => {
      const res = await fetch(`${base}${route}`, { cache: "no-cache" });
      if (res.status === 404 && opcional) return schema.parse({});
      if (!res.ok) throw new Error(`No se pudo cargar ${route} (${res.status})`);
      const r = schema.safeParse(await res.json());
      if (!r.success) throw new Error(`${route}: ${r.error.issues[0]?.message ?? "JSON inválido"}`);
      return r.data;
    })());
  }
  const value = await cache.get(key);
  return value as T;
}

/** `ui/app.json`. */
export function appUi(): Promise<AppUi> { return read("app.json", ZAppUi, false); }

/** Nombre de archivo del JSON de una entidad: el plural con `/` → `_` (`permisos/roles` → `permisos_roles.json`). */
export function fileEntity(plural: string): string { return `entities/${plural.replace(/\//g, "_")}.json`; }

/** JSON de UI de una entidad (vacío si no existe). */
export function entityUi(plural: string): Promise<EntityUi> {
  return read(fileEntity(plural), ZEntityUi, true);
}

/** `ui/flujos.json`. */
export function flujosUi(): Promise<Record<string, FlujoUi>> { return read("flujos.json", ZFlujosUi, false); }

/** `ui/reportes.json`. */
export function reportsUi(): Promise<Record<string, ReportUi>> {
  return read("reportes.json", ZReportsUi, false);
}
