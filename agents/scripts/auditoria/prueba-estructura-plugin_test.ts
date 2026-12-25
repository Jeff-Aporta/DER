import { limpiar } from "./ayuda-prueba.ts";
import { assertEquals } from "@std/assert";
import { detectar } from "./detector-estructura-plugin.ts";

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
  assertEquals(r.hallazgos[0]!.detalle, "protocolo.ts");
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
  await Deno.writeTextFile(`${dir}/fns/index.ts`, "export const Y = 1;\n");
  await Deno.writeTextFile(`${dir}/fns/logica.ts`, "export const Z = 1;\n");
  const plugin = { nombre: "x", dir, rel: "src/03-plugins/01-sistema/x", ficheros: [] };
  const r = detectar({ raiz, plugins: [plugin] });
  assertEquals(r.hallazgos.length, 0);
  await limpiar(raiz);
});

Deno.test("estructura-plugin: un 'fns.ts' suelto SIN carpeta es la estructura canónica", async () => {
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

Deno.test("estructura-plugin: la entrada de 'fns/' es su 'index.ts' (no es un hallazgo)", async () => {
  const raiz = await Deno.makeTempDir();
  const dir = `${raiz}/src/03-plugins/01-sistema/x`;
  await Deno.mkdir(`${dir}/fns`, { recursive: true });
  await Deno.writeTextFile(`${dir}/fns/index.ts`, "export const Y = 1;\n");
  const plugin = { nombre: "x", dir, rel: "src/03-plugins/01-sistema/x", ficheros: [] };
  const r = detectar({ raiz, plugins: [plugin] });
  assertEquals(r.hallazgos.length, 0);
  await limpiar(raiz);
});

Deno.test("estructura-plugin: un fichero suelto junto a la carpeta es un hallazgo (se consolida dentro)", async () => {
  const raiz = await Deno.makeTempDir();
  const dir = `${raiz}/src/03-plugins/01-sistema/x`;
  await Deno.mkdir(`${dir}/fns`, { recursive: true });
  await Deno.writeTextFile(`${dir}/fns/index.ts`, "export const Y = 1;\n");
  await Deno.writeTextFile(`${dir}/fns.ts`, "export const Z = 1;\n");
  const plugin = { nombre: "x", dir, rel: "src/03-plugins/01-sistema/x", ficheros: [] };
  const r = detectar({ raiz, plugins: [plugin] });
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0]!.fichero, "src/03-plugins/01-sistema/x/fns.ts");
  await limpiar(raiz);
});

Deno.test("estructura-plugin: una subcarpeta dentro de 'fns/' es un hallazgo", async () => {
  const raiz = await Deno.makeTempDir();
  const dir = `${raiz}/src/03-plugins/01-sistema/x`;
  await Deno.mkdir(`${dir}/fns/sub`, { recursive: true });
  const plugin = { nombre: "x", dir, rel: "src/03-plugins/01-sistema/x", ficheros: [] };
  const r = detectar({ raiz, plugins: [plugin] });
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0]!.detalle, "sub");
  await limpiar(raiz);
});

Deno.test("estructura-plugin: 'contrato/' vale con su 'index.ts'; sin él, o con otro nombre, es un hallazgo", async () => {
  const raiz = await Deno.makeTempDir();
  const dir = `${raiz}/src/03-plugins/01-sistema/x`;
  const plugin = { nombre: "x", dir, rel: "src/03-plugins/01-sistema/x", ficheros: [] };
  const found = () => detectar({ raiz, plugins: [plugin] }).hallazgos.map((h) => h.detalle);
  await Deno.mkdir(`${dir}/contrato`, { recursive: true });
  assertEquals(found(), ["contrato"]);
  await Deno.writeTextFile(`${dir}/contrato/index.ts`, "export const X = 1;\n");
  assertEquals(found(), []);
  await Deno.mkdir(`${dir}/tipos`);
  assertEquals(found(), ["tipos"]);
  await limpiar(raiz);
});
