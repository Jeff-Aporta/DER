/**
 * El ÁMBITO de un plugin: su espacio de nombres, sus ENTIDADES, sus PATHS IRREGULARES y sus ALIAS (lo que se puede
 * citar con los comodines `@ # $ %`).
 *
 * Los comodines se resuelven con el ámbito del MISMO plugin (hermético): sólo se ven sus entidades, sus paths y sus
 * alias. El motor ABORTA al cargar un plugin con un comodín que no existe, con una entidad citada sin selector, con
 * una clave repetida en un espacio o con un ciclo.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/controllers.md
 * Skill del alias de ruta: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import type { AliasEntity, ScopeAlias, IrregularPath, PluginDef, PluginEntity } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { TOKENS_RESERVED } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { resolvesTokens } from "@Jeff-Aporta/DER/src/02-controllers/fns/wildcards.ts";

/**
 * Los alias declarados por las RUTAS del plugin (cada `alias:` detrás de un `path`): su valor (el `path` de la ruta
 * que lo declara) y su ORIGEN (dónde está el `alias:`, para que el error diga dónde buscar).
 */
export function aliasOfRoutes(def: PluginDef): Map<string, { valor: string; origen: string }> {
  const salida = new Map<string, { valor: string; origen: string }>();
  const anota = (ruta: { path?: string; alias?: string }, origin: string) => {
    const nombre = ruta.alias;
    if (nombre === undefined) return;
    if (ruta.path === undefined) {
      throw new Error(`El alias "${nombre}" de la ruta "${origin}" del plugin "${def.name}" no tiene path`);
    }
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(nombre)) {
      throw new Error(`El alias "${nombre}" de la ruta "${origin}" del plugin "${def.name}" no es un nombre válido (letra, números y "_")`);
    }
    if (TOKENS_RESERVED.includes(nombre)) {
      throw new Error(`El alias "${nombre}" de la ruta "${origin}" del plugin "${def.name}" choca con un token reservado (@${nombre})`);
    }
    const previo = salida.get(nombre);
    if (previo) {
      throw new Error(`El plugin "${def.name}" declara el alias "%${nombre}" dos veces (en "${previo.origen}" y en "${origin}")`);
    }
    salida.set(nombre, { valor: ruta.path, origen: origin });
  };
  for (const [clave, ruta] of Object.entries(def.irregularPaths ?? {})) anota(ruta, `irregularPaths.${clave}`);
  for (const [clave, ruta] of Object.entries(def.rootPaths ?? {})) anota(ruta, `rootPaths.${clave}`);
  for (const [clave, entity] of Object.entries(def.entities ?? {})) {
    for (const [nombre, ruta] of Object.entries(entity.paths ?? {})) anota(ruta, `entities.${clave}.paths.${nombre}`);
    for (const [nombre, ep] of Object.entries(entity.endpoints ?? {})) anota(ep, `entities.${clave}.endpoints.${nombre}`);
  }
  return salida;
}

/**
 * El ámbito del plugin: su espacio de nombres (`name`, `singular`, `plural`), sus ENTIDADES (por clave), sus PATHS
 * IRREGULARES (por clave) y sus ALIAS (por clave). Todo lo que se cita es de ESTE plugin (hermético).
 */
