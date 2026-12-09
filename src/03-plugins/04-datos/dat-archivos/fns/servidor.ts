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
import { servicioDe } from "@Jeff-Aporta/DER/src/03-plugins/00-common/servicios.ts";
import type { AlmacenArchivos } from "@Jeff-Aporta/DER/src/03-plugins/04-datos/dat-archivos/schemas.ts";

/** Plugin dueño de cada controller, para los hooks. */
const plugins = new WeakMap<object, ServerPlugin>();

/** El almacén vinculado, o 503. */
export function almacenDe(p: ServerPlugin): AlmacenArchivos {
  const a = servicioDe<AlmacenArchivos>(p, "almacen");
  if (!a) throw new HttpError(503, "Almacenamiento de archivos no disponible");
  return a;
}

/** Anota el plugin dueño de un controller (lo hace el `setup` del server). */
export function marcaPlugin(c: object, p: ServerPlugin): void { plugins.set(c, p); }

/** El plugin dueño de un controller, o `null` si nadie lo anotó. */
export function pluginDe(c: object): ServerPlugin | null { return plugins.get(c) ?? null; }
