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
 * (`tools/codemod-style.mjs`, vía `deno lint --fix`) y el guardian
 * (`tests/arch/structure/style.test.ts`, vía `Deno.lint.runPlugin`).
 */

import type { FuncionConBody } from "./schemas.ts";

/** Ancho máximo de línea del repo (el mismo que `fmt.lineWidth` de `deno.json`). */
export const ANCHO_MAX = 110;

/** Nombre del plugin (prefija el id de cada regla: `<plugin>/<regla>`). */
export const NAME_PLUGIN = "estilo";

/** Regla 1: los tipos se importan en su propia línea. */
export const RULE_IMPORTS = "import-type-propio";

/** Regla 2: una función de una sola sentencia va en una línea. */
export const RULE_FUNCIONES = "funcion-una-sentencia";

/** ¿Es un especificador de tipo (`import { type X }`)? */
function esTipo(spec: Deno.lint.ImportDeclaration["specifiers"][number]): boolean {
  return spec.type === "ImportSpecifier" && spec.importKind === "type";
}

/** Texto de la línea donde empieza `pos`, sin el salto de línea. */
function prefixLine(text: string, pos: number): string {
  const desde = text.lastIndexOf("\n", pos - 1) + 1;
  return text.slice(desde, pos);
}

/** Texto que queda en la línea donde termina `pos` (hasta el salto de línea). */
function sufijoLine(text: string, pos: number): string {
  const hasta = text.indexOf("\n", pos);
  return hasta === -1 ? text.slice(pos) : text.slice(pos, hasta);
}

/** ¿Es sólo espacios en blanco (sin comentarios)? */
function onlyEspacios(text: string): boolean { return text.trim() === ""; }

/**
 * Regla 1 — `import-type-propio`.
 *
 * Se informa cuando un import de VALORES lleva algún `type` suelto, y también cuando un
 * import que sólo trae tipos está escrito como `import { type X }` (debe ser `import type`).
 */
function revisarImport(ctx: Deno.lint.RuleContext, node: Deno.lint.ImportDeclaration): void {
  // `import type { X } from "…"` ya está conforme.
  if (node.importKind === "type") return;
  // Los atributos (`with { type: "json" }`) no se tocan: el arreglo sería más delicate.
  if (node.attributes.length > 0) return;
  // Un comentario dentro de las llaves no se sabe mover con seguridad: se deja como está.
  if (ctx.sourceCode.getCommentsInside(node).length > 0) return;

  const tipos = node.specifiers.filter(esTipo);
  if (tipos.length === 0) return;

  const values = node.specifiers.filter((s) => !esTipo(s));
  const onlyTipos = values.length === 0;

  ctx.report({
    node: node,
    message: onlyTipos
      ? `los tipos van en su propia línea: usa \`import type { … } from …\` en vez de \`import { type … }\``
      : `un import de valores no lleva \`type\` suelto: parte los tipos en su propia línea (\`import type { … }\`)`,
    fix: (fixer) => fixer.replaceText(node, importarPartido(ctx, node, tipos, values)),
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
  node: Deno.lint.ImportDeclaration,
  tipos: Deno.lint.ImportDeclaration["specifiers"],
  values: Deno.lint.ImportDeclaration["specifiers"],
): string {
  const sangria = prefixLine(ctx.sourceCode.text, node.range[0]);
  const origin = node.source.raw;

  // `import type { A, B as C } from "…";`
  const lineTipos = `${sangria}import type { ${names(ctx, tipos)} } from ${origin};`;

  // Si el import sólo traía tipos, la línea de valores no existe: se queda una sola línea.
  if (values.length === 0) return lineTipos;

  // `import Def, { a, b as c } from "…";`
  const porDefault = values.filter((s) => s.type === "ImportDefaultSpecifier");
  const conName = values.filter((s) => s.type === "ImportSpecifier");
  const conEstrella = values.filter((s) => s.type === "ImportNamespaceSpecifier");
  const cabeza = [
    ...porDefault.map((s) => s.local.name),
    ...conEstrella.map((s) => `* as ${s.local.name}`),
  ];
  const list = names(ctx, conName);
  const queue = list === "" ? "" : `{ ${list} }`;
  const separador = cabeza.length > 0 && queue !== "" ? ", " : "";
  const lineValues = `${sangria}import ${cabeza.join(", ")}${separador}${queue} from ${origin};`;

  return `${lineTipos}\n${lineValues}`;
}

/** Los nombres de los especificadores, sin el `type` de delante. */
function names(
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
function revisarFuncion(ctx: Deno.lint.RuleContext, node: FuncionConBody): void {
  const body = node.body;
  if (body === null || body.type !== "BlockStatement") return;
  if (body.body.length !== 1) return;

  const text = ctx.sourceCode.text;
  const sentencia = body.body[0]!;

  // El cuerpo ya cabe en una línea: conforme.
  if (!ctx.sourceCode.getText(body).includes("\n")) return;

  // La sentencia ocupa varias líneas: no se puede compactar (excepción).
  if (ctx.sourceCode.getText(sentencia).includes("\n")) return;

  // Entre la llave y la sentencia, y entre la sentencia y la llave, sólo puede haber
  // espacios: si hay un comentario, se perdería al compactar (excepción).
  if (!onlyEspacios(text.slice(body.range[0] + 1, sentencia.range[0]))) return;
  if (!onlyEspacios(text.slice(sentencia.range[1], body.range[1] - 1))) return;

  const compacto = compactar(ctx, node, body, sentencia);
  const line = prefixLine(text, node.range[0]).length + compacto.length +
    sufijoLine(text, node.range[1]).length;
  if (line > ANCHO_MAX) return;

  ctx.report({
    node: node,
    message: `una función de una sola sentencia va en una línea (firma + cuerpo)`,
    fix: (fixer) => fixer.replaceText(node, compacto),
  });
}

/** El texto de la función con su cuerpo en una sola línea. */
function compactar(
  ctx: Deno.lint.RuleContext,
  node: FuncionConBody,
  body: Deno.lint.BlockStatement,
  sentencia: Deno.lint.Statement,
): string {
  const textNode = ctx.sourceCode.getText(node);
  const antes = textNode.slice(0, body.range[0] - node.range[0]);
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
  name: NAME_PLUGIN,
  rules: {
    [RULE_IMPORTS]: {
      create(ctx: Deno.lint.RuleContext): Deno.lint.LintVisitor {
        return {
          ImportDeclaration(node: Deno.lint.ImportDeclaration): void { revisarImport(ctx, node); },
        };
      },
    },
    [RULE_FUNCIONES]: {
      create(ctx: Deno.lint.RuleContext): Deno.lint.LintVisitor {
        return {
          FunctionDeclaration(node: Deno.lint.FunctionDeclaration): void {
            if (node.body !== null) revisarFuncion(ctx, node);
          },
          FunctionExpression(node: Deno.lint.FunctionExpression): void { revisarFuncion(ctx, node); },
          ArrowFunctionExpression(node: Deno.lint.ArrowFunctionExpression): void {
            revisarFuncion(ctx, node);
          },
        };
      },
    },
  },
} satisfies Deno.lint.Plugin;

export default plugin;
