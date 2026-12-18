/**
 * Catálogo del lado servidor (plugin de gestión de archivos): el almacén vinculado por el consumidor (o 503) y el plugin
 * dueño de cada controller (lo usan los hooks). Sin base de datos ni red: el server cablea y aquí queda la lógica.
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/archivos.md
 */
import { HttpError } from "@Jeff-Aporta/DER/src/00-common/base.ts";
import type { ServerPlugin } from "@Jeff-Aporta/DER/src/02-controllers/server/schemas.ts";
import { serviceOf } from "@Jeff-Aporta/DER/src/03-plugins/00-common/index.ts";
import type { StorageFiles } from "../schemas.ts";

/** Plugin dueño de cada controller, para los hooks. */
const plugins = new WeakMap<object, ServerPlugin>();

/** El almacén vinculado, o 503. */
export function storageOf(p: ServerPlugin): StorageFiles {
  const a = serviceOf<StorageFiles>(p, "almacen");
  if (!a) throw new HttpError(503, "Almacenamiento de archivos no disponible");
  return a;
}
/** @deprecated Renombrado a `storageOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const almacenDe = storageOf;


/** Anota el plugin dueño de un controller (lo hace el `setup` del server). */
export function brandPlugin(c: object, p: ServerPlugin): void { plugins.set(c, p); }
/** @deprecated Renombrado a `brandPlugin` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const marcaPlugin = brandPlugin;


/** El plugin dueño de un controller, o `null` si nadie lo anotó. */
export function pluginOf(c: object): ServerPlugin | null { return plugins.get(c) ?? null; }
/** @deprecated Renombrado a `pluginOf` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const pluginDe = pluginOf;

