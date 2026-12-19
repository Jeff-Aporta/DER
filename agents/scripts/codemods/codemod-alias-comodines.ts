/**
 * Codemod `alias-comodines`: aplica los cambios que avisa el detector `alias-comodines` (los prefijos de ruta que
 * se pueden compactar con un COMODÍN: `@ # $ %`). NO cambia ninguna URL: sólo reescribe el `path` (o el
 * `singular`/`plural` de una entidad) por su forma con comodines.
 *
 *   deno run -A agents/scripts/codemods/codemod-alias-comodines.mjs            → sólo informa (lo que cambiaría)
 *   deno run -A agents/scripts/codemods/codemod-alias-comodines.mjs --aplicar  → lo aplica
 *
 * La gramática está en `agents/specs/foundation/50-plugins.md`; el detector, en
 * `agents/scripts/auditoria/detector-alias-comodines.mjs`; la prueba que BLOQUEA, en `tests/arch/alias-comodines.test.ts`.
 */
import { join } from "node:path";
import { analizar } from "../auditoria/detector-alias-comodines.ts";

const RAIZ = new URL("../../../", import.meta.url).pathname.replace(/\/$/, "");

/** Los cambios agrupados por fichero (para reescribir cada fichero una sola vez). */
const porFichero = new Map<string, typeof hallazgos>();

const { hallazgos } = await analizar(RAIZ);
for (const h of hallazgos) {
  if (!h.viejo || !h.nuevo || h.viejo === h.nuevo) continue;
  if (!h.fichero || !h.linea) continue;
  const lista = porFichero.get(h.fichero) ?? [];
  lista.push(h);
  porFichero.set(h.fichero, lista);
}

let cambios = 0;
for (const [fichero, lista] of porFichero) {
  const ruta = join(RAIZ, fichero);
  const lineas = (await Deno.readTextFile(ruta)).split("\n");
  for (const h of lista) {
    const i = h.linea - 1;
    const linea = lineas[i];
    if (linea === undefined) {
      console.error(`[codemod] ${fichero}:${h.linea} · no encuentro la línea (${h.mensaje})`);
      continue;
    }
    if (!linea.includes(`"${h.viejo}"`)) {
      console.error(`[codemod] ${fichero}:${h.linea} · la línea no tiene "${h.viejo}" (${h.mensaje})`);
      continue;
    }
    const nueva = linea.replace(`"${h.viejo}"`, `"${h.nuevo}"`);
    lineas[i] = nueva;
    cambios++;
    console.log(`[codemod] ${fichero}:${h.linea} · "${h.viejo}" → "${h.nuevo}"`);
  }
  if (Deno.args.includes("--aplicar")) await Deno.writeTextFile(ruta, lineas.join("\n"));
}

console.log(`[codemod] ${cambios} cambios${Deno.args.includes("--aplicar") ? " aplicados" : " (sin aplicar: usa --aplicar)"}`);
