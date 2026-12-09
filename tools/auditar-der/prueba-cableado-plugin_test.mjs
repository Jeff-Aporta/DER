import { assertEquals } from "@std/assert";
import { limpiar } from "./ayuda-prueba.mjs";
import { detectar } from "./detector-cableado-plugin.mjs";

/** Monta un plugin de mentira y lo devuelve con su contexto. */
async function plugin(raiz, nombre, ficheros, carpetas = []) {
  const dir = `${raiz}/src/03-plugins/04-datos/${nombre}`;
  await Deno.mkdir(dir, { recursive: true });
  for (const carpeta of carpetas) await Deno.mkdir(`${dir}/${carpeta}`, { recursive: true });
  for (const [fichero, texto] of Object.entries(ficheros)) {
    await Deno.mkdir(`${dir}/${fichero.split("/").slice(0, -1).join("/")}`, { recursive: true });
    await Deno.writeTextFile(`${dir}/${fichero}`, texto);
  }
  return { nombre, dir, rel: `src/03-plugins/04-datos/${nombre}`, ficheros: [] };
}

Deno.test("cableado-plugin: un mcp.ts en la carpeta del plugin es un hallazgo", async () => {
  const raiz = await Deno.makeTempDir();
  const p = await plugin(raiz, "x", { "index.ts": "export const xPlugin = { name: 'x' };\n" }, ["mcp.ts"]);
  const r = detectar({ raiz, plugins: [p], areas: [] });
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0].detalle, "mcp.ts");
  await limpiar(raiz);
});

Deno.test("cableado-plugin: tener lu y fns a la vez es un hallazgo", async () => {
  const raiz = await Deno.makeTempDir();
  const p = await plugin(raiz, "x", {
    "index.ts": "export const xPlugin = { name: 'x' };\n",
    "lu.ts": "export const y = 1;\n",
    "fns.ts": "export const z = 1;\n",
  });
  const r = detectar({ raiz, plugins: [p], areas: [] });
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0].detalle, "lu+fns");
  await limpiar(raiz);
});

Deno.test("cableado-plugin: una función o una const de módulo en server.ts es un hallazgo", async () => {
  const raiz = await Deno.makeTempDir();
  const p = await plugin(raiz, "x", {
    "index.ts": "export const xPlugin = { name: 'x' };\n",
    "server.ts": "function total() { return 1; }\nconst base = { a: 1 };\nexport const xServer = { mcp: null };\n",
  });
  const r = detectar({ raiz, plugins: [p], areas: [] });
  assertEquals(r.hallazgos.length, 2);
  await limpiar(raiz);
});

Deno.test("cableado-plugin: la lógica dentro de un handler es un hallazgo", async () => {
  const raiz = await Deno.makeTempDir();
  const p = await plugin(raiz, "x", {
    "index.ts": "export const xPlugin = { name: 'x' };\n",
    "server.ts": "export const xServer = {\n  handler() {\n    if (true) return 1;\n    return 2;\n  },\n};\n",
  });
  const r = detectar({ raiz, plugins: [p], areas: [] });
  assertEquals(r.hallazgos.length, 1);
  assertEquals(r.hallazgos[0].fichero, "src/03-plugins/04-datos/x/server.ts");
  await limpiar(raiz);
});

Deno.test("cableado-plugin: el cableado canónico no da hallazgos", async () => {
  const raiz = await Deno.makeTempDir();
  const p = await plugin(raiz, "x", {
    "index.ts": "import { f } from './fns/logica.ts';\nexport const xPlugin = { name: 'x', ops: { f } };\n",
    "server.ts": "import { f } from './fns/logica.ts';\nexport const xServer = { handler() { return f(); } };\n",
    "fns/logica.ts": "export function f() { return 1; }\n",
  });
  const r = detectar({ raiz, plugins: [p], areas: [] });
  assertEquals(r.hallazgos.length, 0);
  await limpiar(raiz);
});
