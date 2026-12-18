/**
 * La documentación de DER vive CENTRALIZADA en `docs/` (el estándar) y se lee en UN visor (`docs/index.html`).
 *
 * Esto es lo que se comprueba (el QUÉ, no el CÓMO):
 *
 * - Cada plugin tiene su hoja en `docs/050-Plugins/<plugin>.md`, con la plantilla homogénea completa: las MISMAS
 *   secciones, en el MISMO orden (ninguna se omite: si no aplica, lo dice en una línea), con su ER por dominios, su
 *   diagrama de componentes y sus rutas enriquecidas con su secuencia (los diagramas los produce `diagram-rich.ts`).
 * - El texto humano de cada plugin (qué resuelve, cuándo usarlo…) vive en `tools/docs-plugins/human/<plugin>.md`.
 * - En `src/` NO queda documentación: ni visores HTML ni hojas de plugin (solo código y un README que mapea).
 * - `docs/index.html` es el único visor: lista TODAS las hojas de `docs/` y las deja leer (wikilinks y embeds).
 * - Los diagramas entidad-relación están en `docs/999-Adjuntos/er/` (uno por plugin y el general) y las
 *   hojas los incrustan.
 *
 * La hoja se GENERA con `deno task docs:plugins` (el generador es `tools/docs-plugins.ts`) y los SVG con
 * `deno task er:diagrams` (el script es `tools/er-diagrams.ts`).
 */
import { assert, assertEquals } from "@std/assert";
import { PLUGINS, routePlugin, SECCIONES } from "@Jeff-Aporta/DER/tools/docs-plugins.ts";
import { faltasHumano, humanoOf } from "@Jeff-Aporta/DER/tools/docs-plugins/human.ts";
import { SUBSECCIONES_ROUTES } from "@Jeff-Aporta/DER/tools/docs-plugins/sections.ts";

const ROOT = new URL("../../..", import.meta.url);

/** El markdown de la hoja de un plugin (cadena vacía si no existe). */
function sheetOf(folder: string): string {
  try {
    return Deno.readTextFileSync(new URL(`docs/050-Plugins/${folder}.md`, ROOT));
  } catch {
    return "";
  }
}

/** Todas las hojas de `docs/` (rutas relativas a `docs/`). */
async function hojasOfLibro(): Promise<string[]> {
  const out: string[] = [];
  const folder = async (dir: URL, prefix: string): Promise<void> => {
    for await (const e of Deno.readDir(dir)) {
      if (e.isDirectory) await folder(new URL(`${e.name}/`, dir), `${prefix}${e.name}/`);
      else if (e.name.endsWith(".md")) out.push(`${prefix}${e.name}`);
    }
  };
  await folder(new URL("docs/", ROOT), "");
  return out.sort();
}

