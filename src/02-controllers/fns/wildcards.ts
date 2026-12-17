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
import type { AliasEntidad, AmbitoAlias } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";
import { ATRIBUTOS_CITA } from "@Jeff-Aporta/DER/src/00-common/schemas.ts";

/** Un comodín: `@entidad#attr`, `$irregular` o `%alias` (el `#` sólo puede ir detrás de un `@`). */
const COMODIN = /([@$%])([A-Za-z][A-Za-z0-9_]*)(?:#([A-Za-z][A-Za-z0-9_]*))?/g;
/** Tope de anidamiento de comodines (evita los bucles). */
const PROFUNDIDAD_MAXIMA = 8;
/** Lo que ya se resolvió de cada comodín (por ámbito): el valor de un comodín no cambia dentro de un plugin. */
const MEMORIA = new WeakMap<AmbitoAlias, Map<string, string>>();

/** La memoria de un ámbito (la crea si no existe). */
function memoriaDe(ambito: AmbitoAlias): Map<string, string> {
  let memoria = MEMORIA.get(ambito);
  if (memoria === undefined) {
    memoria = new Map();
    MEMORIA.set(ambito, memoria);
  }
  return memoria;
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
function valorDe(ambito: AmbitoAlias, signo: string, clave: string, attr: string | undefined, id: string, origen: string): string {
  if (signo === "$") {
    const valor = ambito.irregulares[clave];
    if (valor === undefined) {
      throw new Error(`El plugin "${ambito.name}" usa el comodín "${id}" en ${origen} y no hay ningún path irregular con esa clave`);
    }
    return valor;
  }
  if (signo === "%") {
    const valor = ambito.alias[clave];
    if (valor === undefined) {
      throw new Error(`El plugin "${ambito.name}" usa el comodín "${id}" en ${origen} y no hay ningún alias con esa clave (la tabla "alias" del plugin)`);
    }
    return valor;
  }
  if (clave === "name") return ambito.name;
  if (clave === "singular") return ambito.singular;
  if (clave === "plural") return ambito.plural;
  const entidad = ambito.entidades[clave];
  if (entidad === undefined) {
    throw new Error(`El plugin "${ambito.name}" usa el comodín "${id}" en ${origen} y no lo define (las entidades se citan por su clave: "@<clave>#singular" o "@<clave>#plural")`);
  }
  if (attr === undefined) {
    throw new Error(`El plugin "${ambito.name}" cita la entidad "${clave}" sin selector en ${origen}: usa "${id}#singular" o "${id}#plural"`);
  }
  if (!ATRIBUTOS_CITA.includes(attr)) {
    throw new Error(`El plugin "${ambito.name}" cita la entidad "${clave}" con el atributo desconocido "#${attr}" en ${origen} (los atributos son ${ATRIBUTOS_CITA.map((a) => `#${a}`).join(", ")})`);
  }
  const valor = entidad[attr as keyof AliasEntidad];
  if (valor === undefined) {
    throw new Error(`El plugin "${ambito.name}" cita la entidad "${clave}" con el atributo "#${attr}" en ${origen} y esa entidad no lo declara`);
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
export function resuelveTokens(ambito: AmbitoAlias, texto: string, cadena: string[] = [], origen = "una ruta"): string {
  if (cadena.length > PROFUNDIDAD_MAXIMA) {
    throw new Error(`El plugin "${ambito.name}" tiene un comodín demasiado anidado (más de ${PROFUNDIDAD_MAXIMA} niveles) en ${origen}`);
  }
  const memoria = memoriaDe(ambito);
  return texto.replace(COMODIN, (_m: string, signo: string, clave: string, attr: string | undefined) => {
    const id = `${signo}${clave}${attr === undefined ? "" : `#${attr}`}`;
    if (cadena.includes(id)) {
      throw new Error(`El plugin "${ambito.name}" tiene un ciclo de comodines en ${origen}: ${[...cadena, id].join(" → ")}`);
    }
    const guardado = memoria.get(id);
    if (guardado !== undefined) return guardado;
    const bruto = valorDe(ambito, signo, clave, attr, id, origen);
    const valor = resuelveTokens(ambito, bruto, [...cadena, id], origen);
    memoria.set(id, valor);
    return valor;
  });
}
