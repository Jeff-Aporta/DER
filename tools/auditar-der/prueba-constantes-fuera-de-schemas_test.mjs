import { limpiar } from "./ayuda-prueba.mjs";
import { assertEquals } from "@std/assert";
import { detectar } from "./detector-constantes-fuera-de-schemas.mjs";
import { listarFicheros } from "./lib.mjs";

Deno.test("constantes-fuera-de-schemas: una constante en index.ts es un hallazgo", async () => {
  const raiz = await Deno.makeTempDir();
  const dir = `${raiz}/src/03-plugins/01-sistema/x`;
  await Deno.mkdir(dir, { recursive: true });
  await Deno.writeTextFile(`${dir}/index.ts`, "export const CABECERA = 'x';\n");
  await Deno.writeTextFile(`${dir}/schemas.ts`, "export const MODOS = ['a'];\n");
  const plugin = { nombre: "x", dir, rel: "src/03-plugins/01-sistema/x", ficheros: listarFicheros(dir) };
  const r = detectar({ raiz, plugins: [plugin] });
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0].detalle, "CABECERA");
  await limpiar(raiz);
});

Deno.test("constantes-fuera-de-schemas: las constantes de schemas.ts no son hallazgo", async () => {
  const raiz = await Deno.makeTempDir();
  const dir = `${raiz}/src/03-plugins/01-sistema/x`;
  await Deno.mkdir(dir, { recursive: true });
  await Deno.writeTextFile(`${dir}/schemas.ts`, "export const MODOS = ['a'];\n");
  const plugin = { nombre: "x", dir, rel: "src/03-plugins/01-sistema/x", ficheros: listarFicheros(dir) };
  const r = detectar({ raiz, plugins: [plugin] });
  assertEquals(r.hallazgos.length, 0);
  await limpiar(raiz);
});

Deno.test("constantes-fuera-de-schemas: el PluginDef y el ServerPluginDef no son constantes de valor", async () => {
  const raiz = await Deno.makeTempDir();
  const dir = `${raiz}/src/03-plugins/01-sistema/x`;
  await Deno.mkdir(dir, { recursive: true });
  await Deno.writeTextFile(`${dir}/index.ts`, "export const xPlugin: PluginDef = { name: 'x' };\n");
  await Deno.writeTextFile(`${dir}/server.ts`, "export const xServer: ServerPluginDef = { name: 'x' };\n");
  const plugin = { nombre: "x", dir, rel: "src/03-plugins/01-sistema/x", ficheros: listarFicheros(dir) };
  const r = detectar({ raiz, plugins: [plugin] });
  assertEquals(r.hallazgos.length, 0);
  await limpiar(raiz);
});

Deno.test("constantes-fuera-de-schemas: una constante que es una FUNCIÓN no es una constante de valor", async () => {
  const raiz = await Deno.makeTempDir();
  const dir = `${raiz}/src/03-plugins/01-sistema/x`;
  await Deno.mkdir(dir, { recursive: true });
  await Deno.writeTextFile(`${dir}/fns.ts`, "export const totalDe = (xs: number[]): number => xs.length;\n");
  const plugin = { nombre: "x", dir, rel: "src/03-plugins/01-sistema/x", ficheros: listarFicheros(dir) };
  const r = detectar({ raiz, plugins: [plugin] });
  assertEquals(r.hallazgos.length, 0);
  await limpiar(raiz);
});
