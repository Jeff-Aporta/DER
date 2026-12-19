/**
 * Detector `cableado-plugin`: el `server.ts` y el `index.ts` de un plugin son SOLO cableado.
 *
 * Se permite: los imports, los re-exports, el `PluginDef` / el `ServerPluginDef` (el JSON del plugin y su push) y
 * los handlers que LLAMAN a las funciones del catálogo (`fns.ts` o `fns/`). Se rechaza: cualquier función declarada
 * ahí y cualquier `const`/`let`/`var` de valor que no sea el `PluginDef`/`ServerPluginDef`.
 *
 * Es BLOQUEANTE: lo vigila `tests/arch/cableado-plugin.test.ts`.
 */
import { join } from "node:path";
import { leer } from "./lib.ts";
import type { CtxDetector, Hallazgo, Resultado } from "./schemas.ts";

export const nombre = "cableado-plugin";
export const titulo = "Cableado sin lógica en `server.ts` e `index.ts`";

/** Los ficheros de un plugin que son cableado puro. */
const CABLEADO = ["server.ts", "index.ts"];

/** Una declaración de función (con o sin `export`, con o sin `async`). */
const RE_FUNCION = /^(export\s+)?(default\s+)?(async\s+)?function\s+([A-Za-z_$][\w$]*)/;
/** Una declaración de valor (`const`/`let`/`var`). */
const RE_CONST = /^(export\s+)?(const|let|var)\s+([A-Za-z_$][\w$]*)\s*([:;=(])/;
/** El JSON del plugin: `export const xPlugin: PluginDef = ...` (o su push en el server). */
const RE_JSON = /:\s*(Server)?PluginDef\b/;
/** El JSON del plugin también se reconoce por el nombre (`...Plugin`, `...Server`). */
const RE_NOMBRE_JSON = /\b[A-Za-z_$][\w$]*(Plugin|Server)\b/;

/**
 * ¿La línea está dentro de un comentario de bloque?
 *
 * @param {string[]} lineas
 * @param {number} i
 */
function enComentario(lineas: string[], i: number): boolean {
  let dentro = false;
  for (let j = 0; j <= i; j++) {
    const t = lineas[j]!.trim();
    if (t.startsWith("/*")) dentro = true;
    if (dentro) {
      if (t.endsWith("*/")) dentro = false;
      continue;
    }
  }
  return dentro;
}

/**
 * @param {{raiz: string, plugins: any[]}} ctx
 */
export function detectar(ctx: CtxDetector): Resultado {
  const hallazgos: Hallazgo[] = [];
  for (const p of ctx.plugins ?? []) {
    for (const fichero of CABLEADO) {
      let texto;
      try {
        texto = leer(join(p.dir, fichero));
      } catch {
        continue;
      }
      const lineas = texto.split("\n");
      lineas.forEach((linea, i) => {
        if (enComentario(lineas, i)) return;
        if (!/^\S/.test(linea)) return;
        const t = linea.trim();
        if (!t) return;
        const f = RE_FUNCION.exec(t);
        if (f) {
          hallazgos.push({
            regla: nombre,
            fichero: `${p.rel}/${fichero}`,
            linea: i + 1,
            mensaje: `función '${f[4]}' en el cableado: la lógica va en el catálogo de funciones (fns.ts o fns/)`,
            detalle: f[4]!,
          });
          return;
        }
        const c = RE_CONST.exec(t);
        if (!c) return;
        if (RE_JSON.test(t) || RE_NOMBRE_JSON.test(c[3] ?? "")) return;
        hallazgos.push({
          regla: nombre,
          fichero: `${p.rel}/${fichero}`,
          linea: i + 1,
          mensaje: `const de valor '${c[3]}' en el cableado: las constantes van en schemas.ts`,
          detalle: c[3] ?? "",
        });
      });
    }
  }
  return { hallazgos };
}
