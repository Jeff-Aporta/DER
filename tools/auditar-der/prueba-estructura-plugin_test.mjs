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
  for (const nombre of ["index.ts", "schemas.ts", "server.ts", "client.ts"]) {
    await Deno.writeTextFile(`${dir}/${nombre}`, "export const X = 1;\n");
  }
  await Deno.mkdir(`${dir}/fns`);
  await Deno.writeTextFile(`${dir}/fns/logica.ts`, "export const Y = 1;\n");
  const plugin = { nombre: "x", dir, rel: "src/03-plugins/01-sistema/x", ficheros: [] };
  const r = detectar({ raiz, plugins: [plugin] });
  assertEquals(r.hallazgos.length, 0);
  await limpiar(raiz);
});

Deno.test("estructura-plugin: un solo 'fns.ts' (sin carpeta) no da hallazgos", async () => {
  const raiz = await Deno.makeTempDir();
  const dir = `${raiz}/src/03-plugins/01-sistema/x`;
  await Deno.mkdir(dir, { recursive: true });
  for (const nombre of ["index.ts", "schemas.ts", "server.ts", "client.ts", "fns.ts"]) {
    await Deno.writeTextFile(`${dir}/${nombre}`, "export const X = 1;\n");
  }
  const plugin = { nombre: "x", dir, rel: "src/03-plugins/01-sistema/x", ficheros: [] };
  const r = detectar({ raiz, plugins: [plugin] });
  assertEquals(r.hallazgos.length, 0);
  await limpiar(raiz);
});

Deno.test("estructura-plugin: 'fns.ts' y 'fns/' a la vez es un hallazgo (una sola forma del catálogo)", async () => {
  const raiz = await Deno.makeTempDir();
  const dir = `${raiz}/src/03-plugins/01-sistema/x`;
  await Deno.mkdir(dir, { recursive: true });
  for (const nombre of ["index.ts", "schemas.ts", "server.ts", "fns.ts"]) {
    await Deno.writeTextFile(`${dir}/${nombre}`, "export const X = 1;\n");
  }
  await Deno.mkdir(`${dir}/fns`);
  await Deno.writeTextFile(`${dir}/fns/logica.ts`, "export const Y = 1;\n");
  const plugin = { nombre: "x", dir, rel: "src/03-plugins/01-sistema/x", ficheros: [] };
  const r = detectar({ raiz, plugins: [plugin] });
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0].detalle, "fns.ts+fns/");
  assertEquals(r.hallazgos[0].fichero, "src/03-plugins/01-sistema/x/fns.ts");
  await limpiar(raiz);
});

Deno.test("estructura-plugin: el barrel de 'fns/' es un hallazgo (los imports van directos)", async () => {
  const raiz = await Deno.makeTempDir();
  const dir = `${raiz}/src/03-plugins/01-sistema/x`;
  await Deno.mkdir(`${dir}/fns`, { recursive: true });
  await Deno.writeTextFile(`${dir}/fns/index.ts`, "export const Y = 1;\n");
  const plugin = { nombre: "x", dir, rel: "src/03-plugins/01-sistema/x", ficheros: [] };
  const r = detectar({ raiz, plugins: [plugin] });
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0].fichero, "src/03-plugins/01-sistema/x/fns/index.ts");
  await limpiar(raiz);
});

Deno.test("estructura-plugin: una subcarpeta dentro de 'fns/' es un hallazgo", async () => {
  const raiz = await Deno.makeTempDir();
  const dir = `${raiz}/src/03-plugins/01-sistema/x`;
  await Deno.mkdir(`${dir}/fns/sub`, { recursive: true });
  const plugin = { nombre: "x", dir, rel: "src/03-plugins/01-sistema/x", ficheros: [] };
  const r = detectar({ raiz, plugins: [plugin] });
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0].detalle, "sub");
  await limpiar(raiz);
});
