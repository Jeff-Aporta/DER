/**
 * La GRAMÁTICA de los comodines: qué significa cada uno (`@ # $ %`) y cómo se expanden.
 *
 * Un comodín se expande dentro del ÁMBITO del plugin (hermético: sólo se ven sus entidades, sus paths y sus alias):
 * `@name`/`@singular`/`@plural` son el espacio de nombres del plugin, `@<clave>#<attr>` cita un atributo de una
 * entidad, `$<clave>` cita el `path` de un path irregular y `%<clave>` cita un alias. El ámbito lo arma `alias.ts`
 * (`ambitoDe`).
 *
 * Skill general (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/README.md
 * Skill particular (agentes): https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/controllers.md
 * Skill del alias de ruta: https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@main/agents/skills/plugins.md
 */
import type { AliasEntity, ScopeAlias } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ATTRIBUTES_QUOTE } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Un comodín: `@entidad#attr`, `$irregular` o `%alias` (el `#` sólo puede ir detrás de un `@`). */
const WILDCARD = /([@$%])([A-Za-z][A-Za-z0-9_]*)(?:#([A-Za-z][A-Za-z0-9_]*))?/g;
/** Tope de anidamiento de comodines (evita los bucles). */
const PROFUNDIDAD_MAXIMA = 8;
/** Lo que ya se resolvió de cada comodín (por ámbito): el valor de un comodín no cambia dentro de un plugin. */
const MEMORY = new WeakMap<ScopeAlias, Map<string, string>>();

/** La memoria de un ámbito (la crea si no existe). */
function memoryOf(scope: ScopeAlias): Map<string, string> {
  let memory = MEMORY.get(scope);
  if (memory === undefined) {
    memory = new Map();
    MEMORY.set(scope, memory);
  }
  return memory;
}

/**
 * El valor CRUDO de un comodín (sin resolver): el texto que se vuelve a resolver con el mismo ámbito.
 *
 * @param ambito el ámbito del plugin
 * @param signo el signo del comodín (`@`, `$` o `%`)
 * @param clave la clave citada
 * @param attr el selector del atributo (detrás de un `#`), si lo hay
 * @param id el comodín completo (para el mensaje de error)
 * @param origen dónde se cita (la ruta), para el mensaje de error
 * @returns {string}
 */
function valueOf(scope: ScopeAlias, signo: string, key: string, attr: string | undefined, id: string, origin: string): string {
  if (signo === "$") {
    const valor = scope.irregulares[key];
    if (valor === undefined) {
      throw new Error(`El plugin "${scope.name}" usa el comodín "${id}" en ${origin} y no hay ningún path irregular con esa clave`);
    }
    return valor;
  }
  if (signo === "%") {
    const valor = scope.alias[key];
    if (valor === undefined) {
      throw new Error(`El plugin "${scope.name}" usa el comodín "${id}" en ${origin} y no hay ningún alias con esa clave (la tabla "alias" del plugin)`);
    }
    return valor;
  }
  if (key === "name") return scope.name;
  if (key === "singular") return scope.singular;
  if (key === "plural") return scope.plural;
  const entity = scope.entidades[key];
  if (entity === undefined) {
    throw new Error(`El plugin "${scope.name}" usa el comodín "${id}" en ${origin} y no lo define (las entidades se citan por su clave: "@<clave>#singular" o "@<clave>#plural")`);
  }
  if (attr === undefined) {
    throw new Error(`El plugin "${scope.name}" cita la entidad "${key}" sin selector en ${origin}: usa "${id}#singular" o "${id}#plural"`);
  }
  if (!ATTRIBUTES_QUOTE.includes(attr)) {
    throw new Error(`El plugin "${scope.name}" cita la entidad "${key}" con el atributo desconocido "#${attr}" en ${origin} (los atributos son ${ATTRIBUTES_QUOTE.map((a) => `#${a}`).join(", ")})`);
  }
  const valor = entity[attr as keyof AliasEntity];
  if (valor === undefined) {
    throw new Error(`El plugin "${scope.name}" cita la entidad "${key}" con el atributo "#${attr}" en ${origin} y esa entidad no lo declara`);
  }
  return valor;
}

/**
 * Resuelve los comodines de un texto dentro del ámbito del plugin (los anidados también se resuelven).
 * `cadena` son los comodines que se están expandiendo: si uno se repite, hay un CICLO y el motor falla.
 *
 * @param ambito el ámbito del plugin
 * @param texto el texto con los comodines
 * @param cadena los comodines ya expandidos (para el ciclo)
 * @param origen dónde se cita (la ruta), para el mensaje de error
 * @returns {string}
 */
export function resolvesTokens(scope: ScopeAlias, text: string, cadena: string[] = [], origin = "una ruta"): string {
  if (cadena.length > PROFUNDIDAD_MAXIMA) {
    throw new Error(`El plugin "${scope.name}" tiene un comodín demasiado anidado (más de ${PROFUNDIDAD_MAXIMA} niveles) en ${origin}`);
  }
  const memory = memoryOf(scope);
  return text.replace(WILDCARD, (_m: string, signo: string, key: string, attr: string | undefined) => {
    const id = `${signo}${key}${attr === undefined ? "" : `#${attr}`}`;
    if (cadena.includes(id)) {
      throw new Error(`El plugin "${scope.name}" tiene un ciclo de comodines en ${origin}: ${[...cadena, id].join(" → ")}`);
    }
    const save = memory.get(id);
    if (save !== undefined) return save;
    const bruto = valueOf(scope, signo, key, attr, id, origin);
    const value = resolvesTokens(scope, bruto, [...cadena, id], origin);
    memory.set(id, value);
    return value;
  });
}
