import { limpiar } from "../test-helper.mjs";
import { assertEquals } from "@std/assert";
import { detectar } from "../detectors/detector-hardcoded-html.mjs";

Deno.test("html-quemado: marca el HTML dentro de un server.ts", async () => {
  const raiz = await Deno.makeTempDir();
  await Deno.mkdir(`${raiz}/src/x`, { recursive: true });
  await Deno.writeTextFile(`${raiz}/src/x/server.ts`, "const html = `<!DOCTYPE html><html></html>`;\n");
  const r = detectar({ raiz });
  assertEquals(r.hallazgos.length, 2);
  assertEquals(r.hallazgos[0].fichero, "src/x/server.ts");
  await limpiar(raiz);
});

Deno.test("html-quemado: un server.ts sin HTML no da hallazgos", async () => {
  const raiz = await Deno.makeTempDir();
  await Deno.mkdir(`${raiz}/src/x`, { recursive: true });
  await Deno.writeTextFile(`${raiz}/src/x/server.ts`, "export const server = 1;\n");
  const r = detectar({ raiz });
  assertEquals(r.hallazgos.length, 0);
  await limpiar(raiz);
});
