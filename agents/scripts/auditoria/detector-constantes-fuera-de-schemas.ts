/**
 * Detector `constantes-fuera-de-schemas`: TODAS las constantes de VALOR de un plugin viven en su `schemas.ts`
 * (junto con los tipos y los zod). `index.ts` es el JSON+alias, `server.ts` el cableado: nada de constantes ahí.
 *
 * EXCEPCIONES (no son constantes de valor):
 * - El `PluginDef` (`index.ts`) y el `ServerPluginDef` (`server.ts`): son el JSON del plugin y su cableado, no un
 *   valor; la anotación de tipo (`: PluginDef` / `: ServerPluginDef`) los delata.
 * - Las constantes que son FUNCIONES (`const f = (x) => …`): su sitio es `fns.ts` / `fns/`, no `schemas.ts`; lo
 *   vigila el detector de cableado.
 */
import { exportsDeclarados, leer, relativa } from "./lib.ts";
import type { CtxDetector, Hallazgo, Resultado } from "./schemas.ts";

export const nombre = "constantes-fuera-de-schemas";
export const titulo = "Constantes exportadas fuera de `schemas.ts`";

/** Ficheros donde sí se admiten constantes: los tipos y el zod. */
const PERMITIDOS = new Set(["schemas.ts"]);

/** Las anotaciones que delatan el JSON del plugin (no son constantes de valor). */
const ANOTACIONES_DEF = /:\s*(PluginDef|ServerPluginDef)\b/;

/**
 * ¿La constante es una función? (`const f = (…) => …` o `const f = function (…) { … }`).
 * @param {string} texto El texto del fichero.
 * @param {number} pos La posición del `export const`.
 * @returns {boolean} `true` si es una función.
 */
function esFuncion(texto: string, pos: number): boolean {
  const resto = texto.slice(pos);
  const m = /^export\s+const\s+[A-Za-z_$][\w$]*\s*(?::[^=]+)?=\s*/.exec(resto);
  if (!m) return false;
  const init = resto.slice(m[0].length);
  return /^(async\s*)?(\(|function\b)/.test(init);
}

/**
 * @param {{raiz: string, plugins: any[]}} ctx
 */
export function detectar(ctx: CtxDetector): Resultado {
  const hallazgos: Hallazgo[] = [];
  for (const p of ctx.plugins ?? []) {
    for (const fichero of p.ficheros) {
      const rel = relativa(ctx.raiz, fichero);
      const base = rel.slice(rel.lastIndexOf("/") + 1);
      if (PERMITIDOS.has(base)) continue;
      const texto = leer(fichero);
      for (const e of exportsDeclarados(texto)) {
        if (e.clase !== "const") continue;
        const desde = texto.slice(e.pos, e.pos + 200);
        if (ANOTACIONES_DEF.test(desde.split("\n")[0] ?? "")) continue;
        if (esFuncion(texto, e.pos)) continue;
        hallazgos.push({
          regla: nombre,
          fichero: rel,
          linea: e.linea,
          mensaje: `constante '${e.nombre}' fuera de schemas.ts (las constantes van en schemas.ts)`,
          detalle: e.nombre,
        });
      }
    }
  }
  return { hallazgos };
}
