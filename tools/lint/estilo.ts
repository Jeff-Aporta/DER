/**
 * Reglas de estilo de DER como plugin de `deno lint`.
 *
 * Dos reglas, las dos del encargo G6 (plan DER-G):
 *
 * 1. `import-type-propio`: los TIPOS van en su propia línea (`import type { X } from "…"`).
 *    Nunca hay un `type` suelto dentro de un import de VALORES, ni un import que sólo
 *    traiga tipos escrito como `import { type X }`.
 * 2. `funcion-una-sentencia`: toda función cuyo cuerpo es UNA sola sentencia se escribe
 *    COMPLETA en una línea (firma + cuerpo). Si la línea resultante no cabe en el ancho
 *    máximo del repo (`fmt.lineWidth`), se deja como está: es la excepción documentada.
 *
 * El plugin es la fuente única de la verdad: lo usan el gate (`deno lint`), el codemod
 * (`tools/codemod-estilo.mjs`, vía `deno lint --fix`) y el guardian
 * (`tests/arch/estilo.test.ts`, vía `Deno.lint.runPlugin`).
 */

/** Ancho máximo de línea del repo (el mismo que `fmt.lineWidth` de `deno.json`). */
export const ANCHO_MAXIMO = 110;

/** Nombre del plugin (prefija el id de cada regla: `<plugin>/<regla>`). */
export const NOMBRE_PLUGIN = "estilo";

/** Regla 1: los tipos se importan en su propia línea. */
export const REGLA_IMPORTS = "import-type-propio";

/** Regla 2: una función de una sola sentencia va en una línea. */
export const REGLA_FUNCIONES = "funcion-una-sentencia";

/** Nodo con cuerpo de bloque: declaración, expresión y flecha. */
type FuncionConCuerpo =
  | Deno.lint.FunctionDeclaration
  | Deno.lint.FunctionExpression
  | Deno.lint.ArrowFunctionExpression;

/** ¿Es un especificador de tipo (`import { type X }`)? */
function esTipo(spec: Deno.lint.ImportDeclaration["specifiers"][number]): boolean {
  return spec.type === "ImportSpecifier" && spec.importKind === "type";
}

/** Texto de la línea donde empieza `pos`, sin el salto de línea. */
function prefijoLinea(texto: string, pos: number): string {
  const desde = texto.lastIndexOf("\n", pos - 1) + 1;
  return texto.slice(desde, pos);
}

/** Texto que queda en la línea donde termina `pos` (hasta el salto de línea). */
function sufijoLinea(texto: string, pos: number): string {
  const hasta = texto.indexOf("\n", pos);
  return hasta === -1 ? texto.slice(pos) : texto.slice(pos, hasta);
}

/** ¿Es sólo espacios en blanco (sin comentarios)? */
function soloEspacios(texto: string): boolean { return texto.trim() === ""; }

/**
 * Regla 1 — `import-type-propio`.
 *
 * Se informa cuando un import de VALORES lleva algún `type` suelto, y también cuando un
 * import que sólo trae tipos está escrito como `import { type X }` (debe ser `import type`).
 */
function revisarImport(ctx: Deno.lint.RuleContext, nodo: Deno.lint.ImportDeclaration): void {
  // `import type { X } from "…"` ya está conforme.
  if (nodo.importKind === "type") return;
  // Los atributos (`with { type: "json" }`) no se tocan: el arreglo sería más delicate.
  if (nodo.attributes.length > 0) return;
  // Un comentario dentro de las llaves no se sabe mover con seguridad: se deja como está.
  if (ctx.sourceCode.getCommentsInside(nodo).length > 0) return;

  const tipos = nodo.specifiers.filter(esTipo);
  if (tipos.length === 0) return;

  const valores = nodo.specifiers.filter((s) => !esTipo(s));
  const soloTipos = valores.length === 0;

  ctx.report({
    node: nodo,
    message: soloTipos
      ? `los tipos van en su propia línea: usa \`import type { … } from …\` en vez de \`import { type … }\``
      : `un import de valores no lleva \`type\` suelto: parte los tipos en su propia línea (\`import type { … }\`)`,
    fix: (fixer) => fixer.replaceText(nodo, importarPartido(ctx, nodo, tipos, valores)),
  });
}

/**
 * Construye el texto del import partido: la línea de tipos y la línea de valores.
 *
 * La línea de tipos va PRIMERA (es el orden del repo cuando un módulo se importa dos
 * veces: una para los tipos y otra para los valores).
 */
