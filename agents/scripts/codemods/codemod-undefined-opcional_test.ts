import { assertEquals } from "@std/assert";
import { aplicar } from "./codemod-undefined-opcional.ts";
import EJEMPLOS from "./ejemplos-undefined-opcional.json" with { type: "json" };

Deno.test("codemod undefined-opcional: quita el `| undefined` de la prop opcional", () => {
  const r = aplicar(EJEMPLOS.conUndefined);
  assertEquals(r.texto, "export type A = { a?: string; b?: number };\n");
  assertEquals(r.cambios, 1);
});

Deno.test("codemod undefined-opcional: quita el `undefined` que está en medio de la unión", () => {
  const r = aplicar(EJEMPLOS.unionMedio);
  assertEquals(r.texto, "export type A = { a?: string | null};\n");
});

Deno.test("codemod undefined-opcional: quita el `undefined` que va primero", () => {
  const r = aplicar(EJEMPLOS.unionPrimero);
  assertEquals(r.texto, "export type A = { a?: string};\n");
});

Deno.test("codemod undefined-opcional: no toca el `undefined` de un genérico", () => {
  const r = aplicar(EJEMPLOS.enGenerico);
  assertEquals(r.texto, "export type A = { a?: Array<string | undefined> };\n");
  assertEquals(r.cambios, 0);
});

Deno.test("codemod undefined-opcional: no toca los comentarios", () => {
  assertEquals(aplicar(EJEMPLOS.enComentario).cambios, 0);
});