export function scopeOf(def: PluginDef): ScopeAlias {
  const entities: Record<string, AliasEntity> = {};
  for (const [clave, entity] of Object.entries(def.entities ?? {})) {
    if (TOKENS_RESERVED.includes(clave)) {
      throw new Error(`La entidad "${clave}" del plugin "${def.name}" choca con un token reservado (@${clave})`);
    }
    const attrs: AliasEntity = {};
    if (entity.name !== undefined) attrs.name = entity.name;
    if (entity.singular !== undefined) attrs.singular = entity.singular;
    if (entity.plural !== undefined) attrs.plural = entity.plural;
    entities[clave] = attrs;
  }
  const irregulares: Record<string, string> = {};
  for (const [clave, ruta] of Object.entries(def.irregularPaths ?? {})) irregulares[clave] = ruta.path;
  for (const [clave, ruta] of Object.entries(def.rootPaths ?? {})) {
    if (irregulares[clave] !== undefined) {
      throw new Error(`El plugin "${def.name}" declara dos veces la clave "${clave}" (en "irregularPaths" y en "rootPaths"): el comodín "$${clave}" no sabría cuál es`);
    }
    irregulares[clave] = ruta.path;
  }
  const alias: Record<string, string> = {};
  for (const [nombre, value] of Object.entries(def.alias ?? {})) {
    if (TOKENS_RESERVED.includes(nombre)) {
      throw new Error(`El alias "%${nombre}" del plugin "${def.name}" choca con un token reservado (@${nombre})`);
    }
    if (entities[nombre] !== undefined) {
      throw new Error(`El alias "%${nombre}" del plugin "${def.name}" choca con la entidad "${nombre}"`);
    }
    alias[nombre] = value;
  }
  for (const [nombre, declared] of aliasOfRoutes(def)) {
    if (alias[nombre] !== undefined) {
      throw new Error(`El plugin "${def.name}" declara el alias "%${nombre}" dos veces (en su tabla "alias" y en "${declared.origen}")`);
    }
    if (entities[nombre] !== undefined) {
      throw new Error(`El alias "%${nombre}" del plugin "${def.name}" (en "${declared.origen}") choca con la entidad "${nombre}"`);
    }
    alias[nombre] = declared.valor;
  }
  const scope: ScopeAlias = {
    name: def.name,
    singular: def.singular ?? def.name,
    plural: def.plural ?? def.name,
    alias,
    entidades: entities,
    irregulares,
  };
  scope.singular = resolvesTokens(scope, scope.singular, [], `el singular del plugin "${def.name}"`);
  scope.plural = resolvesTokens(scope, scope.plural, [], `el plural del plugin "${def.name}"`);
  return scope;
}

/**
 * Resuelve el `path` de cada path (irregular, de raíz o de entidad) con los comodines del ámbito.
 *
 * @param paths los paths por clave
 * @param ambito el ámbito del plugin
 * @param origen el prefijo del origen (para el mensaje de error)
 * @returns {Record<string, T> | undefined}
 */
export function resolvesPaths<T extends IrregularPath>(paths: Record<string, T> | undefined, scope: ScopeAlias, origin = "las rutas"): Record<string, T> | undefined {
  if (!paths) return undefined;
  const salida: Record<string, T> = {};
  for (const [key, p] of Object.entries(paths)) salida[key] = { ...p, path: resolvesTokens(scope, p.path, [], `${origin} "${key}"`) };
  return salida;
}

/**
 * Resuelve la entidad: su `name`, su `singular`, su `plural` y las rutas que cuelgan de ella.
 *
 * @param e la entidad del plugin
 * @param ambito el ámbito del plugin
 * @param origen el prefijo del origen (para el mensaje de error)
 * @returns {PluginEntity}
 */
export function resolvesEntity(e: PluginEntity, scope: ScopeAlias, origin = "la entidad"): PluginEntity {
  const entity: PluginEntity = { ...e };
  if (e.name !== undefined) entity.name = resolvesTokens(scope, e.name, [], `${origin} (su nombre)`);
  if (e.singular !== undefined) {
    entity.singular = resolvesTokens(scope, e.singular, [], `${origin} (su singular)`);
  }
  if (e.plural !== undefined) {
    entity.plural = resolvesTokens(scope, e.plural, [], `${origin} (su plural)`);
  }
  const paths = resolvesPaths(e.paths, scope, `${origin} (sus paths)`);
  if (paths) entity.paths = paths;
  if (e.endpoints) {
    const endpoints: NonNullable<PluginEntity["endpoints"]> = {};
    for (const [key, ep] of Object.entries(e.endpoints)) {
      endpoints[key] = ep.path === undefined ? ep : { ...ep, path: resolvesTokens(scope, ep.path, [], `${origin} (su endpoint "${key}")`) };
    }
    entity.endpoints = endpoints;
  }
  return entity;
}
