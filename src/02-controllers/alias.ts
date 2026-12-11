/**
 * Alias de los plugins: las rutas de un plugin se escriben con TOKENS `@…` que se resuelven DENTRO del plugin.
 *
 * Los tokens reservados son `@name` (el nombre del plugin), `@singular` y `@plural` (su espacio de nombres). El resto,
 * `@<clave>`, son los alias que declara el plugin: en la tabla `alias` (una ruta con sus parámetros:
 * `{ rol: "@plural/roles/{irol}" }`) o en una RUTA, con su `alias:` detrás del `path` (`{ path: "notificaciones/avisos",
 * alias: "avisos" }`): las demás rutas del MISMO plugin escriben su path como `@avisos/…` y el motor lo expande al `path`
 * de la ruta que lo declara.
 *
 * Los alias son HERMÉTICOS: al interpretar un plugin sólo se ven los suyos, nunca los de otro plugin. Por eso la
 * resolución se hace con el ÁMBITO del plugin (`ambitoDe(def)`), que el client y el server construyen igual.
 *
 * El motor FALLA al cargar un plugin con un alias repetido, con un token que no existe o con un ciclo de alias.
 *
 * El singular y el plural (del plugin y de sus entidades) son rutas SIN `_` ni `-`: sólo letras y números por segmento.
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/controllers.md
 * Skill del alias de ruta: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import type { AmbitoAlias, IrregularPath, PluginDef, PluginEntity } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Un token de alias: `@` seguido de un nombre. */
const TOKEN = /@([A-Za-z][A-Za-z0-9_]*)/g;
/** Tope de anidamiento de aliases (evita los bucles). */
const PROFUNDIDAD_MAXIMA = 8;
/** Los tokens reservados del plugin: no se pueden declarar como alias. */
const RESERVADOS = ["name", "singular", "plural"];

/** El valor de un token: los reservados primero, luego los alias del plugin. */
function tokenDe(ambito: AmbitoAlias, token: string): string {
  if (token === "name") return ambito.name;
  if (token === "singular") return ambito.singular;
  if (token === "plural") return ambito.plural;
  const valor = ambito.alias[token];
  if (valor === undefined) {
    throw new Error(`El plugin "${ambito.name}" usa el token "@${token}" y no lo define (los alias se declaran en su tabla "alias" o en el "alias:" de una ruta)`);
  }
  return valor;
}

/**
 * Resuelve los tokens de un texto dentro del ámbito del plugin (los alias anidados también se resuelven).
 * `cadena` son los tokens que se están expandiendo: si uno se repite, hay un CICLO y el motor falla.
 */
export function resuelveTokens(ambito: AmbitoAlias, texto: string, cadena: string[] = []): string {
  if (cadena.length > PROFUNDIDAD_MAXIMA) {
    throw new Error(`El plugin "${ambito.name}" tiene un alias demasiado anidado (más de ${PROFUNDIDAD_MAXIMA} niveles)`);
  }
  return texto.replace(TOKEN, (_m, token: string) => {
    if (cadena.includes(token)) {
      throw new Error(`El plugin "${ambito.name}" tiene un ciclo de alias: ${[...cadena, token].map((t) => `@${t}`).join(" → ")}`);
    }
    return resuelveTokens(ambito, tokenDe(ambito, token), [...cadena, token]);
  });
}

/**
 * Los alias declarados por las RUTAS del plugin (cada `alias:` detrás de un `path`): su valor (el `path` de la ruta que
 * lo declara) y su ORIGEN (dónde está el `alias:`, para que el error diga dónde buscar).
 */
function aliasDeRutas(def: PluginDef): Map<string, { valor: string; origen: string }> {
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
    if (RESERVADOS.includes(nombre)) {
      throw new Error(`El alias "${nombre}" de la ruta "${origen}" del plugin "${def.name}" choca con un token reservado (@${nombre})`);
    }
    const previo = salida.get(nombre);
    if (previo) {
      throw new Error(`El plugin "${def.name}" declara el alias "@${nombre}" dos veces (en "${previo.origen}" y en "${origen}")`);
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
 * El ámbito del plugin: `singular` y `plural` por defecto son su nombre (resueltos, si llevan tokens) y `alias` son sus
 * alias: los de la tabla `alias` DEL PLUGIN y los que declaran las RUTAS (herméticos: sólo los de este plugin).
 */
export function ambitoDe(def: PluginDef): AmbitoAlias {
  const alias: Record<string, string> = { ...(def.alias ?? {}) };
  for (const [nombre, declarado] of aliasDeRutas(def)) {
    if (alias[nombre] !== undefined) {
      throw new Error(`El plugin "${def.name}" declara el alias "@${nombre}" dos veces (en su tabla "alias" y en "${declarado.origen}")`);
    }
    alias[nombre] = declarado.valor;
  }
  const base: AmbitoAlias = { name: def.name, singular: def.singular ?? def.name, plural: def.plural ?? def.name, alias };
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
