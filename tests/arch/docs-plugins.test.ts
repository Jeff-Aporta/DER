/**
 * La documentación de DER vive CENTRALIZADA en `docs/` (el estándar) y se lee en UN visor (`docs/index.html`).
 *
 * Esto es lo que se comprueba (el QUÉ, no el CÓMO):
 *
 * - Cada plugin tiene su hoja en `docs/050-Plugins/<plugin>.md`, con la plantilla homogénea completa.
 * - En `src/` NO queda documentación: ni visores HTML ni hojas de plugin (solo código y un README que mapea).
 * - `docs/index.html` es el único visor: lista TODAS las hojas de `docs/` y las deja leer (wikilinks y embeds).
 * - Los diagramas entidad-relación están en `docs/999-Adjuntos/er/` (uno por plugin y el general) y las
 *   hojas los incrustan.
 *
 * La hoja se GENERA con `deno task docs:plugins` (el generador es `tools/docs-plugins.ts`) y los SVG con
 * `deno task er:diagramas` (el script es `tools/er-diagramas.ts`).
 */
import { assert, assertEquals } from "@std/assert";
import { PLUGINS, rutaPlugin, SECCIONES } from "@Jeff-Aporta/DER/tools/docs-plugins.ts";

const ROOT = new URL("../../", import.meta.url);

/** El markdown de la hoja de un plugin (cadena vacía si no existe). */
function hojaDe(carpeta: string): string {
  try {
    return Deno.readTextFileSync(new URL(`docs/050-Plugins/${carpeta}.md`, ROOT));
  } catch {
    return "";
  }
}

/** Todas las hojas de `docs/` (rutas relativas a `docs/`). */
async function hojasDelLibro(): Promise<string[]> {
  const out: string[] = [];
  const carpeta = async (dir: URL, prefix: string): Promise<void> => {
    for await (const e of Deno.readDir(dir)) {
      if (e.isDirectory) await carpeta(new URL(`${e.name}/`, dir), `${prefix}${e.name}/`);
      else if (e.name.endsWith(".md")) out.push(`${prefix}${e.name}`);
    }
  };
  await carpeta(new URL("docs/", ROOT), "");
  return out.sort();
}

Deno.test("docs: cada plugin tiene su hoja en docs/050-Plugins/ con TODAS las secciones", () => {
  const faltan: string[] = [];
  for (const { carpeta } of PLUGINS) {
    const hoja = hojaDe(carpeta);
    if (!hoja) {
      faltan.push(`${carpeta}: sin docs/050-Plugins/${carpeta}.md`);
      continue;
    }
    if (!/^---\ntitle: .+\n[\s\S]*?\n---\n/.test(hoja)) faltan.push(`${carpeta}: la hoja sin frontmatter con title`);
    for (const seccion of SECCIONES) {
      if (!hoja.includes(`## ${seccion}`)) faltan.push(`${carpeta}: falta la sección "${seccion}"`);
    }
    if (!hoja.includes(`src/03-plugins/${rutaPlugin(carpeta)}/`)) faltan.push(`${carpeta}: la hoja no nombra su carpeta`);
  }
  assertEquals(faltan, []);
});

Deno.test("docs: en src/ no queda documentación (ni HTML ni hojas de plugin)", async () => {
  const sobran: string[] = [];
  for await (const e of Deno.readDir(new URL("src/", ROOT))) {
    if (!e.isDirectory) continue;
    const dir = new URL(`${e.name}/`, new URL("src/", ROOT));
    for await (const f of Deno.readDir(dir)) {
      if (f.isFile && f.name.endsWith(".html")) sobran.push(`src/${e.name}/${f.name}`);
    }
  }
  assertEquals(sobran, [], "en src/ solo hay código: los visores viven en docs/index.html");
});

