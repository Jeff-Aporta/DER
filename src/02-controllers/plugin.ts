/**
 * Lo común de los plugins JSON para ambos lados: la entidad de cada clave (definida una sola vez en el registro, así el
 * client y el server del mismo proceso comparten la misma `Entity`), la ruta de un path irregular según su prefijo y la
 * búsqueda de un path por nombre (del plugin o de alguna de sus entidades).
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/controllers.md
 */
import type { Entity } from "@Jeff-Aporta/DER/src/01-objects/entity.ts";
import { defineEntity } from "@Jeff-Aporta/DER/src/01-objects/entity.ts";
import { scopeOf, resolvesEntity } from "@Jeff-Aporta/DER/src/02-controllers/fns/alias.ts";
import { resolvesTokens } from "@Jeff-Aporta/DER/src/02-controllers/fns/wildcards.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { WILDCARD_PLURAL } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { EntityDef, IrregularPath, PluginDef, PluginEntity } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Llaves de `EntityDef` (lo transversal); todo lo demás que traiga la entidad de un plugin es configuración de servidor. */
export const ENTITY_KEYS: ReadonlySet<string> = new Set(["schema", "name", "singular", "plural", "table", "singularSuffix", "pluralSuffix", "getInclude", "pageSize", "maxPageSize", "hooks", "endpoints", "paths", "cfg", "doc", "itemHooksOnLists", "security", "exposed", "administrable"]);

/**
 * Los nombres VIEJOS de las acciones de los plugins (migración de idioma, 11-dic-2026): el loader los
 * acepta igual durante el periodo de gracia (doble lectura). Se retiran en la Ola 6 del plan de idioma.
 */
export const ACTIONS_LEGACY: Readonly<Record<string, string>> = Object.freeze({
  adjuntarError: "attachError",
  arbolArchivos: "fileTree",
  abrirError: "openError",
  consultaIntento: "queryIntent",
  crearAccion: "createAction",
  crearIntento: "createIntent",
  crearRol: "createRole",
  descargarArchivo: "downloadFile",
  listarPagos: "listPayments",
  moverArchivo: "moveFile",
  subirArchivo: "uploadFile",
  urlArchivo: "fileUrl",
})
/** @deprecated Renombrado a `ACTIONS_LEGACY` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const ACCIONES_LEGACY = ACTIONS_LEGACY;
;

/** El nombre NUEVO de una acción a partir del viejo (o el mismo si no es una clave migrada). */
export function nameAction(name: string): string { return ACTIONS_LEGACY[name] ?? name; }
/** @deprecated Renombrado a `nameAction` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const nombreAccion = nameAction;


/** El nombre VIEJO de una acción a partir del nuevo (o el mismo si no es una clave migrada). */
export function nameActionLegacy(name: string): string | undefined {
  for (const [old, nuevo] of Object.entries(ACTIONS_LEGACY)) if (nuevo === name) return old;
  return undefined;
}
/** @deprecated Renombrado a `nameActionLegacy` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const nombreAccionLegacy = nameActionLegacy;



/** La parte transversal de un path (sin handler/sse del server). */
function pathDef(p: IrregularPath): IrregularPath {
  const out: IrregularPath = { method: p.method, path: p.path };
  if (p.alias !== undefined) out.alias = p.alias;
  if (p.prefix !== undefined) out.prefix = p.prefix;
  if (p.pks !== undefined) out.pks = p.pks;
  if (p.security !== undefined) out.security = p.security;
  if (p.zod !== undefined) out.zod = p.zod;
  if (p.returns !== undefined) out.returns = p.returns;
  if (p.id !== undefined) out.id = p.id;
  if (p.action !== undefined) out.action = p.action;
  if (p.variant !== undefined) out.variant = p.variant;
  if (p.cfgVariants !== undefined) out.cfgVariants = p.cfgVariants;
  return out;
}