function importarPartido(
  ctx: Deno.lint.RuleContext,
  nodo: Deno.lint.ImportDeclaration,
  tipos: Deno.lint.ImportDeclaration["specifiers"],
  valores: Deno.lint.ImportDeclaration["specifiers"],
): string {
  const sangria = prefijoLinea(ctx.sourceCode.text, nodo.range[0]);
  const origen = nodo.source.raw;

  // `import type { A, B as C } from "…";`
  const lineaTipos = `${sangria}import type { ${nombres(ctx, tipos)} } from ${origen};`;

  // Si el import sólo traía tipos, la línea de valores no existe: se queda una sola línea.
  if (valores.length === 0) return lineaTipos;

  // `import Def, { a, b as c } from "…";`
  const porDefecto = valores.filter((s) => s.type === "ImportDefaultSpecifier");
  const conNombre = valores.filter((s) => s.type === "ImportSpecifier");
  const conEstrella = valores.filter((s) => s.type === "ImportNamespaceSpecifier");
  const cabeza = [
    ...porDefecto.map((s) => s.local.name),
    ...conEstrella.map((s) => `* as ${s.local.name}`),
  ];
  const lista = nombres(ctx, conNombre);
  const cola = lista === "" ? "" : `{ ${lista} }`;
  const separador = cabeza.length > 0 && cola !== "" ? ", " : "";
  const lineaValores = `${sangria}import ${cabeza.join(", ")}${separador}${cola} from ${origen};`;

  return `${lineaTipos}\n${lineaValores}`;
}

/** Los nombres de los especificadores, sin el `type` de delante. */
function nombres(
  ctx: Deno.lint.RuleContext,
  specs: Deno.lint.ImportDeclaration["specifiers"],
): string {
  return specs
    .filter((s) => s.type === "ImportSpecifier")
    .map((s) => ctx.sourceCode.getText(s).replace(/^type\s+/, ""))
    .join(", ");
}

/**
 * Regla 2 — `funcion-una-sentencia`.
 *
 * Se informa de toda función con bloque cuyo cuerpo es UNA sola sentencia y que hoy
 * ocupa varias líneas. Se Exceptúan (y quedan como están):
 *
 * - la sentencia ocupa varias líneas por sí sola (no cabe en una línea);
 * - hay comentarios dentro del cuerpo;
 * - la línea resultante pasa de `ANCHO_MAXIMO` caracteres.
 */
function revisarFuncion(ctx: Deno.lint.RuleContext, nodo: FuncionConCuerpo): void {
  const cuerpo = nodo.body;
  if (cuerpo === null || cuerpo.type !== "BlockStatement") return;
  if (cuerpo.body.length !== 1) return;

  const texto = ctx.sourceCode.text;
  const sentencia = cuerpo.body[0]!;

  // El cuerpo ya cabe en una línea: conforme.
  if (!ctx.sourceCode.getText(cuerpo).includes("\n")) return;

  // La sentencia ocupa varias líneas: no se puede compactar (excepción).
  if (ctx.sourceCode.getText(sentencia).includes("\n")) return;

  // Entre la llave y la sentencia, y entre la sentencia y la llave, sólo puede haber
  // espacios: si hay un comentario, se perdería al compactar (excepción).
  if (!soloEspacios(texto.slice(cuerpo.range[0] + 1, sentencia.range[0]))) return;
  if (!soloEspacios(texto.slice(sentencia.range[1], cuerpo.range[1] - 1))) return;

  const compacto = compactar(ctx, nodo, cuerpo, sentencia);
  const linea = prefijoLinea(texto, nodo.range[0]).length + compacto.length +
    sufijoLinea(texto, nodo.range[1]).length;
  if (linea > ANCHO_MAXIMO) return;

  ctx.report({
    node: nodo,
    message: `una función de una sola sentencia va en una línea (firma + cuerpo)`,
    fix: (fixer) => fixer.replaceText(nodo, compacto),
  });
}

/** El texto de la función con su cuerpo en una sola línea. */
function compactar(
  ctx: Deno.lint.RuleContext,
  nodo: FuncionConCuerpo,
  cuerpo: Deno.lint.BlockStatement,
  sentencia: Deno.lint.Statement,
): string {
  const textoNodo = ctx.sourceCode.getText(nodo);
  const antes = textoNodo.slice(0, cuerpo.range[0] - nodo.range[0]);
  return `${antes}{ ${ctx.sourceCode.getText(sentencia).trim()} }`;
}

/**
 * El plugin de `deno lint`.
 *
 * `deno.json` lo registra en `lint.plugins`, de modo que el gate (`deno lint`) falla
 * si aparece un `type` dentro de un import de valores o una función de una sola
 * sentencia partida en varias líneas.
 */
const plugin = {
  name: NOMBRE_PLUGIN,
  rules: {
    [REGLA_IMPORTS]: {
      create(ctx: Deno.lint.RuleContext): Deno.lint.LintVisitor {
        return {
          ImportDeclaration(nodo: Deno.lint.ImportDeclaration): void { revisarImport(ctx, nodo); },
        };
      },
    },
    [REGLA_FUNCIONES]: {
      create(ctx: Deno.lint.RuleContext): Deno.lint.LintVisitor {
        return {
          FunctionDeclaration(nodo: Deno.lint.FunctionDeclaration): void {
            if (nodo.body !== null) revisarFuncion(ctx, nodo);
          },
          FunctionExpression(nodo: Deno.lint.FunctionExpression): void { revisarFuncion(ctx, nodo); },
          ArrowFunctionExpression(nodo: Deno.lint.ArrowFunctionExpression): void {
            revisarFuncion(ctx, nodo);
          },
        };
      },
    },
  },
} satisfies Deno.lint.Plugin;

export default plugin;
