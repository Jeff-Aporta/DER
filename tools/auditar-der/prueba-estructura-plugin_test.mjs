import { limpiar } from "./ayuda-prueba.mjs";
import { assertEquals } from "@std/assert";
import { detectar } from "./detector-estructura-plugin.mjs";

Deno.test("estructura-plugin: un fichero que no es de la estructura es un hallazgo", async () => {
  const raiz = await Deno.makeTempDir();
  const dir = `${raiz}/src/03-plugins/01-sistema/x`;
  await Deno.mkdir(dir, { recursive: true });
  await Deno.writeTextFile(`${dir}/index.ts`, "export const xPlugin = { name: 'x' };\n");
  await Deno.writeTextFile(`${dir}/schemas.ts`, "export type X = 1;\n");
  await Deno.writeTextFile(`${dir}/server.ts`, "export const xServer = 1;\n");
  await Deno.writeTextFile(`${dir}/protocolo.ts`, "export const P = 1;\n");
  const plugin = { nombre: "x", dir, rel: "src/03-plugins/01-sistema/x", ficheros: [] };
  const r = detectar({ raiz, plugins: [plugin] });
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0].detalle, "protocolo.ts");
  await limpiar(raiz);
});

Deno.test("estructura-plugin: la estructura canónica no da hallazgos", async () => {
  const raiz = await Deno.makeTempDir();
  const dir = `${raiz}/src/03-plugins/01-sistema/x`;
  await Deno.mkdir(dir, { recursive: true });
  for (const nombre of ["index.ts", "schemas.ts", "server.ts", "client.ts", "lu.ts"]) {
    await Deno.writeTextFile(`${dir}/${nombre}`, "export const X = 1;\n");
  }
  await Deno.mkdir(`${dir}/lu`);
  await Deno.writeTextFile(`${dir}/lu/index.ts`, "export const Y = 1;\n");
  const plugin = { nombre: "x", dir, rel: "src/03-plugins/01-sistema/x", ficheros: [] };
  const r = detectar({ raiz, plugins: [plugin] });
  assertEquals(r.hallazgos.length, 0);
  await limpiar(raiz);
});
