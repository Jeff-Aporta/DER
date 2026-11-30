/**
 * La plantilla de la documentación de cada plugin (sección C del plan).
 *
 * Cada plugin de `src/03-plugins/` tiene su carpeta `doc/` con DOS ficheros:
 *
 * - `doc/README.md`: la hoja homogénea (las MISMAS secciones en todos, con ejemplos y con el SHA).
 * - `doc/index.html`: el visor con el layout de `docs/index.html` (el vault de iswc, el mismo pin del kit).
 *
 * Y, si el plugin tiene entidades, la fuente JSON de su diagrama de tablas (la que renderiza el SVG).
 *
 * La hoja se GENERA con `deno task docs:plugins` (el generador es `tools/docs-plugins.ts`): si un plugin no
 * cumple la plantilla, esta prueba falla y dice qué falta.
 */
import { assert, assertEquals } from "@std/assert";
import { PLUGINS, SECCIONES } from "@Jeff-Aporta/DER/tools/docs-plugins.ts";

const ROOT = new URL("../../", import.meta.url);

/** El markdown de la hoja de un plugin (cadena vacía si no existe). */
function hojaDe(carpeta: string): string {
  try {
    return Deno.readTextFileSync(new URL(`src/03-plugins/${carpeta}/doc/README.md`, ROOT));
  } catch {
    return "";
  }
}

/** El visor de un plugin (cadena vacía si no existe). */
function visorDe(carpeta: string): string {
  try {
    return Deno.readTextFileSync(new URL(`src/03-plugins/${carpeta}/doc/index.html`, ROOT));
  } catch {
    return "";
  }
}

Deno.test("docs: cada plugin tiene su hoja homogénea (doc/README.md) con TODAS las secciones", () => {
  const faltan: string[] = [];
  for (const { carpeta } of PLUGINS) {
    const hoja = hojaDe(carpeta);
    if (!hoja) {
      faltan.push(`${carpeta}: sin doc/README.md`);
      continue;
    }
    if (!/^---\nTitulo: .+\n[\s\S]*?\n---\n/.test(hoja)) faltan.push(`${carpeta}: el README.md sin frontmatter con Titulo`);
    for (const seccion of SECCIONES) {
      if (!hoja.includes(`## ${seccion}`)) faltan.push(`${carpeta}: falta la sección "${seccion}"`);
    }
    if (!hoja.includes(`src/03-plugins/${carpeta}/`)) faltan.push(`${carpeta}: la hoja no nombra su carpeta`);
  }
  assertEquals(faltan, []);
});

Deno.test("docs: cada plugin tiene su visor (doc/index.html) con el layout de docs/index.html", () => {
  const docs = Deno.readTextFileSync(new URL("docs/index.html", ROOT));
  const pin = /is-webcomponents@([0-9a-f]{40})\//.exec(docs)?.[1] ?? "";
  assert(pin, "docs/index.html debe fijar el SHA del kit");
  const faltan: string[] = [];
  for (const { carpeta } of PLUGINS) {
    const visor = visorDe(carpeta);
    if (!visor) {
      faltan.push(`${carpeta}: sin doc/index.html`);
      continue;
    }
    for (const marca of ["iswc-md-docs-vault", "loader.min.mjs", "is-base.min.css", "palettes.min.css", "initApp"]) {
      if (!visor.includes(marca)) faltan.push(`${carpeta}: el visor no trae ${marca}`);
    }
    if (!visor.includes(`is-webcomponents@${pin}/`)) faltan.push(`${carpeta}: el visor no usa el mismo pin del kit`);
    const hojas = JSON.parse(/<script type="application\/json">([\s\S]*?)<\/script>/.exec(visor)?.[1] ?? "[]") as string[];
    if (!hojas.includes("README.md")) faltan.push(`${carpeta}: el vault no lista README.md`);
  }
  assertEquals(faltan, []);
});

Deno.test("docs: cada plugin con entidades tiene la fuente de su diagrama de tablas", () => {
  const faltan: string[] = [];
  for (const { carpeta } of PLUGINS) {
    const hoja = hojaDe(carpeta);
    const tieneEntidades = /\|\s*`[a-z_]+`\s*\|\s*`[a-z]+\.[a-z]+`\s*\|/.test(hoja);
    if (!tieneEntidades) continue;
    try {
      Deno.statSync(new URL(`docs/999-Adjuntos/010-Diagramas/fuentes/er-${carpeta}.json`, ROOT));
    } catch {
      faltan.push(`${carpeta}: sin la fuente del diagrama (er-${carpeta}.json)`);
    }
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