Deno.test("docs: docs/index.html es el ÚNICO visor y lista TODAS las hojas de docs/", async () => {
  const html = await Deno.readTextFileSync(new URL("docs/index.html", ROOT));
  const pin = /is-webcomponents@([0-9a-f]{40})\//.exec(html)?.[1] ?? "";
  assert(pin, "docs/index.html debe fijar el SHA del kit");
  // Arranque mínimo del kit (loader + plugins declarados + autoloader) y el visor es <docs-book> del plugin
  // iswc-docs-kit: la página no trae lógica de visor (índice, render, navegación viven en el componente).
  for (const marca of ["loader.min.mjs", "data-iswc-plugin", "cargarDeclarativos", "observar", "<docs-book", "iswc-docs-kit"]) {
    assert(html.includes(marca), `docs/index.html no trae ${marca}`);
  }
  const listadas = JSON.parse(/<script type="application\/json"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "[]") as string[];
  assertEquals([...listadas].sort(), [...await hojasDelLibro()].sort());
  assertEquals(listadas[0], "README.md");
});

Deno.test("docs: el visor entiende los wikilinks y los embeds (los traduce al leer)", async () => {
  const html = await Deno.readTextFileSync(new URL("docs/index.html", ROOT));
  // Los traduce <docs-book> (iswc-docs-kit, con sus pruebas); aquí: la página le dice dónde están los
  // adjuntos de los embeds `![[er:...]]`.
  assert(/<docs-book[^>]*adjuntos="er:/.test(html), "el visor debe saber dónde viven los adjuntos de los embeds");
  // La traducción ocurre al servir la hoja: no se reescriben los ficheros del repo.
  const hoja = await Deno.readTextFileSync(new URL("docs/050-Plugins/id-permisos.md", ROOT));
  assert(hoja.includes("[["), "las hojas de docs/ usan wikilinks");
});

Deno.test("docs: cada plugin con entidades tiene su diagrama ER en docs/999-Adjuntos/er/", () => {
  const faltan: string[] = [];
  for (const { carpeta } of PLUGINS) {
    const hoja = hojaDe(carpeta);
    // Solo los plugins con datos tienen ER (los que no guardan nada lo dicen en su hoja).
    if (!hoja.includes(`![[er/${carpeta}.svg]]`)) continue;
    try {
      Deno.statSync(new URL(`docs/999-Adjuntos/er/${carpeta}.svg`, ROOT));
    } catch {
      faltan.push(`${carpeta}: sin el SVG del ER (docs/999-Adjuntos/er/${carpeta}.svg)`);
    }
  }
  assertEquals(faltan, []);
});

Deno.test("docs: las hojas de docs/ tienen frontmatter Obsidian (title, tags, aliases)", async () => {
  const faltan: string[] = [];
  for (const ruta of await hojasDelLibro()) {
    const texto = await Deno.readTextFileSync(new URL(ruta, new URL("docs/", ROOT)));
    if (!/^---\ntitle: .+\n[\s\S]*?\n---\n/.test(texto)) faltan.push(`${ruta}: sin frontmatter con title`);
    if (!/^tags: .+$/m.test(texto)) faltan.push(`${ruta}: sin tags`);
    if (!/^aliases: .+$/m.test(texto)) faltan.push(`${ruta}: sin aliases`);
  }
  assertEquals(faltan, []);
});

Deno.test("docs: la hoja de cada plugin enseña el consumo por Deno con el SHA fijo", () => {
  const faltan: string[] = [];
  for (const { carpeta } of PLUGINS) {
    const hoja = hojaDe(carpeta);
    // El consumo es el del plugin JSON (`createClient`) o, en el WebSocket, el de su cliente (`crearClienteWebSocket`).
    if (!hoja.includes("createClient") && !hoja.includes("crearClienteWebSocket")) {
      faltan.push(`${carpeta}: sin el ejemplo de consumo`);
    }
    if (!/Jeff-Aporta\/DER@[0-9a-f]{40}\//.test(hoja)) faltan.push(`${carpeta}: el ejemplo de consumo no fija el SHA de DER`);
  }
  assertEquals(faltan, []);
});
