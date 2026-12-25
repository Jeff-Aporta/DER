/**
 * La documentación de DER vive CENTRALIZADA en `docs/` (el estándar) y se lee en UN visor (`docs/index.html`).
 *
 * Esto es lo que se comprueba (el QUÉ, no el CÓMO):
 *
 * - Cada plugin tiene su hoja en `docs/050-Plugins/<plugin>.md`, con la plantilla homogénea completa: las MISMAS
 *   secciones, en el MISMO orden (ninguna se omite: si no aplica, lo dice en una línea), con su ER por dominios, su
 *   diagrama de componentes y sus rutas enriquecidas con su secuencia (los diagramas los produce `diagram-rich.ts`).
 * - El texto humano de cada plugin (qué resuelve, cuándo usarlo…) vive en `agents/scripts/docs/humano/<plugin>.md`.
 * - En `src/` NO queda documentación: ni visores HTML ni hojas de plugin (solo código y un README que mapea).
 * - `docs/index.html` es el único visor: lista TODAS las hojas de `docs/` y las deja leer (wikilinks y embeds).
 * - Los diagramas entidad-relación están en `docs/999-Adjuntos/er/` (uno por plugin y el general) y las
 *   hojas los incrustan.
 *
 * La hoja se GENERA con `deno task docs:plugins` (el generador es `agents/scripts/docs/docs-plugins.ts`) y los SVG con
 * `deno task er:diagramas` (el script es `agents/scripts/diagramas/er-diagramas.ts`).
 */
import { assert, assertEquals } from "@std/assert";
import { hojasDelLibro as hojasDelGenerador, listBlock, PLUGINS, rutaPlugin, SECCIONES } from "@Jeff-Aporta/DER/agents/scripts/docs/docs-plugins.ts";
import { faltasHumano, humanoDe } from "@Jeff-Aporta/DER/agents/scripts/docs/humano.ts";
import { SUBSECCIONES_RUTAS } from "@Jeff-Aporta/DER/agents/scripts/docs/secciones.ts";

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

