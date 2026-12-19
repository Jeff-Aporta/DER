/**
 * Los tipos del linter de estilo (`agents/scripts/lint/estilo.ts`): cada type en su línea y con `type`
 * (nunca `interface`).
 */

/** Nodo con cuerpo de bloque: declaración, expresión y flecha. */
export type FuncionConCuerpo = Deno.lint.FunctionDeclaration | Deno.lint.FunctionExpression | Deno.lint.ArrowFunctionExpression;
