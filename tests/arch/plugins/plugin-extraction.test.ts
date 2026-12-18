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
 * Plugins de prueba: uno de SISTEMA (`sis-errors`) y uno de DATOS (`dat-files`).
 */
import { fileURLToPath } from "node:url";
import { assert, assertEquals } from "@std/assert";
import { join } from "node:path";
import { routePlugin } from "../../../tools/docs-plugins.ts";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url)).replace(/\\/g, "/").replace(/\/$/, "");
const PLUGINS = ["sis-errors", "dat-files"];

/** El núcleo de donde se resuelve el alias `@Jeff-Aporta/DER/` (el CDN con SHA, o el propio repo). */
function core(): { url: string; modo: string } {
  const sha = Deno.env.get("DER_SHA_EXTRACCION");
  if (sha && /^[0-9a-f]{40}$/.test(sha)) return { url: `https://cdn.jsdelivr.net/gh/Jeff-Aporta/DER@${sha}/`, modo: `CDN (SHA ${sha.slice(0, 7)})` };
  return { url: `file://${ROOT}/`, modo: "repo local" };
}

/** Copia una carpeta (sólo `.ts`) al directorio temporal. */
async function copiaFolder(origin: string, target: string): Promise<void> {
  await Deno.mkdir(target, { recursive: true });
  for await (const e of Deno.readDir(origin)) {
    const desde = join(origin, e.name);
    const hasta = join(target, e.name);
    if (e.isDirectory) {
      await copiaFolder(desde, hasta);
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
function aLaCopia(text: string, folder: string): string {
  // sólo el plugin extraído se resuelve por la COPIA (los demás, por el núcleo)
  const copia = text.replace(new RegExp(`@Jeff-Aporta/DER/src/03-plugins/${folder}/([^"']+)`, "g"), (_m, rest) => `../${rest}`);
  // las rutas relativas a la documentación del repo pasan a ser absolutas (en la copia no hay docs)
  return copia.replace(/new URL\((["`])\.\.\/\.\.\/\.\.\/docs\//g, (_m, q) => `new URL(${q}file://${ROOT}/docs/`);
}

Deno.test({
  name: "extraccion: un plugin se copia a un repo aparte y allí compila y sus pruebas pasan",
  fn: async () => {
    const { url, modo: mode } = core();
    // los dos plugins se extraen EN PARALELO (cada copia va a lo suyo)
    const trabajos = PLUGINS.map(async (plugin) => {
      const folder = routePlugin(plugin);
      const temporal = await Deno.makeTempDir({ prefix: `der-extraccion-${plugin}-` });
      try {
        const copia = join(temporal, "plugin");
        await copiaFolder(join(ROOT, "src", "03-plugins", folder), copia);

        // el import map del repo del plugin: el alias apunta al núcleo (el CDN con su SHA, o el repo local)
        const config = JSON.parse(await Deno.readTextFile(join(ROOT, "deno.json"))) as { imports: Record<string, string> };
        const imports: Record<string, string> = { ...config.imports };
        imports["@Jeff-Aporta/DER/"] = url;
        await Deno.writeTextFile(join(temporal, "deno.json"), JSON.stringify({ imports }, null, 2));

        // sus pruebas, en la copia (con el import del plugin por ruta RELATIVA: la copia, no el repo)
        const tests = join(copia, "__pruebas__");
        await Deno.mkdir(tests, { recursive: true });
        const folderTests = join(ROOT, "tests", "plugins", plugin);
        let hayTests = false;
        try {
          for await (const e of Deno.readDir(folderTests)) {
            if (!e.isFile || !e.name.endsWith(".test.ts")) continue;
            hayTests = true;
            const text = await Deno.readTextFile(join(folderTests, e.name));
            await Deno.writeTextFile(join(tests, e.name), aLaCopia(text, folder));
          }
        } catch {
          hayTests = false;
        }
        assert(hayTests, `${plugin}: sus pruebas están en tests/plugins/${plugin}/`);

        // 1) el tipo compila en la copia
        const check = await corre(Deno.execPath(), ["check", "--config", join(temporal, "deno.json"), join(copia, "index.ts")], temporal);
        assertEquals(check.code, 0, `${plugin}: la copia no compila (núcleo: ${mode})\n${check.salida}`);

        // 2) sus pruebas pasan en la copia
        const test = await corre(Deno.execPath(), ["test", "-A", "--config", join(temporal, "deno.json"), tests], temporal);
        assertEquals(test.code, 0, `${plugin}: las pruebas de la copia no pasan (núcleo: ${mode})\n${test.salida}`);
        console.log(`[extraccion] ${plugin}: copia compilada y pruebas verdes (núcleo: ${mode})`);
      } finally {
        await Deno.remove(temporal, { recursive: true });
      }
    });
    await Promise.all(trabajos);
  },
});
