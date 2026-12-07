import { assertEquals } from "@std/assert";
import { aplicar } from "./codemod-undefined-opcional.mjs";

Deno.test("codemod undefined-opcional: quita el `| undefined` de la prop opcional", () => {
  const r = aplicar("export type A = { a?: string | undefined; b?: number };\n");
  assertEquals(r.texto, "export type A = { a?: string; b?: number };\n");
  assertEquals(r.cambios, 1);
});

Deno.test("codemod undefined-opcional: quita el `undefined` que está en medio de la unión", () => {
  const r = aplicar("export type A = { a?: string | undefined | null };\n");
  assertEquals(r.texto, "export type A = { a?: string | null};\n");
});

Deno.test("codemod undefined-opcional: quita el `undefined` que va primero", () => {
  const r = aplicar("export type A = { a?: undefined | string };\n");
  assertEquals(r.texto, "export type A = { a?: string};\n");
});

Deno.test("codemod undefined-opcional: no toca el `undefined` de un genérico", () => {
  const r = aplicar("export type A = { a?: Array<string | undefined> };\n");
  assertEquals(r.texto, "export type A = { a?: Array<string | undefined> };\n");
  assertEquals(r.cambios, 0);
});

Deno.test("codemod undefined-opcional: no toca los comentarios", () => {
  const texto = "// a?: string | undefined\nexport type A = { a?: string };\n";
  assertEquals(aplicar(texto).cambios, 0);
});