/** Las rutas del plugin con su clave: las de raíz, las irregulares y las de cada entidad (la clave es el nombre de la ruta). */
export function routesConKey(def: PluginDef): [string, IrregularPath][] {
  const out: [string, IrregularPath][] = [];
  for (const [clave, p] of Object.entries(def.rootPaths ?? {})) out.push([clave, p]);
  for (const [clave, p] of Object.entries(def.irregularPaths ?? {})) out.push([clave, p]);
  for (const e of Object.values(def.entities ?? {})) {
    for (const [clave, p] of Object.entries(e.paths ?? {})) out.push([clave, p]);
  }
  return out;
}
/** @deprecated Renombrado a `routesConKey` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const rutasConClave = routesConKey;


/** Entidad registrada de la clave `key` del plugin: la reusa si ya existe con ese plural (mismo nombre); si no, la define. */
export function pluginEntity(pluginDef: PluginDef, key: string, e: PluginEntity): Entity<any> {
  const pluginName = pluginDef.name;
  const entity = resolvesEntity(e, scopeOf(pluginDef));
  const name = entity.name ?? `${pluginName}.${key}`;
  const def: Record<string, unknown> = { name };
  for (const k of Object.keys(entity)) if (ENTITY_KEYS.has(k)) def[k] = (entity as Record<string, unknown>)[k];
  if (entity.endpoints) def["endpoints"] = Object.fromEntries(Object.entries(entity.endpoints).map(([n, ep]) => [n, { method: ep.method, scope: ep.scope, ...(ep.returns ? { returns: ep.returns } : {}), ...(ep.path ? { path: ep.path } : {}), ...(ep.alias ? { alias: ep.alias } : {}), ...(ep.pre ? { pre: ep.pre } : {}) }]));
  if (entity.paths) def["paths"] = Object.fromEntries(Object.entries(entity.paths).map(([n, p]) => [n, pathDef(p)]));
  // el comodín "/s" lo pone el AUTOR en el JSON: el motor NUNCA lo añade por su cuenta (nunca corrige en silencio)
  const pluralSuffix = entity.pluralSuffix;
  const singularPath = [...entity.singular.split("/"), ...(entity.singularSuffix ? entity.singularSuffix.split("/") : [])].join("/");
  const pluralPath = [...entity.plural.split("/"), ...(pluralSuffix ? pluralSuffix.split("/") : [])].join("/");
  if (singularPath === pluralPath) {
    throw new Error(`El plugin "${pluginName}" choca sus rutas en la entidad "${key}": el singular "${singularPath}" y el plural "${pluralPath}" son la misma ruta (las acciones sobre uno y las acciones en lote no pueden colgar del mismo sitio). Declara el plural con el comodín "${WILDCARD_PLURAL}": plural: "${pluralPath}${WILDCARD_PLURAL}"`);
  }
  const pluralKey = [entity.plural, pluralSuffix].filter(Boolean).join("/");
  if (registry.has(pluralKey)) {
    const existing = registry.entity(pluralKey);
    if (existing.name === name) return existing;
  }
  return defineEntity(def as EntityDef<any> & { schema: never });
}

/**
 * Registra las rutas del plugin (su singular y su plural, y los de sus entidades): DOS PLUGINS NO PUEDEN servir la
 * misma ruta. El segundo que llega aborta con el error (nombra a los dos plugins y a la ruta).
 */
export function registerPlugin(def: PluginDef, entities: Map<string, Entity<any>>): void {
  const scope = scopeOf(def);
  const anota = (route: string) => registry.registraRutaPlugin(route, def.name);
  anota(scope.singular);
  anota(scope.plural);
  for (const e of entities.values()) {
    anota(e.singularPath.join("/"));
    anota(e.pluralPath.join("/"));
  }
}
/** @deprecated Renombrado a `registerPlugin` (migracion de idioma, 11-dic-2026). Se retira en la Ola 6 del plan de idioma. */
export const registraPlugin = registerPlugin;


/** Ruta (sin basePath) de un path: con entidad cuelga de su `plural` (default) o `singular` (y con `pks` lleva `{pk}`); sin entidad (`irregularPaths`) va tal cual. */
export function routePath(r: IrregularPath, entity?: Entity<any>): string {
  const prefix = r.prefix ?? (entity ? "plural" : "none");
  if (prefix === "none" || !entity) return r.path;
  if (r.pks && prefix !== "singular") throw new Error(`El path "${r.method} ${r.path}" de "${entity.name}" lleva pks: su prefix debe ser "singular"`);
  const base = prefix === "singular" ? entity.singularPath : entity.pluralPath;
  const pks = r.pks ? entity.meta.pks.map((k) => `{${k}}`) : [];
  return [...base, ...pks, ...r.path.split("/").filter(Boolean)].join("/");
}

/** Path por nombre: primero las rutas de RAÍZ del plugin, luego los irregulares y luego los `paths` de cada entidad (devuelve la entidad dueña si la hay). */
export function findPath(def: PluginDef, name: string, entities: Map<string, Entity<any>>): { path: IrregularPath; entity?: Entity<any> } | null {
  const scope = scopeOf(def);
  const root = def.rootPaths?.[name];
  if (root) return { path: { ...root, path: resolvesTokens(scope, root.path) } };
  const irregular = def.irregularPaths?.[name];
  if (irregular) return { path: { ...irregular, path: resolvesTokens(scope, irregular.path) } };
  for (const [key, e] of Object.entries(def.entities ?? {})) {
    const p = e.paths?.[name];
    const entity = entities.get(key);
    if (p && entity) return { path: { ...p, path: resolvesTokens(scope, p.path) }, entity };
    if (p) return { path: { ...p, path: resolvesTokens(scope, p.path) } };
  }
  // Doble lectura (migración de idioma): el nombre viejo de la acción sigue valiendo.
  const nuevo = ACTIONS_LEGACY[name];
  if (nuevo === undefined || nuevo === name) return null;
  return findPath(def, nuevo, entities);
}
