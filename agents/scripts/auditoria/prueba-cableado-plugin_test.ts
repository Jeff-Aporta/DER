import { limpiar } from "./ayuda-prueba.ts";
import { assertEquals } from "@std/assert";
import { detectar } from "./detector-cableado-plugin.ts";

/**
 * Crea una carpeta de plugin en el temporal.
 *
 * @param {string} raiz
 * @param {Record<string, string>} ficheros
 */
async function pluginEn(raiz: string, ficheros: Record<string, string>) {
  const dir = `${raiz}/src/03-plugins/01-sistema/x`;
  await Deno.mkdir(dir, { recursive: true });
  for (const [nombre, texto] of Object.entries(ficheros)) {
    await Deno.writeTextFile(`${dir}/${nombre}`, texto);
  }
  return { nombre: "x", dir, rel: "src/03-plugins/01-sistema/x", ficheros: [] };
}

Deno.test("cableado-plugin: una función en el server.ts es un hallazgo", async () => {
  const raiz = await Deno.makeTempDir();
  const plugin = await pluginEn(raiz, {
    "index.ts": "export const xPlugin = { name: 'x' };\n",
    "server.ts": "export function ayuda(): number {\n  return 1;\n}\n",
  });
  const r = detectar({ raiz, plugins: [plugin] });
  assertEquals(r.hallazgos.length, 1);
  await limpiar(raiz);
});

Deno.test("cableado-plugin: un const de valor en el index.ts es un hallazgo", async () => {
  const raiz = await Deno.makeTempDir();
  const plugin = await pluginEn(raiz, {
    "index.ts": "const LIMITE = 10;\nexport const xPlugin = { name: 'x' };\n",
  });
  const r = detectar({ raiz, plugins: [plugin] });
  assertEquals(r.hallazgos.length, 1);
  await limpiar(raiz);
});

Deno.test("cableado-plugin: el cableado puro no da hallazgos", async () => {
  const raiz = await Deno.makeTempDir();
  const plugin = await pluginEn(raiz, {
    "index.ts": "export * from './schemas.ts';\nexport const xPlugin: PluginDef = { name: 'x' };\n",
    "server.ts": "export const xServer: ServerPluginDef = Obj.insert(xPlugin, { mcp: MCP_X });\n",
  });
  const r = detectar({ raiz, plugins: [plugin] });
  assertEquals(r.hallazgos.length, 0);
  await limpiar(raiz);
});