/** Los encabezados de un nivel (`## ` = 2) de la hoja, sin contar los que están dentro de un bloque de código, en orden. */
function encabezados(hoja: string, nivel: number, dentroDe?: string): string[] {
  const out: string[] = [];
  let cerca = false;
  let seccion = "";
  for (const linea of hoja.replace(/^---\n[\s\S]*?\n---\n/, "").split("\n")) {
    if (/^```/.test(linea)) cerca = !cerca;
    if (cerca) continue;
    const h2 = /^## (.+)$/.exec(linea);
    if (h2) seccion = h2[1]!.trim();
    const m = new RegExp(`^${"#".repeat(nivel)} (.+)$`).exec(linea);
    if (m && (dentroDe === undefined || seccion === dentroDe)) out.push(m[1]!.trim());
  }
  return out;
}

/** El cuerpo (sin los bloques de código) de una sección `## ` de la hoja. */
function cuerpoDe(hoja: string, seccion: string): string {
  const ini = hoja.indexOf(`\n## ${seccion}\n`);
  if (ini < 0) return "";
  const fin = hoja.indexOf("\n## ", ini + 5);
  return hoja.slice(ini, fin < 0 ? undefined : fin);
}

/**
 * Los diagramas de una hoja con su encabezado (````iswc-er …`) y su JSON, en orden. Un diagrama es o un bloque vivo
 * (```iswc-er …) o una figura estática (```iswc-figura) cuyo JSON vive en `adjuntos/diagramas/`: de la figura se
 * reconstruye el encabezado equivalente (tipo, atributos y `tab`) para que las reglas valgan igual.
 */
function bloques(hoja: string, lenguaje: string, carpetaHoja = "docs/050-Plugins/"): { cabecera: string; json: any; antes: string; despues: string }[] {
  const lineas = hoja.split("\n");
  const out: { cabecera: string; json: any; antes: string; despues: string }[] = [];
  for (let i = 0; i < lineas.length; i++) {
    const viva = lineas[i]!.startsWith("```" + lenguaje);
    const figura = lineas[i]!.startsWith("```iswc-figura");
    if (!viva && !figura) continue;
    let j = i + 1;
    while (j < lineas.length && lineas[j] !== "```") j++;
    let cabecera = lineas[i]!;
    let json: unknown;
    if (figura) {
      const spec = JSON.parse(lineas.slice(i + 1, j).join("\n")) as { tipo: string; src: string; atributos?: string; tab?: string };
      cabecera = "```" + [spec.tipo, spec.atributos, spec.tab ? `tab="${spec.tab}"` : ""].filter(Boolean).join(" ");
      if (!cabecera.startsWith("```" + lenguaje)) continue;
      json = JSON.parse(Deno.readTextFileSync(new URL(carpetaHoja + spec.src, ROOT)));
    } else {
      json = JSON.parse(lineas.slice(i + 1, j).join("\n"));
    }
    out.push({ cabecera, json, antes: lineas.slice(0, i).filter((l) => l !== "").at(-1) ?? "", despues: lineas.slice(j + 1).filter((l) => l !== "")[0] ?? "" });
  }
  return out;
}

Deno.test("docs: todas las hojas de plugin tienen EXACTAMENTE las secciones de la plantilla, en el mismo orden", () => {
  const mal: string[] = [];
  for (const { carpeta } of PLUGINS) {
    const secciones = encabezados(hojaDe(carpeta), 2);
    if (secciones.join("|") !== SECCIONES.join("|")) mal.push(`${carpeta}: ${secciones.join(" · ")}`);
    const rutas = encabezados(hojaDe(carpeta), 3, "Rutas");
    if (rutas.join("|") !== SUBSECCIONES_RUTAS.join("|")) mal.push(`${carpeta}: la sección Rutas trae ${rutas.join(" · ")}`);
  }
  assertEquals(mal, [], `las hojas deben salir de la plantilla (deno task docs:plugins):\n${mal.join("\n")}`);
});

Deno.test("docs: ninguna sección de la plantilla queda vacía (si no aplica, lo dice en una línea)", () => {
  const vacias: string[] = [];
  for (const { carpeta } of PLUGINS) {
    const hoja = hojaDe(carpeta);
    for (const seccion of SECCIONES) {
      const cuerpo = cuerpoDe(hoja, seccion).split("\n").slice(2).join("\n").trim();
      if (cuerpo.length < 20) vacias.push(`${carpeta}: «${seccion}» sin contenido`);
    }
  }
  assertEquals(vacias, []);
});

Deno.test("docs: cada plugin trae su texto humano (qué resuelve y cuándo usarlo) en agents/scripts/docs/humano/", () => {
  const faltan: string[] = [];
  for (const { carpeta } of PLUGINS) for (const f of faltasHumano(humanoDe(carpeta))) faltan.push(`${carpeta}: ${f}`);
  assertEquals(faltan, []);
});

Deno.test("docs: cada hoja trae su ER por dominios (grupo raíz y dominio con parent), su diagrama de componentes y sus rutas enriquecidas con su secuencia", () => {
  const mal: string[] = [];
  for (const { carpeta } of PLUGINS) {
    const hoja = hojaDe(carpeta);
    const conEntidades = !cuerpoDe(hoja, "Entidades").includes("no tiene entidades");
    const ers = bloques(hoja, "iswc-er diagram-style=paradigm");
    if (conEntidades) {
      if (ers.length !== 1) mal.push(`${carpeta}: debe traer un ER y trae ${ers.length}`);
      else {
        const er = ers[0]!.json.erDiagram;
        const raiz = er.groups.filter((g: { parent?: string; external?: boolean }) => !g.parent && !g.external);
        const dominio = er.groups.filter((g: { parent?: string }) => raiz.some((r: { id: string }) => r.id === g.parent));
        if (raiz.length !== 1 || !dominio.length) mal.push(`${carpeta}: el ER sin grupo raíz y dominio (parent)`);
        if (!er.entities.length || er.entities.some((e: { group?: string }) => !e.group)) mal.push(`${carpeta}: entidades del ER sin grupo`);
      }
    } else if (ers.length) mal.push(`${carpeta}: no guarda datos y trae un ER`);
    const tieneRutas = !cuerpoDe(hoja, "Rutas ilustradas").includes("no tiene rutas HTTP");
    const comps = bloques(hoja, "iswc-component-diagram diagram-style=paradigm");
    const flujos = bloques(hoja, "iswc-flowchart diagram-style=paradigm");
    const secuencias = bloques(hoja, "iswc-sequence diagram-style=paradigm");
    if (tieneRutas) {
      if (comps.length !== 1) mal.push(`${carpeta}: debe traer un diagrama de componentes y trae ${comps.length}`);
      if (!flujos.length) mal.push(`${carpeta}: sin ninguna ruta enriquecida`);
      if (flujos.length !== secuencias.length) mal.push(`${carpeta}: ${flujos.length} rutas enriquecidas y ${secuencias.length} secuencias`);
      for (const f of flujos) {
        if (f.antes !== "---") mal.push(`${carpeta}: la ruta enriquecida no abre con ---`);
        if (!f.cabecera.includes('tab="Enriquecido"')) mal.push(`${carpeta}: la ruta enriquecida sin su pestaña`);
      }
      for (const s of secuencias) {
        if (s.despues !== "---") mal.push(`${carpeta}: la secuencia no cierra con ---`);
        if (!s.cabecera.includes('tab="Secuencia"')) mal.push(`${carpeta}: la secuencia sin su pestaña`);
      }
    } else if (comps.length || flujos.length) mal.push(`${carpeta}: no tiene rutas y trae diagramas de rutas`);
  }
  assertEquals(mal, []);
});

Deno.test("docs: las rutas SSE se ilustran con su comentario por cada evento y las que no hay lo dicen", () => {
  for (const { carpeta } of PLUGINS) {
    const hoja = hojaDe(carpeta);
    const sse = cuerpoDe(hoja, "Rutas").split("### Rutas SSE")[1] ?? "";
    assert(sse.includes("Este plugin no expone SSE.") || sse.includes("| Método |"), `${carpeta}: Rutas SSE sin tabla ni la línea de que no expone`);
  }
});

Deno.test("docs: cada plugin con CRUD ilustra sus rutas de listar y crear", () => {
  const faltan: string[] = [];
  for (const { carpeta } of PLUGINS) {
    const hoja = hojaDe(carpeta);
    const publica = !cuerpoDe(hoja, "Rutas").includes("no publica CRUD de entidades");
    if (publica && !/^### list · /m.test(hoja)) faltan.push(`${carpeta}: sin la ruta list ilustrada`);
  }
  assertEquals(faltan, []);
});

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
    const huerfana = encabezados(hoja, 2).filter((h) => !SECCIONES.includes(h));
    if (huerfana.length) faltan.push(`${carpeta}: secciones fuera de la plantilla: ${huerfana.join(", ")}`);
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
  for (const marca of ["loader.min.mjs", "data-iswc-plugin", "<docs-book", "iswc-docs-kit"]) {
    assert(html.includes(marca), `docs/index.html no trae ${marca}`);
  }
  // Arranque declarativo: sin JS propio (el núcleo del loader observa la página).
  assert(!/<script type="module">/.test(html), "docs/index.html no lleva JS propio: basta el loader y el bloque data-iswc-plugin");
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

Deno.test("docs: docs/index.html va sin comentarios (ni de HTML, ni de CSS, ni de JS)", async () => {
  const html = await Deno.readTextFileSync(new URL("docs/index.html", ROOT));
  const comentarios = html.match(/<!--|\/\*/g) ?? [];
  assertEquals(comentarios, [], "docs/index.html no lleva comentarios: lo que se explica, en el script");
});

Deno.test("docs: la lista de hojas va por carpetas (una línea por carpeta) y la escribe el script", async () => {
  const html = await Deno.readTextFileSync(new URL("docs/index.html", ROOT));
  const bloque = /<script type="application\/json" id="lista">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
  const lineas = bloque.split("\n").map((l) => l.trim()).filter((l) => l !== "" && l !== "[" && l !== "]");
  assert(lineas.length > 0 && lineas.length <= 7, `la lista debe ocupar de 1 a 7 líneas de entradas y ocupa ${lineas.length}`);
  // Cada línea es una carpeta: todas sus hojas están en esa línea y ninguna en otra.
  const grupos = lineas.map((linea) => {
    const hojas = JSON.parse(`[${linea.replace(/,\s*$/, "")}]`) as string[];
    const folders = new Set(hojas.map((h) => (h.includes("/") ? h.slice(0, h.indexOf("/")) : "")));
    assertEquals([...folders].length, 1, `una línea de la lista no puede mezclar carpetas: ${linea}`);
    return hojas;
  });
  assertEquals(grupos[0], ["README.md"], "la lista abre con la hoja principal (README.md)");
  // El bloque entero lo reproduce el script: el archivo no se edita a mano.
  const entero = /<script type="application\/json" id="lista">[\s\S]*?<\/script>/.exec(html)?.[0] ?? "";
  assertEquals(entero, listBlock(hojasDelGenerador()), "la lista del visor la escribe `deno task docs:plugins`");
  // La lista tiene que ser el PRIMER bloque JSON del body (el visor lo busca así).
  assertEquals(html.indexOf('<script type="application/json" id="lista">'), html.indexOf('<script type="application/json"'));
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

Deno.test("docs: ninguna hoja trae diagramas vivos y cada figura tiene su json, svg y png", async () => {
  const vivos: string[] = [];
  const faltan: string[] = [];
  for (const ruta of await hojasDelLibro()) {
    const texto = Deno.readTextFileSync(new URL(`docs/${ruta}`, ROOT));
    const dir = ruta.includes("/") ? ruta.slice(0, ruta.lastIndexOf("/") + 1) : "";
    for (const m of texto.matchAll(/^```(iswc-(?:flowchart|sequence|er|component-diagram|class)\b[^\n]*)$/gm)) vivos.push(`${ruta}: ${m[1]}`);
    for (const m of texto.matchAll(/^```iswc-figura\r?\n([^\r\n]*)\r?\n```$/gm)) {
      const spec = JSON.parse(m[1]!) as { src: string };
      for (const ext of [".json", ".svg", ".png"]) {
        const f = spec.src.replace(/\.json$/, ext);
        try {
          if (Deno.statSync(new URL(`docs/${dir}${f}`, ROOT)).size === 0) faltan.push(`${ruta}: ${f} vacío`);
        } catch {
          faltan.push(`${ruta}: falta ${f}`);
        }
      }
    }
  }
  assertEquals(vivos, [], "los diagramas vivos se convierten con `deno task docs:plugins` (prerender-diagramas)");
  assertEquals(faltan, []);
});
