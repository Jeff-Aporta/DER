/**
 * EXTRACCIÓN: cada plugin se puede copiar a un repo aparte sin tocar nada de fuera de su carpeta.
 *
 * La prueba copia la carpeta del plugin (y sus pruebas) a un directorio temporal, tal como quedaría en su repo
 * propio, y comprueba que allí:
 *
 * - **el tipo compila** (`deno check` de su entrada pública), y
 * - **sus pruebas pasan** (`deno test`).
 *
 * El NÚCLEO se resuelve por el alias `@Jeff-Aporta/DER/`: con la variable `DER_SHA_EXTRACCION` (un SHA de 40) el
 * núcleo se toma del CDN con ese SHA (como lo haría el repo del plugin, con su pin); sin ella, del propio repo (el
 * modo local, para que el gate no dependa de lo publicado).
 *
 * Plugins de prueba: uno de SISTEMA (`sis-errores`) y uno de DATOS (`dat-archivos`).
 */
import { fileURLToPath } from "node:url";
import { assert, assertEquals } from "@std/assert";
import { join } from "node:path";
import { rutaPlugin } from "../../agents/scripts/docs/docs-plugins.ts";

const RAIZ = fileURLToPath(new URL("../../", import.meta.url)).replace(/\\/g, "/").replace(/\/$/, "");
const PLUGINS = ["sis-errores", "dat-archivos"];

/** El núcleo de donde se resuelve el alias `@Jeff-Aporta/DER/` (el CDN con SHA, o el propio repo). */
function nucleo(): { url: string; modo: string } {
  const sha = Deno.env.get("DER_SHA_EXTRACCION");
  if (sha && /^[0-9a-f]{40}$/.test(sha)) return { url: `https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@${sha}/`, modo: `CDN (SHA ${sha.slice(0, 7)})` };
  return { url: `file://${RAIZ}/`, modo: "repo local" };
}

/** Copia una carpeta (sólo `.ts`) al directorio temporal. */
async function copiaCarpeta(origen: string, destino: string): Promise<void> {
  await Deno.mkdir(destino, { recursive: true });
  for await (const e of Deno.readDir(origen)) {
    const desde = join(origen, e.name);
    const hasta = join(destino, e.name);
    if (e.isDirectory) {
      await copiaCarpeta(desde, hasta);
      continue;
    }
    if (!e.name.endsWith(".ts")) continue;
    await Deno.copyFile(desde, hasta);
  }
}

/** El resultado de un comando (código y salida). */
async function corre(comando: string, args: string[], cwd: string): Promise<{ code: number; salida: string }> {
  const p = new Deno.Command(comando, { args, cwd, stdout: "piped", stderr: "piped" });
  const { code, stdout, stderr } = await p.output();
  const dec = new TextDecoder();
  return { code, salida: `${dec.decode(stdout)}\n${dec.decode(stderr)}` };
}

/** Reescribe en las pruebas copiadas el import del plugin (por la ruta relativa de la copia). */
function aLaCopia(texto: string, carpeta: string): string {
  // sólo el plugin extraído se resuelve por la COPIA (los demás, por el núcleo)
  const copia = texto.replace(new RegExp(`@Jeff-Aporta/DER/src/03-plugins/${carpeta}/([^"']+)`, "g"), (_m, resto) => `../${resto}`);
  // las rutas relativas a la documentación del repo pasan a ser absolutas (en la copia no hay docs)
  return copia.replace(/new URL\((["`])\.\.\/\.\.\/\.\.\/docs\//g, (_m, q) => `new URL(${q}file://${RAIZ}/docs/`);
}

Deno.test({
  name: "extraccion: un plugin se copia a un repo aparte y allí compila y sus pruebas pasan",
  fn: async () => {
    const { url, modo } = nucleo();
    // los dos plugins se extraen EN PARALELO (cada copia va a lo suyo)
    const trabajos = PLUGINS.map(async (plugin) => {
      const carpeta = rutaPlugin(plugin);
      const temporal = await Deno.makeTempDir({ prefix: `der-extraccion-${plugin}-` });
      try {
        const copia = join(temporal, "plugin");
        await copiaCarpeta(join(RAIZ, "src", "03-plugins", carpeta), copia);

        // el import map del repo del plugin: el alias apunta al núcleo (el CDN con su SHA, o el repo local)
        const config = JSON.parse(await Deno.readTextFile(join(RAIZ, "deno.json"))) as { imports: Record<string, string> };
        const imports: Record<string, string> = { ...config.imports };
        imports["@Jeff-Aporta/DER/"] = url;
        await Deno.writeTextFile(join(temporal, "deno.json"), JSON.stringify({ imports }, null, 2));

        // sus pruebas, en la copia (con el import del plugin por ruta RELATIVA: la copia, no el repo)
        const pruebas = join(copia, "__pruebas__");
        await Deno.mkdir(pruebas, { recursive: true });
        const carpetaPruebas = join(RAIZ, "tests", "plugins", plugin);
        let hayPruebas = false;
        try {
          for await (const e of Deno.readDir(carpetaPruebas)) {
            if (!e.isFile || !e.name.endsWith(".test.ts")) continue;
            hayPruebas = true;
            const texto = await Deno.readTextFile(join(carpetaPruebas, e.name));
            await Deno.writeTextFile(join(pruebas, e.name), aLaCopia(texto, carpeta));
          }
        } catch {
          hayPruebas = false;
        }
        assert(hayPruebas, `${plugin}: sus pruebas están en tests/plugins/${plugin}/`);

        // 1) el tipo compila en la copia
        const check = await corre(Deno.execPath(), ["check", "--config", join(temporal, "deno.json"), join(copia, "index.ts")], temporal);
        assertEquals(check.code, 0, `${plugin}: la copia no compila (núcleo: ${modo})\n${check.salida}`);

        // 2) sus pruebas pasan en la copia
        const test = await corre(Deno.execPath(), ["test", "-A", "--config", join(temporal, "deno.json"), pruebas], temporal);
        assertEquals(test.code, 0, `${plugin}: las pruebas de la copia no pasan (núcleo: ${modo})\n${test.salida}`);
        console.log(`[extraccion] ${plugin}: copia compilada y pruebas verdes (núcleo: ${modo})`);
      } finally {
        await Deno.remove(temporal, { recursive: true });
      }
    });
    await Promise.all(trabajos);
  },
});
