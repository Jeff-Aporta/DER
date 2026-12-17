/**
 * Lo común de los plugins JSON para ambos lados: la entidad de cada clave (definida una sola vez en el registro, así el
 * client y el server del mismo proceso comparten la misma `Entity`), la ruta de un path irregular según su prefijo y la
 * búsqueda de un path por nombre (del plugin o de alguna de sus entidades).
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/controllers.md
 */
import type { Entity } from "@Jeff-Aporta/DER/src/01-objects/entity.ts";
import { defineEntity } from "@Jeff-Aporta/DER/src/01-objects/entity.ts";
import { ambitoDe, resuelveEntity } from "@Jeff-Aporta/DER/src/02-controllers/fns/alias.ts";
import { resuelveTokens } from "@Jeff-Aporta/DER/src/02-controllers/fns/wildcards.ts";
import { registry } from "@Jeff-Aporta/DER/src/01-objects/registry.ts";
import { COMODIN_PLURAL } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import type { EntityDef, IrregularPath, PluginDef, PluginEntity } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Llaves de `EntityDef` (lo transversal); todo lo demás que traiga la entidad de un plugin es configuración de servidor. */
export const ENTITY_KEYS: ReadonlySet<string> = new Set(["schema", "name", "singular", "plural", "table", "singularSuffix", "pluralSuffix", "getInclude", "pageSize", "maxPageSize", "hooks", "endpoints", "paths", "cfg", "doc", "itemHooksOnLists", "security", "exposed", "administrable"]);

/**
 * Los nombres VIEJOS de las acciones de los plugins (migración de idioma, 11-dic-2026): el loader los
 * acepta igual durante el periodo de gracia (doble lectura). Se retiran en la Ola 6 del plan de idioma.
 */
export const ACCIONES_LEGACY: Readonly<Record<string, string>> = Object.freeze({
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
});

/** El nombre NUEVO de una acción a partir del viejo (o el mismo si no es una clave migrada). */
export function nombreAccion(nombre: string): string { return ACCIONES_LEGACY[nombre] ?? nombre; }

/** El nombre VIEJO de una acción a partir del nuevo (o el mismo si no es una clave migrada). */
export function nombreAccionLegacy(nombre: string): string | undefined {
  for (const [viejo, nuevo] of Object.entries(ACCIONES_LEGACY)) if (nuevo === nombre) return viejo;
  return undefined;
}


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
export function rutasConClave(def: PluginDef): [string, IrregularPath][] {
  const out: [string, IrregularPath][] = [];
  for (const [clave, p] of Object.entries(def.rootPaths ?? {})) out.push([clave, p]);
  for (const [clave, p] of Object.entries(def.irregularPaths ?? {})) out.push([clave, p]);
  for (const e of Object.values(def.entities ?? {})) {
    for (const [clave, p] of Object.entries(e.paths ?? {})) out.push([clave, p]);
  }
  return out;
}

/** Entidad registrada de la clave `key` del plugin: la reusa si ya existe con ese plural (mismo nombre); si no, la define. */
export function pluginEntity(pluginDef: PluginDef, key: string, e: PluginEntity): Entity<any> {
  const pluginName = pluginDef.name;
  const entidad = resuelveEntity(e, ambitoDe(pluginDef));
  const name = entidad.name ?? `${pluginName}.${key}`;
  const def: Record<string, unknown> = { name };
  for (const k of Object.keys(entidad)) if (ENTITY_KEYS.has(k)) def[k] = (entidad as Record<string, unknown>)[k];
  if (entidad.endpoints) def["endpoints"] = Object.fromEntries(Object.entries(entidad.endpoints).map(([n, ep]) => [n, { method: ep.method, scope: ep.scope, ...(ep.returns ? { returns: ep.returns } : {}), ...(ep.path ? { path: ep.path } : {}), ...(ep.alias ? { alias: ep.alias } : {}), ...(ep.pre ? { pre: ep.pre } : {}) }]));
  if (entidad.paths) def["paths"] = Object.fromEntries(Object.entries(entidad.paths).map(([n, p]) => [n, pathDef(p)]));
  // el comodín "/s" lo pone el AUTOR en el JSON: el motor NUNCA lo añade por su cuenta (nunca corrige en silencio)
  const pluralSuffix = entidad.pluralSuffix;
  const singularPath = [...entidad.singular.split("/"), ...(entidad.singularSuffix ? entidad.singularSuffix.split("/") : [])].join("/");
  const pluralPath = [...entidad.plural.split("/"), ...(pluralSuffix ? pluralSuffix.split("/") : [])].join("/");
  if (singularPath === pluralPath) {
    throw new Error(`El plugin "${pluginName}" choca sus rutas en la entidad "${key}": el singular "${singularPath}" y el plural "${pluralPath}" son la misma ruta (las acciones sobre uno y las acciones en lote no pueden colgar del mismo sitio). Declara el plural con el comodín "${COMODIN_PLURAL}": plural: "${pluralPath}${COMODIN_PLURAL}"`);
  }
  const pluralKey = [entidad.plural, pluralSuffix].filter(Boolean).join("/");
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
export function registraPlugin(def: PluginDef, entidades: Map<string, Entity<any>>): void {
  const ambito = ambitoDe(def);
  const anota = (ruta: string) => registry.registraRutaPlugin(ruta, def.name);
  anota(ambito.singular);
  anota(ambito.plural);
  for (const e of entidades.values()) {
    anota(e.singularPath.join("/"));
    anota(e.pluralPath.join("/"));
  }
}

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
  const ambito = ambitoDe(def);
  const raiz = def.rootPaths?.[name];
  if (raiz) return { path: { ...raiz, path: resuelveTokens(ambito, raiz.path) } };
  const irregular = def.irregularPaths?.[name];
  if (irregular) return { path: { ...irregular, path: resuelveTokens(ambito, irregular.path) } };
  for (const [key, e] of Object.entries(def.entities ?? {})) {
    const p = e.paths?.[name];
    const entity = entities.get(key);
    if (p && entity) return { path: { ...p, path: resuelveTokens(ambito, p.path) }, entity };
    if (p) return { path: { ...p, path: resuelveTokens(ambito, p.path) } };
  }
  // Doble lectura (migración de idioma): el nombre viejo de la acción sigue valiendo.
  const nuevo = ACCIONES_LEGACY[name];
  if (nuevo === undefined || nuevo === name) return null;
  return findPath(def, nuevo, entities);
}
