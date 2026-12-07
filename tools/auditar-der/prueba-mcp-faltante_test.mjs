import { limpiar } from "./ayuda-prueba.mjs";
import { assertEquals } from "@std/assert";
import { detectar } from "./detector-mcp-faltante.mjs";

/**
 * Crea una carpeta de plugin en el temporal.
 *
 * @param {string} raiz
 * @param {Record<string, string>} ficheros
 */
async function pluginEn(raiz, ficheros) {
  const dir = `${raiz}/src/03-plugins/01-sistema/x`;
  await Deno.mkdir(dir, { recursive: true });
  for (const [nombre, texto] of Object.entries(ficheros)) {
    await Deno.writeTextFile(`${dir}/${nombre}`, texto);
  }
  return { nombre: "x", dir, rel: "src/03-plugins/01-sistema/x", ficheros: [] };
}

Deno.test("mcp-faltante: un plugin sin mcp.ts es un hallazgo", async () => {
  const raiz = await Deno.makeTempDir();
  const plugin = await pluginEn(raiz, { "index.ts": "export const xPlugin = { name: 'x' };\n" });
  const r = detectar({ raiz, plugins: [plugin] });
  assertEquals(r.hallazgos.length, 1);
  await limpiar(raiz);
});

Deno.test("mcp-faltante: un plugin con mcp.ts que exporta `mcp` no da hallazgos", async () => {
  const raiz = await Deno.makeTempDir();
  const plugin = await pluginEn(raiz, {
    "index.ts": "export const xPlugin = { name: 'x' };\n",
    "mcp.ts": "export const mcp = { entidades: true };\n",
  });
  const r = detectar({ raiz, plugins: [plugin] });
  assertEquals(r.hallazgos.length, 0);
  await limpiar(raiz);
});
