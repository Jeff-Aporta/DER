import { limpiar } from "./ayuda-prueba.mjs";
import { assertEquals } from "@std/assert";
import { detectar } from "./detector-exports-muertos.mjs";

Deno.test("exports-muertos: un export que nadie usa es un hallazgo", async () => {
  const raiz = await Deno.makeTempDir();
  const transversales = await Deno.makeTempDir();
  await Deno.mkdir(`${raiz}/src`);
  await Deno.writeTextFile(`${raiz}/src/vacio.ts`, "export const MUERTO = 1;\n");
  const r = detectar({ raiz, transversales });
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0].detalle, "MUERTO");
  await limpiar(raiz);
  await limpiar(transversales);
});

Deno.test("exports-muertos: un export que se importa en otro fichero no es hallazgo", async () => {
  const raiz = await Deno.makeTempDir();
  const transversales = await Deno.makeTempDir();
  await Deno.mkdir(`${raiz}/src`);
  await Deno.writeTextFile(`${raiz}/src/vivo.ts`, "export const VIVO = 1;\n");
  await Deno.writeTextFile(`${raiz}/src/otro.ts`, 'import { VIVO } from "./vivo.ts";\nconsole.log(VIVO);\n');
  const r = detectar({ raiz, transversales });
  assertEquals(r.hallazgos.length, 0);
  await limpiar(raiz);
  await limpiar(transversales);
});
