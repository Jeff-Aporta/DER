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
import type { AliasEntidad, AmbitoAlias, IrregularPath, PluginDef, PluginEntity } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { TOKENS_RESERVADOS } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { resuelveTokens } from "@Jeff-Aporta/DER/src/02-controllers/fns/comodines.ts";

/**
 * Los alias declarados por las RUTAS del plugin (cada `alias:` detrás de un `path`): su valor (el `path` de la ruta
 * que lo declara) y su ORIGEN (dónde está el `alias:`, para que el error diga dónde buscar).
 */
export function aliasDeRutas(def: PluginDef): Map<string, { valor: string; origen: string }> {
  const salida = new Map<string, { valor: string; origen: string }>();
  const anota = (ruta: { path?: string; alias?: string }, origen: string) => {
    const nombre = ruta.alias;
    if (nombre === undefined) return;
    if (ruta.path === undefined) {
      throw new Error(`El alias "${nombre}" de la ruta "${origen}" del plugin "${def.name}" no tiene path`);
    }
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(nombre)) {
      throw new Error(`El alias "${nombre}" de la ruta "${origen}" del plugin "${def.name}" no es un nombre válido (letra, números y "_")`);
    }
    if (TOKENS_RESERVADOS.includes(nombre)) {
      throw new Error(`El alias "${nombre}" de la ruta "${origen}" del plugin "${def.name}" choca con un token reservado (@${nombre})`);
    }
    const previo = salida.get(nombre);
    if (previo) {
      throw new Error(`El plugin "${def.name}" declara el alias "%${nombre}" dos veces (en "${previo.origen}" y en "${origen}")`);
    }
    salida.set(nombre, { valor: ruta.path, origen });
  };
  for (const [clave, ruta] of Object.entries(def.irregularPaths ?? {})) anota(ruta, `irregularPaths.${clave}`);
  for (const [clave, ruta] of Object.entries(def.rootPaths ?? {})) anota(ruta, `rootPaths.${clave}`);
  for (const [clave, entidad] of Object.entries(def.entities ?? {})) {
    for (const [nombre, ruta] of Object.entries(entidad.paths ?? {})) anota(ruta, `entities.${clave}.paths.${nombre}`);
    for (const [nombre, ep] of Object.entries(entidad.endpoints ?? {})) anota(ep, `entities.${clave}.endpoints.${nombre}`);
  }
  return salida;
}

/**
 * El ámbito del plugin: su espacio de nombres (`name`, `singular`, `plural`), sus ENTIDADES (por clave), sus PATHS
 * IRREGULARES (por clave) y sus ALIAS (por clave). Todo lo que se cita es de ESTE plugin (hermético).
 */
export function ambitoDe(def: PluginDef): AmbitoAlias {
  const entidades: Record<string, AliasEntidad> = {};
  for (const [clave, entidad] of Object.entries(def.entities ?? {})) {
    if (TOKENS_RESERVADOS.includes(clave)) {
      throw new Error(`La entidad "${clave}" del plugin "${def.name}" choca con un token reservado (@${clave})`);
    }
    const attrs: AliasEntidad = {};
    if (entidad.name !== undefined) attrs.name = entidad.name;
    if (entidad.singular !== undefined) attrs.singular = entidad.singular;
    if (entidad.plural !== undefined) attrs.plural = entidad.plural;
    entidades[clave] = attrs;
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
  for (const [nombre, valor] of Object.entries(def.alias ?? {})) {
    if (TOKENS_RESERVADOS.includes(nombre)) {
      throw new Error(`El alias "%${nombre}" del plugin "${def.name}" choca con un token reservado (@${nombre})`);
    }
    if (entidades[nombre] !== undefined) {
      throw new Error(`El alias "%${nombre}" del plugin "${def.name}" choca con la entidad "${nombre}"`);
    }
    alias[nombre] = valor;
  }
  for (const [nombre, declarado] of aliasDeRutas(def)) {
    if (alias[nombre] !== undefined) {
      throw new Error(`El plugin "${def.name}" declara el alias "%${nombre}" dos veces (en su tabla "alias" y en "${declarado.origen}")`);
    }
    if (entidades[nombre] !== undefined) {
      throw new Error(`El alias "%${nombre}" del plugin "${def.name}" (en "${declarado.origen}") choca con la entidad "${nombre}"`);
    }
    alias[nombre] = declarado.valor;
  }
  const ambito: AmbitoAlias = {
    name: def.name,
    singular: def.singular ?? def.name,
    plural: def.plural ?? def.name,
    alias,
    entidades,
    irregulares,
  };
  ambito.singular = resuelveTokens(ambito, ambito.singular, [], `el singular del plugin "${def.name}"`);
  ambito.plural = resuelveTokens(ambito, ambito.plural, [], `el plural del plugin "${def.name}"`);
  return ambito;
}

/**
 * Resuelve el `path` de cada path (irregular, de raíz o de entidad) con los comodines del ámbito.
 *
 * @param paths los paths por clave
 * @param ambito el ámbito del plugin
 * @param origen el prefijo del origen (para el mensaje de error)
 * @returns {Record<string, T> | undefined}
 */
export function resuelvePaths<T extends IrregularPath>(paths: Record<string, T> | undefined, ambito: AmbitoAlias, origen = "las rutas"): Record<string, T> | undefined {
  if (!paths) return undefined;
  const salida: Record<string, T> = {};
  for (const [clave, p] of Object.entries(paths)) salida[clave] = { ...p, path: resuelveTokens(ambito, p.path, [], `${origen} "${clave}"`) };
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
export function resuelveEntity(e: PluginEntity, ambito: AmbitoAlias, origen = "la entidad"): PluginEntity {
  const entidad: PluginEntity = { ...e };
  if (e.name !== undefined) entidad.name = resuelveTokens(ambito, e.name, [], `${origen} (su nombre)`);
  if (e.singular !== undefined) {
    entidad.singular = resuelveTokens(ambito, e.singular, [], `${origen} (su singular)`);
  }
  if (e.plural !== undefined) {
    entidad.plural = resuelveTokens(ambito, e.plural, [], `${origen} (su plural)`);
  }
  const paths = resuelvePaths(e.paths, ambito, `${origen} (sus paths)`);
  if (paths) entidad.paths = paths;
  if (e.endpoints) {
    const endpoints: NonNullable<PluginEntity["endpoints"]> = {};
    for (const [clave, ep] of Object.entries(e.endpoints)) {
      endpoints[clave] = ep.path === undefined ? ep : { ...ep, path: resuelveTokens(ambito, ep.path, [], `${origen} (su endpoint "${clave}")`) };
    }
    entidad.endpoints = endpoints;
  }
  return entidad;
}
