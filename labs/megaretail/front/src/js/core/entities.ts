/**
 * entities.ts — resolución de una entidad para la UI: su `Entity` de DER, su JSON de UI, su título y la función de
 * etiqueta de filas; y la de las entidades destino de sus relaciones (para grillas y selectores).
 */
import type { Entity, EntityUi } from "../consts/schemas.ts";
import { entity, entityPorName } from "./der.ts";
import { labelRow, relationsUno } from "./grid-model.ts";
import { labelOf } from "./form-model.ts";
import { appUi, entityUi } from "./ui-config.ts";

/** Entidad resuelta para la UI. */
export type EntityResolved = { plural: string; entity: Entity; ui: EntityUi; titulo: string; etiqueta(fila: Record<string, unknown>): string };

const cache = new Map<string, Promise<EntityResolved>>();

/** Título de una entidad: JSON de UI, luego `app.json`, luego el plural con mayúscula. */
async function titleOf(plural: string, ui: EntityUi): Promise<string> {
  if (ui.titulo) return ui.titulo;
  const app = await appUi();
  return app.entidades[plural]?.titulo ?? labelOf(plural.split("/").at(-1) ?? plural);
}

/** Resuelve una entidad por su plural (lanza si no está registrada). */
export function resolveEntity(plural: string): Promise<EntityResolved> {
  if (!cache.has(plural)) {
    cache.set(plural, (async () => {
      const entityLocal = entity(plural);
      if (!entityLocal) throw new Error(`La entidad "${plural}" no existe en el DER`);
      const ui = await entityUi(plural);
      const title = await titleOf(plural, ui);
      return { plural, entity: entityLocal, ui, titulo: title, etiqueta: (fila) => labelRow(entityLocal, ui, fila) };
    })());
  }
  return cache.get(plural)!;
}

/** Resuelve una entidad por su `name` (destino de una relación), o `null` si no existe. */
export function resolvePorName(name: string): Promise<EntityResolved | null> {
  const e = entityPorName(name);
  if (!e) return Promise.resolve(null);
  return resolveEntity(e.pluralPath.join("/"));
}

/** Entidades destino de las relaciones `one` de una entidad, por `name` del destino. */
export async function destinos(entityLocal: Entity): Promise<Map<string, EntityResolved>> {
  const out = new Map<string, EntityResolved>();
  for (const rel of relationsUno(entityLocal.pojo.schema)) {
    const r = await resolvePorName(rel.target);
    if (r) out.set(rel.target, r);
  }
  return out;
}

