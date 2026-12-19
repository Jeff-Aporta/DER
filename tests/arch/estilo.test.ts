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
 * El plugin (`agents/scripts/lint/estilo.ts`) es la fuente única de la verdad: el gate lo corre con
 * `deno lint` (que lo registra en `deno.json`) y este guardian lo corre con
 * `Deno.lint.runPlugin` sobre TODO el repo, incluidos los `agents/labs/` (que `deno lint` no
 * cubre). Si aparece un incumplimiento, el gate se pone en rojo.
 *
 * El codemod que lo arregla es `agents/scripts/codemods/codemod-estilo.mjs` (`--aplicar`).
 */
import { assertEquals } from "@std/assert";
import { listarFicheros, relativa, RAIZ } from "../../agents/scripts/auditoria/lib.ts";
import plugin, {
  ANCHO_MAXIMO,
  NOMBRE_PLUGIN,
  REGLA_FUNCIONES,
  REGLA_IMPORTS,
} from "../../agents/scripts/lint/estilo.ts";

/** Las carpetas donde no puede quedar un `type` suelto ni una función partida. */
const CARPETAS = ["src", "tests", "agents"];

/** Extensiones que se revisan. */
const EXTENSIONES = /\.(ts|tsx|mts|js|mjs|jsx)$/;

/** Número de línea (1-based) de una posición en bytes dentro del texto. */
function lineaDe(texto: string, pos: number): number {
  let n = 1;
  for (let i = 0; i < pos && i < texto.length; i++) if (texto[i] === "\n") n++;
  return n;
}

/**
 * Revisa un fichero con el plugin y devuelve los incumplimientos.
 *
 * @param {string} ruta ruta del fichero
 * @param {string} texto contenido del fichero
 * @returns {{fichero: string, linea: number, regla: string, mensaje: string}[]}
 */
function revisar(ruta: string, texto: string) {
  const diagnosticos = Deno.lint.runPlugin(plugin, ruta, texto);
  return diagnosticos.map((d) => ({
    fichero: relativa(RAIZ, ruta),
    linea: lineaDe(texto, d.range[0]),
    regla: d.id,
    mensaje: d.message,
  }));
}

Deno.test("estilo: los tipos se importan en su propia línea (bloqueante)", () => {
  const id = `${NOMBRE_PLUGIN}/${REGLA_IMPORTS}`;
  const lista: string[] = [];
  for (const carpeta of CARPETAS) {
    for (const ruta of listarFicheros(`${RAIZ}/${carpeta}`)) {
      if (!EXTENSIONES.test(ruta)) continue;
      const texto = Deno.readTextFileSync(ruta);
      for (const h of revisar(ruta, texto)) {
        if (h.regla !== id) continue;
        lista.push(`${h.fichero}:${h.linea} · ${h.mensaje}`);
      }
    }
  }
  assertEquals(
    lista,
    [],
    `imports con \`type\` suelto (arregla con \`deno task codemod:estilo -- --aplicar\`):\n${lista.join("\n")}`,
  );
});

Deno.test("estilo: una función de una sola sentencia va en una línea (bloqueante)", () => {
  const id = `${NOMBRE_PLUGIN}/${REGLA_FUNCIONES}`;
  const lista: string[] = [];
  for (const carpeta of CARPETAS) {
    for (const ruta of listarFicheros(`${RAIZ}/${carpeta}`)) {
      if (!EXTENSIONES.test(ruta)) continue;
      const texto = Deno.readTextFileSync(ruta);
      for (const h of revisar(ruta, texto)) {
        if (h.regla !== id) continue;
        lista.push(`${h.fichero}:${h.linea} · ${h.mensaje}`);
      }
    }
  }
  assertEquals(
    lista,
    [],
    `funciones de una sola sentencia partida en varias líneas ` +
      `(ancho máximo ${ANCHO_MAXIMO}; arregla con \`deno task codemod:estilo -- --aplicar\`):\n` +
      lista.join("\n"),
  );
});
