/**
 * Alias de los plugins: las rutas de un plugin se escriben con TOKENS `@…` que se resuelven DENTRO del plugin.
 *
 * Los tokens reservados son `@name` (el nombre del plugin), `@singular` y `@plural` (su espacio de nombres). El resto,
 * `@<clave>`, son los alias que declara el plugin en su `alias` (una ruta con sus parámetros: `{ rol: "@plural/roles/{irol}" }`).
 *
 * Los alias son HERMÉTICOS: al interpretar un plugin sólo se ven los suyos, nunca los de otro plugin. Por eso la
 * resolución se hace con el ÁMBITO del plugin (`ambitoDe(def)`), que el client y el server construyen igual.
 *
 * El singular y el plural (del plugin y de sus entidades) son rutas SIN `_` ni `-`: sólo letras y números por segmento.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/controllers.md
 */
import type { AmbitoAlias, IrregularPath, PluginDef, PluginEntity } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Un token de alias: `@` seguido de un nombre. */
const TOKEN = /@([A-Za-z][A-Za-z0-9_]*)/g;
/** Tope de anidamiento de aliases (evita los bucles). */
const PROFUNDIDAD_MAXIMA = 8;

/** El valor de un token: los reservados primero, luego los alias del plugin. */
function tokenDe(ambito: AmbitoAlias, token: string): string {
  if (token === "name") return ambito.name;
  if (token === "singular") return ambito.singular;
  if (token === "plural") return ambito.plural;
  const valor = ambito.alias[token];
  if (valor === undefined) throw new Error(`El plugin "${ambito.name}" no define el alias "@${token}"`);
  return valor;
}

/** Resuelve los tokens de un texto dentro del ámbito del plugin (los alias anidados también se resuelven). */
export function resuelveTokens(ambito: AmbitoAlias, texto: string, profundidad = 0): string {
  if (profundidad > PROFUNDIDAD_MAXIMA) throw new Error(`El plugin "${ambito.name}" tiene alias en bucle`);
  return texto.replace(TOKEN, (_m, token: string) => resuelveTokens(ambito, tokenDe(ambito, token), profundidad + 1));
}

/** El ámbito del plugin: `singular` y `plural` por defecto son su nombre (resueltos, si llevan tokens). */
export function ambitoDe(def: PluginDef): AmbitoAlias {
  const base: AmbitoAlias = { name: def.name, singular: def.singular ?? def.name, plural: def.plural ?? def.name, alias: def.alias ?? {} };
  return { name: base.name, singular: resuelveTokens(base, base.singular), plural: resuelveTokens(base, base.plural), alias: base.alias };
}

/** Resuelve el `path` de cada path (irregular, de raíz o de entidad) con los tokens del ámbito. */
export function resuelvePaths<T extends IrregularPath>(paths: Record<string, T> | undefined, ambito: AmbitoAlias): Record<string, T> | undefined {
  if (!paths) return undefined;
  const salida: Record<string, T> = {};
  for (const [clave, p] of Object.entries(paths)) salida[clave] = { ...p, path: resuelveTokens(ambito, p.path) };
  return salida;
}

/** Resuelve la entidad: su `name`, su `singular`, su `plural` y las rutas que cuelgan de ella. */
export function resuelveEntity(e: PluginEntity, ambito: AmbitoAlias): PluginEntity {
  const entidad: PluginEntity = { ...e };
  if (e.name !== undefined) entidad.name = resuelveTokens(ambito, e.name);
  if (e.singular !== undefined) {
    entidad.singular = resuelveTokens(ambito, e.singular);
  }
  if (e.plural !== undefined) {
    entidad.plural = resuelveTokens(ambito, e.plural);
  }
  const paths = resuelvePaths(e.paths, ambito);
  if (paths) entidad.paths = paths;
  if (e.endpoints) {
    const endpoints: NonNullable<PluginEntity["endpoints"]> = {};
    for (const [clave, ep] of Object.entries(e.endpoints)) endpoints[clave] = ep.path === undefined ? ep : { ...ep, path: resuelveTokens(ambito, ep.path) };
    entidad.endpoints = endpoints;
  }
  return entidad;
}
