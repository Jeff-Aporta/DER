/**
 * Detector `cableado-plugin`: el `server.ts` y el `index.ts` de un plugin son SOLO cableado.
 *
 * Se permite: los imports, los re-exports, el `PluginDef` / el `ServerPluginDef` (el JSON del plugin y su push) y
 * los handlers que LLAMAN a las funciones del catálogo (`fns.ts` o `fns/`). Se rechaza: cualquier función declarada
 * ahí y cualquier `const`/`let`/`var` de valor que no sea el `PluginDef`/`ServerPluginDef`.
 *
 * Es BLOQUEANTE: lo vigila `tests/arch/plugins/plugin-wiring.test.ts`.
 */
import { join } from "node:path";
import { read } from "../lib.mjs";

export const name = "cableado-plugin";
export const title = "Cableado sin lógica en `server.ts` e `index.ts`";

/** Los ficheros de un plugin que son cableado puro. */
const CABLEADO = ["server.ts", "index.ts"];

/** Una declaración de función (con o sin `export`, con o sin `async`). */
const RE_FUNCION = /^(export\s+)?(default\s+)?(async\s+)?function\s+([A-Za-z_$][\w$]*)/;
/** Una declaración de valor (`const`/`let`/`var`). */
const RE_CONST = /^(export\s+)?(const|let|var)\s+([A-Za-z_$][\w$]*)\s*([:;=(])/;
/** El JSON del plugin: `export const xPlugin: PluginDef = ...` (o su push en el server). */
const RE_JSON = /:\s*(Server)?PluginDef\b/;
/** El JSON del plugin también se reconoce por el nombre (`...Plugin`, `...Server`). */
const RE_NAME_JSON = /\b[A-Za-z_$][\w$]*(Plugin|Server)\b/;

/**
 * ¿La línea está dentro de un comentario de bloque?
 *
 * @param {string[]} lineas
 * @param {number} i
 */
function enComentario(lines, i) {
  let dentro = false;
  for (let j = 0; j <= i; j++) {
    const t = lines[j].trim();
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
export function detectar(ctx) {
  const findings = [];
  for (const p of ctx.plugins ?? []) {
    for (const file of CABLEADO) {
      let text;
      try {
        text = read(join(p.dir, file));
      } catch {
        continue;
      }
      const lines = text.split("\n");
      lines.forEach((line, i) => {
        if (enComentario(lines, i)) return;
        if (!/^\S/.test(line)) return;
        const t = line.trim();
        if (!t) return;
        const f = RE_FUNCION.exec(t);
        if (f) {
          findings.push({
            regla: name,
            fichero: `${p.rel}/${file}`,
            linea: i + 1,
            mensaje: `función '${f[4]}' en el cableado: la lógica va en el catálogo de funciones (fns.ts o fns/)`,
            detalle: f[4],
          });
          return;
        }
        const c = RE_CONST.exec(t);
        if (!c) return;
        if (RE_JSON.test(t) || RE_NAME_JSON.test(c[3])) return;
        findings.push({
          regla: name,
          fichero: `${p.rel}/${file}`,
          linea: i + 1,
          mensaje: `const de valor '${c[3]}' en el cableado: las constantes van en schemas.ts`,
          detalle: c[3],
        });
      });
    }
  }
  return { hallazgos: findings };
}
