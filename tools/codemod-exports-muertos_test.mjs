import { assertEquals, assertStringIncludes } from "@std/assert";
import { aplicarCambios, limpiarReexport } from "./codemod-exports-muertos.mjs";

Deno.test("codemod exports-muertos: un export que solo se usa aquí pierde el 'export'", async () => {
  const raiz = await Deno.makeTempDir();
  const raizVPS = await Deno.makeTempDir();
  await Deno.mkdir(`${raiz}/src`);
  await Deno.writeTextFile(`${raiz}/src/a.ts`, "export const PROPIO = 1;\nconsole.log(PROPIO);\n");
  const r = aplicarCambios(raiz, true, raizVPS);
  assertEquals(r.hechos.length, 1);
  const texto = await Deno.readTextFile(`${raiz}/src/a.ts`);
  assertStringIncludes(texto, "const PROPIO = 1;");
  assertEquals(texto.includes("export const PROPIO"), false);
  await Deno.remove(raiz, { recursive: true });
  await Deno.remove(raizVPS, { recursive: true });
});

Deno.test("codemod exports-muertos: un export que no usa nadie se borra (con su comentario)", async () => {
  const raiz = await Deno.makeTempDir();
  const raizVPS = await Deno.makeTempDir();
  await Deno.mkdir(`${raiz}/src`);
  await Deno.writeTextFile(
    `${raiz}/src/a.ts`,
    "/** Un comentario. */\nexport const MUERTO = 1;\nexport const VIVO = 2;\nconsole.log(VIVO);\n",
  );
  const r = aplicarCambios(raiz, true, raizVPS);
  assertEquals(r.hechos.length, 2);
  const texto = await Deno.readTextFile(`${raiz}/src/a.ts`);
  assertEquals(texto.includes("MUERTO"), false);
  assertEquals(texto.includes("Un comentario."), false);
  assertStringIncludes(texto, "const VIVO = 2;");
  await Deno.remove(raiz, { recursive: true });
  await Deno.remove(raizVPS, { recursive: true });
});

Deno.test("codemod exports-muertos: el barrel pierde el reexport del símbolo muerto", () => {
  const texto = 'export { VIVO, MUERTO } from "./otro.ts";\n';
  const limpio = limpiarReexport(texto, "MUERTO");
  assertEquals(limpio, 'export { VIVO } from "./otro.ts";\n');
});

Deno.test("codemod exports-muertos: si el barrel se queda vacío, se borra la sentencia", () => {
  const texto = 'export { MUERTO } from "./otro.ts";\n';
  assertEquals(limpiarReexport(texto, "MUERTO"), "");
});
