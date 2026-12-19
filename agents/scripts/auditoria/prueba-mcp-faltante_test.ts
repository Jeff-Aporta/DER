import { limpiar } from "./ayuda-prueba.ts";
import { assertEquals } from "@std/assert";
import { detectar } from "./detector-mcp-faltante.ts";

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

Deno.test("mcp-faltante: un plugin sin MCP (ni en su index.ts ni en su server.ts) es un hallazgo", async () => {
  const raiz = await Deno.makeTempDir();
  const plugin = await pluginEn(raiz, { "index.ts": "export const xPlugin = { name: 'x' };\n" });
  const r = detectar({ raiz, plugins: [plugin] });
  assertEquals(r.hallazgos.length, 1);
  await limpiar(raiz);
});

Deno.test("mcp-faltante: un plugin con el MCP en su server.ts no da hallazgos", async () => {
  const raiz = await Deno.makeTempDir();
  const plugin = await pluginEn(raiz, {
    "index.ts": "export const xPlugin = { name: 'x' };\n",
    "server.ts": "export const xServer = { name: 'x', mcp: { entidades: true } };\n",
  });
  const r = detectar({ raiz, plugins: [plugin] });
  assertEquals(r.hallazgos.length, 0);
  await limpiar(raiz);
});

Deno.test("mcp-faltante: una carpeta que NO es plugin (sin PluginDef) no se mira", async () => {
  const raiz = await Deno.makeTempDir();
  const plugin = await pluginEn(raiz, { "index.ts": "export const VERSION = 1;\n" });
  const cargados = [{ ...plugin, def: null, error: "no se encontró la PluginDef exportada" }];
  const r = detectar({ raiz, plugins: [plugin], cargados });
  assertEquals(r.hallazgos.length, 0);
  await limpiar(raiz);
});