/** Los encabezados de un nivel (`## ` = 2) de la hoja, sin contar los que están dentro de un bloque de código, en orden. */
function encabezados(sheet: string, nivel: number, dentroOf?: string): string[] {
  const out: string[] = [];
  let cerca = false;
  let seccion = "";
  for (const line of sheet.replace(/^---\n[\s\S]*?\n---\n/, "").split("\n")) {
    if (/^```/.test(line)) cerca = !cerca;
    if (cerca) continue;
    const h2 = /^## (.+)$/.exec(line);
    if (h2) seccion = h2[1]!.trim();
    const m = new RegExp(`^${"#".repeat(nivel)} (.+)$`).exec(line);
    if (m && (dentroOf === undefined || seccion === dentroOf)) out.push(m[1]!.trim());
  }
  return out;
}

/** El cuerpo (sin los bloques de código) de una sección `## ` de la hoja. */
function bodyOf(sheet: string, seccion: string): string {
  const ini = sheet.indexOf(`\n## ${seccion}\n`);
  if (ini < 0) return "";
  const end = sheet.indexOf("\n## ", ini + 5);
  return sheet.slice(ini, end < 0 ? undefined : end);
}

/** Los bloques de código con su encabezado (````iswc-er …`) y su JSON, en orden. */
function bloques(sheet: string, lenguaje: string): { cabecera: string; json: any; antes: string; despues: string }[] {
  const lines = sheet.split("\n");
  const out: { cabecera: string; json: any; antes: string; despues: string }[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i]!.startsWith("```" + lenguaje)) continue;
    let j = i + 1;
    while (j < lines.length && lines[j] !== "```") j++;
    out.push({ cabecera: lines[i]!, json: JSON.parse(lines.slice(i + 1, j).join("\n")), antes: lines.slice(0, i).filter((l) => l !== "").at(-1) ?? "", despues: lines.slice(j + 1).filter((l) => l !== "")[0] ?? "" });
  }
  return out;
}

Deno.test("docs: todas las hojas de plugin tienen EXACTAMENTE las secciones de la plantilla, en el mismo orden", () => {
  const mal: string[] = [];
  for (const { carpeta: folder } of PLUGINS) {
    const secciones = encabezados(sheetOf(folder), 2);
    if (secciones.join("|") !== SECCIONES.join("|")) mal.push(`${folder}: ${secciones.join(" · ")}`);
    const routes = encabezados(sheetOf(folder), 3, "Rutas");
    if (routes.join("|") !== SUBSECCIONES_ROUTES.join("|")) mal.push(`${folder}: la sección Rutas trae ${routes.join(" · ")}`);
  }
  assertEquals(mal, [], `las hojas deben salir de la plantilla (deno task docs:plugins):\n${mal.join("\n")}`);
});

Deno.test("docs: ninguna sección de la plantilla queda vacía (si no aplica, lo dice en una línea)", () => {
  const vacias: string[] = [];
  for (const { carpeta: folder } of PLUGINS) {
    const sheet = sheetOf(folder);
    for (const seccion of SECCIONES) {
      const body = bodyOf(sheet, seccion).split("\n").slice(2).join("\n").trim();
      if (body.length < 20) vacias.push(`${folder}: «${seccion}» sin contenido`);
    }
  }
  assertEquals(vacias, []);
});

Deno.test("docs: cada plugin trae su texto humano (qué resuelve y cuándo usarlo) en tools/docs-plugins/human/", () => {
  const faltan: string[] = [];
  for (const { carpeta: folder } of PLUGINS) for (const f of faltasHumano(humanoOf(folder))) faltan.push(`${folder}: ${f}`);
  assertEquals(faltan, []);
});

Deno.test("docs: cada hoja trae su ER por dominios (grupo raíz y dominio con parent), su diagrama de componentes y sus rutas enriquecidas con su secuencia", () => {
  const mal: string[] = [];
  for (const { carpeta: folder } of PLUGINS) {
    const sheet = sheetOf(folder);
    const conEntities = !bodyOf(sheet, "Entidades").includes("no tiene entidades");
    const ers = bloques(sheet, "iswc-er diagram-style=paradigm");
    if (conEntities) {
      if (ers.length !== 1) mal.push(`${folder}: debe traer un ER y trae ${ers.length}`);
      else {
        const er = ers[0]!.json.erDiagram;
        const root = er.groups.filter((g: { parent?: string; external?: boolean }) => !g.parent && !g.external);
        const domain = er.groups.filter((g: { parent?: string }) => root.some((r: { id: string }) => r.id === g.parent));
        if (root.length !== 1 || !domain.length) mal.push(`${folder}: el ER sin grupo raíz y dominio (parent)`);
        if (!er.entities.length || er.entities.some((e: { group?: string }) => !e.group)) mal.push(`${folder}: entidades del ER sin grupo`);
      }
    } else if (ers.length) mal.push(`${folder}: no guarda datos y trae un ER`);
    const tieneRoutes = !bodyOf(sheet, "Rutas ilustradas").includes("no tiene rutas HTTP");
    const comps = bloques(sheet, "iswc-component-diagram diagram-style=paradigm");
    const flujos = bloques(sheet, "iswc-flowchart diagram-style=paradigm");
    const secuencias = bloques(sheet, "iswc-sequence diagram-style=paradigm");
    if (tieneRoutes) {
      if (comps.length !== 1) mal.push(`${folder}: debe traer un diagrama de componentes y trae ${comps.length}`);
      if (!flujos.length) mal.push(`${folder}: sin ninguna ruta enriquecida`);
      if (flujos.length !== secuencias.length) mal.push(`${folder}: ${flujos.length} rutas enriquecidas y ${secuencias.length} secuencias`);
      for (const f of flujos) {
        if (f.antes !== "---") mal.push(`${folder}: la ruta enriquecida no abre con ---`);
        if (!f.cabecera.includes('tab="Enriquecido"')) mal.push(`${folder}: la ruta enriquecida sin su pestaña`);
      }
      for (const s of secuencias) {
        if (s.despues !== "---") mal.push(`${folder}: la secuencia no cierra con ---`);
        if (!s.cabecera.includes('tab="Secuencia"')) mal.push(`${folder}: la secuencia sin su pestaña`);
      }
    } else if (comps.length || flujos.length) mal.push(`${folder}: no tiene rutas y trae diagramas de rutas`);
  }
  assertEquals(mal, []);
});

Deno.test("docs: las rutas SSE se ilustran con su comentario por cada evento y las que no hay lo dicen", () => {
  for (const { carpeta: folder } of PLUGINS) {
    const sheet = sheetOf(folder);
    const sse = bodyOf(sheet, "Rutas").split("### Rutas SSE")[1] ?? "";
    assert(sse.includes("Este plugin no expone SSE.") || sse.includes("| Método |"), `${folder}: Rutas SSE sin tabla ni la línea de que no expone`);
  }
});

Deno.test("docs: cada plugin con CRUD ilustra sus rutas de listar y crear", () => {
  const faltan: string[] = [];
  for (const { carpeta: folder } of PLUGINS) {
    const sheet = sheetOf(folder);
    const publica = !bodyOf(sheet, "Rutas").includes("no publica CRUD de entidades");
    if (publica && !/^### list · /m.test(sheet)) faltan.push(`${folder}: sin la ruta list ilustrada`);
  }
  assertEquals(faltan, []);
});

Deno.test("docs: cada plugin tiene su hoja en docs/050-Plugins/ con TODAS las secciones", () => {
  const faltan: string[] = [];
  for (const { carpeta: folder } of PLUGINS) {
    const sheet = sheetOf(folder);
    if (!sheet) {
      faltan.push(`${folder}: sin docs/050-Plugins/${folder}.md`);
      continue;
    }
    if (!/^---\ntitle: .+\n[\s\S]*?\n---\n/.test(sheet)) faltan.push(`${folder}: la hoja sin frontmatter con title`);
    for (const seccion of SECCIONES) {
      if (!sheet.includes(`## ${seccion}`)) faltan.push(`${folder}: falta la sección "${seccion}"`);
    }
    const huerfana = encabezados(sheet, 2).filter((h) => !SECCIONES.includes(h));
    if (huerfana.length) faltan.push(`${folder}: secciones fuera de la plantilla: ${huerfana.join(", ")}`);
    if (!sheet.includes(`src/03-plugins/${routePlugin(folder)}/`)) faltan.push(`${folder}: la hoja no nombra su carpeta`);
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
  for (const brand of ["loader.min.mjs", "data-iswc-plugin", "cargarDeclarativos", "observar", "<docs-book", "iswc-docs-kit"]) {
    assert(html.includes(brand), `docs/index.html no trae ${brand}`);
  }
  const listadas = JSON.parse(/<script type="application\/json"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "[]") as string[];
  assertEquals([...listadas].sort(), [...await hojasOfLibro()].sort());
  assertEquals(listadas[0], "README.md");
});

Deno.test("docs: el visor entiende los wikilinks y los embeds (los traduce al leer)", async () => {
  const html = await Deno.readTextFileSync(new URL("docs/index.html", ROOT));
  // Los traduce <docs-book> (iswc-docs-kit, con sus pruebas); aquí: la página le dice dónde están los
  // adjuntos de los embeds `![[er:...]]`.
  assert(/<docs-book[^>]*adjuntos="er:/.test(html), "el visor debe saber dónde viven los adjuntos de los embeds");
  // La traducción ocurre al servir la hoja: no se reescriben los ficheros del repo.
  const sheet = await Deno.readTextFileSync(new URL("docs/050-Plugins/id-permissions.md", ROOT));
  assert(sheet.includes("[["), "las hojas de docs/ usan wikilinks");
});

Deno.test("docs: cada plugin con entidades tiene su diagrama ER en docs/999-Adjuntos/er/", () => {
  const faltan: string[] = [];
  for (const { carpeta: folder } of PLUGINS) {
    const sheet = sheetOf(folder);
    // Solo los plugins con datos tienen ER (los que no guardan nada lo dicen en su hoja).
    if (!sheet.includes(`![[er/${folder}.svg]]`)) continue;
    try {
      Deno.statSync(new URL(`docs/999-Adjuntos/er/${folder}.svg`, ROOT));
    } catch {
      faltan.push(`${folder}: sin el SVG del ER (docs/999-Adjuntos/er/${folder}.svg)`);
    }
  }
  assertEquals(faltan, []);
});

Deno.test("docs: las hojas de docs/ tienen frontmatter Obsidian (title, tags, aliases)", async () => {
  const faltan: string[] = [];
  for (const route of await hojasOfLibro()) {
    const text = await Deno.readTextFileSync(new URL(route, new URL("docs/", ROOT)));
    if (!/^---\ntitle: .+\n[\s\S]*?\n---\n/.test(text)) faltan.push(`${route}: sin frontmatter con title`);
    if (!/^tags: .+$/m.test(text)) faltan.push(`${route}: sin tags`);
    if (!/^aliases: .+$/m.test(text)) faltan.push(`${route}: sin aliases`);
  }
  assertEquals(faltan, []);
});

Deno.test("docs: la hoja de cada plugin enseña el consumo por Deno con el SHA fijo", () => {
  const faltan: string[] = [];
  for (const { carpeta: folder } of PLUGINS) {
    const sheet = sheetOf(folder);
    // El consumo es el del plugin JSON (`createClient`) o, en el WebSocket, el de su cliente (`createWebSocketClient`).
    if (!sheet.includes("createClient") && !sheet.includes("crearClienteWebSocket")) {
      faltan.push(`${folder}: sin el ejemplo de consumo`);
    }
    if (!/Jeff-Aporta\/DER@[0-9a-f]{40}\//.test(sheet)) faltan.push(`${folder}: el ejemplo de consumo no fija el SHA de DER`);
  }
  assertEquals(faltan, []);
});
