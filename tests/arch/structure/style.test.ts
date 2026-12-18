/**
 * Guardian BLOQUEANTE de las dos reglas de estilo del encargo G6:
 *
 * 1. `import-type-propio`: los TIPOS van en su PROPIA línea (`import type { X } from "…"`).
 *    No queda ningún `type` suelto dentro de un import de VALORES, y un import que sólo
 *    trae tipos está escrito como `import type { … }`.
 * 2. `funcion-una-sentencia`: toda función (declarada, flecha o método) cuyo cuerpo es UNA
 *    sola sentencia se escribe COMPLETA en una línea (firma + cuerpo). Si la línea
 *    resultante no cabe en el ancho máximo del repo, se deja como está (excepción).
 *
 * El plugin (`tools/lint/estilo.ts`) es la fuente única de la verdad: el gate lo corre con
 * `deno lint` (que lo registra en `deno.json`) y este guardian lo corre con
 * `Deno.lint.runPlugin` sobre TODO el repo, incluidos los `labs/` (que `deno lint` no
 * cubre). Si aparece un incumplimiento, el gate se pone en rojo.
 *
 * El codemod que lo arregla es `tools/codemod-style.mjs` (`--aplicar`).
 */
import { assertEquals } from "@std/assert";
import { listFiles, relativa, ROOT } from "../../../tools/audit-der/lib.mjs";
import plugin, {
  ANCHO_MAX,
  NAME_PLUGIN,
  RULE_FUNCIONES,
  RULE_IMPORTS,
} from "../../../tools/lint/estilo.ts";

/** Las carpetas donde no puede quedar un `type` suelto ni una función partida. */
const FOLDERS = ["src", "tests", "tools", "labs", "agents"];

/** Extensiones que se revisan. */
const EXTENSIONS = /\.(ts|tsx|mts|js|mjs|jsx)$/;

/** Número de línea (1-based) de una posición en bytes dentro del texto. */
function lineOf(text: string, pos: number): number {
  let n = 1;
  for (let i = 0; i < pos && i < text.length; i++) if (text[i] === "\n") n++;
  return n;
}

/**
 * Revisa un fichero con el plugin y devuelve los incumplimientos.
 *
 * @param {string} ruta ruta del fichero
 * @param {string} texto contenido del fichero
 * @returns {{fichero: string, linea: number, regla: string, mensaje: string}[]}
 */
function revisar(route: string, text: string) {
  const diagnosticos = Deno.lint.runPlugin(plugin, route, text);
  return diagnosticos.map((d) => ({
    fichero: relativa(ROOT, route),
    linea: lineOf(text, d.range[0]),
    regla: d.id,
    mensaje: d.message,
  }));
}

Deno.test("estilo: los tipos se importan en su propia línea (bloqueante)", () => {
  const id = `${NAME_PLUGIN}/${RULE_IMPORTS}`;
  const list: string[] = [];
  for (const folder of FOLDERS) {
    for (const route of listFiles(`${ROOT}/${folder}`)) {
      if (!EXTENSIONS.test(route)) continue;
      const text = Deno.readTextFileSync(route);
      for (const h of revisar(route, text)) {
        if (h.regla !== id) continue;
        list.push(`${h.fichero}:${h.linea} · ${h.mensaje}`);
      }
    }
  }
  assertEquals(
    list,
    [],
    `imports con \`type\` suelto (arregla con \`deno task codemod:estilo -- --aplicar\`):\n${list.join("\n")}`,
  );
});

Deno.test("estilo: una función de una sola sentencia va en una línea (bloqueante)", () => {
  const id = `${NAME_PLUGIN}/${RULE_FUNCIONES}`;
  const list: string[] = [];
  for (const folder of FOLDERS) {
    for (const route of listFiles(`${ROOT}/${folder}`)) {
      if (!EXTENSIONS.test(route)) continue;
      const text = Deno.readTextFileSync(route);
      for (const h of revisar(route, text)) {
        if (h.regla !== id) continue;
        list.push(`${h.fichero}:${h.linea} · ${h.mensaje}`);
      }
    }
  }
  assertEquals(
    list,
    [],
    `funciones de una sola sentencia partida en varias líneas ` +
      `(ancho máximo ${ANCHO_MAX}; arregla con \`deno task codemod:estilo -- --aplicar\`):\n` +
      list.join("\n"),
  );
});
