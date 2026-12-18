/**
 * Lado cliente de PUBLIC-CONTROLLERS: lo que usa un módulo servido para armar su plugin sin que el front tenga una copia.
 *
 * - `mergeDefinition(base, montado)`: la definición serializable que envió el servidor, completada con lo que el
 *   núcleo ya trae del plugin de cliente de DER (sus hooks, su `cfg`, sus `zod` y sus acciones), si el núcleo lo trae.
 * - `installActions(def, lista)`: monta en la definición las acciones (y sus variantes) que el servidor emitió como
 *   código (ganan sobre las del núcleo: son las del estado montado).
 *
 * Docs (punto de entrada para agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/docs/README.md
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/controllers.md
 */
import { z } from "zod";
import type { EndpointDef, IrregularPath, PluginDef, PluginEntity } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { InstalledAction, DefEndpoint, DefEntity, DefModule, DefPath } from "@Jeff-Aporta/DER/src/02-controllers/public-controllers/schemas.ts";

/** Un path del módulo con lo que el núcleo aporta (su `zod` y sus operaciones), si el núcleo trae ese path. */
function pathOf(p: DefPath, base: IrregularPath | undefined): IrregularPath {
  const out: IrregularPath = { ...p };
  if (base?.zod) out.zod = base.zod;
  if (base?.action) out.action = base.action;
  if (base?.variant) out.variant = base.variant;
  if (base?.cfgVariants) out.cfgVariants = base.cfgVariants;
  return out;
}

/** Los paths de un módulo (`irregularPaths` o `rootPaths`) con lo que el núcleo aporta. */
function pathsOf(
  montados: Record<string, DefPath> | undefined,
  base: Record<string, IrregularPath> | undefined,
): Record<string, IrregularPath> | undefined {
  if (!montados) return undefined;
  return Object.fromEntries(
    Object.entries(montados).map(([name, p]) => [name, pathOf(p, base?.[name])]),
  );
}

/** Un endpoint del módulo con el `pre` que el núcleo aporta (si lo trae). */
function endpointOf(ep: DefEndpoint, base: EndpointDef<any> | undefined): EndpointDef<any> {
  const out: EndpointDef<any> = { method: ep.method, scope: ep.scope };
  if (ep.returns !== undefined) out.returns = ep.returns;
  if (ep.path !== undefined) out.path = ep.path;
  if (base?.pre) out.pre = base.pre;
  return out;
}

/** Una entidad del módulo: la definición serializable con los hooks, el `cfg` y los `zod` que el núcleo aporta. */
function entityOf(e: DefEntity, base: PluginEntity | undefined): PluginEntity {
  const out: PluginEntity = {
    schema: e.schema,
    name: e.name,
    singular: e.singular,
    plural: e.plural,
    table: e.table,
    exposed: e.exposed,
    administrable: e.administrable,
  };
  if (e.singularSuffix !== undefined) out.singularSuffix = e.singularSuffix;
  if (e.pluralSuffix !== undefined) out.pluralSuffix = e.pluralSuffix;
  if (e.getInclude !== undefined) out.getInclude = e.getInclude;
  if (e.pageSize !== undefined) out.pageSize = e.pageSize;
  if (e.maxPageSize !== undefined) out.maxPageSize = e.maxPageSize;
  if (e.security !== undefined) out.security = e.security;
  if (e.itemHooksOnLists !== undefined) out.itemHooksOnLists = e.itemHooksOnLists;
  if (e.cfg) out.cfg = { zod: base?.cfg?.zod ?? z.looseObject({}) };
  else if (base?.cfg) out.cfg = base.cfg;
  if (base?.hooks) out.hooks = base.hooks;
  if (e.endpoints) {
    out.endpoints = Object.fromEntries(
      Object.entries(e.endpoints).map(([n, ep]) => [n, endpointOf(ep, base?.endpoints?.[n])]),
    );
  }
  if (e.paths) {
    out.paths = Object.fromEntries(Object.entries(e.paths).map(([n, p]) => [n, pathOf(p, base?.paths?.[n])]));
  }
  return out;
}

/**
 * La definición de un módulo: la serializable que envió el servidor (`montado`) con lo que el núcleo ya trae del plugin
 * de cliente (`base`), si lo trae. El estado montado manda: las entidades y los paths que el servidor no monta no salen.
 */
export function mergeDefinition(base: PluginDef | null | undefined, montado: DefModule): PluginDef {
  const def: PluginDef = { name: montado.name };
  if (montado.entities) {
    def.entities = Object.fromEntries(
      Object.entries(montado.entities).map(([key, e]) => [key, entityOf(e, base?.entities?.[key])]),
    );
  }
  const irregulares = pathsOf(montado.irregularPaths, base?.irregularPaths);
  if (irregulares) def.irregularPaths = irregulares;
  const root = pathsOf(montado.rootPaths, base?.rootPaths);
  if (root) def.rootPaths = root;
  return def;
}

/** Monta en la definición las acciones (y sus variantes) que el servidor emitió como código; lanza si alguna no encuentra su path. */
export function installActions(def: PluginDef, list: InstalledAction[]): PluginDef {
  for (const { ruta: route, accion: action, variant } of list) {
    let target: Record<string, unknown> | undefined = def;
    for (const key of route) target = target?.[key] as Record<string, unknown> | undefined;
    if (!target || typeof target !== "object") {
      throw new Error(
        `public-controllers: la acción "${route.join(".")}" no encontró su path (${route.join(".")})`,
      );
    }
    if (action) target["action"] = action;
    if (variant) {
      const previas = target["variant"] as Record<string, unknown> | undefined;
      target["variant"] = { ...previas, ...variant };
    }
  }
  return def;
}

/* Alias de compatibilidad (migración de idioma, 11-dic-2026): el nombre viejo sigue funcionando para
   los consumidores que aún lo usan. Se retira en la Ola 6 del plan de idioma. */
/** @deprecated Renombrado a `mergeDefinition` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const fusionarDefinicion = mergeDefinition;
/** @deprecated Renombrado a `installActions` (migración de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const instalarActions = installActions
/** @deprecated Renombrado a `instalarActions` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const instalarAcciones = instalarActions;
;
