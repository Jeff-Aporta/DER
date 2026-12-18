/**
 * DIAGRAMAS: cada diagrama de DER sale en SVG **y** en PNG, y la hoja lo enlaza.
 *
 * Esto es lo que se comprueba (el QUÉ, no el CÓMO):
 *
 * - Cada fuente de `docs/999-Adjuntos/er/fuentes/` tiene su SVG y su PNG en `docs/999-Adjuntos/er/`.
 * - Cada fuente es del plugin de diagramas del kit (`iswd-*`), con el estilo `paradigm` y su `erDiagram`.
 * - La hoja de cada plugin con entidades enlaza el SVG y el PNG del diagrama.
 * - La herramienta (`tools/diagramas.ts`) arma la fuente, la copia con el mapa de importación y la escribe.
 */
import { assertEquals } from "@std/assert";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { writeSources, sourceOf, importMapLocal, TAG_ER, SCRIPT_ER, ESTILO } from "@Jeff-Aporta/DER/tools/diagramas.ts";

const ROOT = new URL("../../..", import.meta.url);
const FOLDER_ER = "docs/999-Adjuntos/er";

/** Los slugs de las fuentes de los diagramas (los JSON que se pintan). */
function slugsOfSources(): string[] {
  const folder = new URL(`${FOLDER_ER}/fuentes/`, ROOT);
  if (!existsSync(folder)) return [];
  return readdirSync(folder).filter((f) => f.endsWith(".json") && !f.includes(".cache.")).map((f) => f.replace(/\.json$/, "")).sort();
}

Deno.test("diagramas: cada fuente tiene su SVG y su PNG", () => {
  const faltan: string[] = [];
  for (const slug of slugsOfSources()) {
    if (!existsSync(new URL(`${FOLDER_ER}/${slug}.svg`, ROOT))) faltan.push(`${slug}.svg`);
    if (!existsSync(new URL(`${FOLDER_ER}/${slug}.png`, ROOT))) faltan.push(`${slug}.png`);
  }
  assertEquals(faltan, [], `faltan diagramas pintados: ${faltan.join(", ")}`);
});

Deno.test("diagramas: las fuentes son del plugin de diagramas del kit, con el payload del ER", () => {
  const malos: string[] = [];
  for (const slug of slugsOfSources()) {
    const source = JSON.parse(readFileSync(new URL(`${FOLDER_ER}/fuentes/${slug}.json`, ROOT), "utf8")) as { tag: string; script: string; attrs: Record<string, string>; payload: { erDiagram?: unknown } };
    if (!source.tag.startsWith("iswd-")) malos.push(`${slug}: tag ${source.tag}`);
    if (!source.script.startsWith("js/components/iswd/vistas/")) malos.push(`${slug}: script ${source.script}`);
    if (source.attrs["diagram-style"] !== "paradigm") malos.push(`${slug}: estilo ${source.attrs["diagram-style"]}`);
    if (!source.payload?.erDiagram) malos.push(`${slug}: sin erDiagram`);
  }
  assertEquals(malos, [], `fuentes que no son diagramas del kit: ${malos.join(", ")}`);
});

Deno.test("diagramas: la hoja de cada plugin con entidades enlaza el SVG y el PNG", () => {
  const withoutEnlace: string[] = [];
  for (const slug of slugsOfSources()) {
    if (slug === "der") continue;
    const sheet = new URL(`docs/050-Plugins/${slug}.md`, ROOT);
    if (!existsSync(sheet)) continue;
    const text = readFileSync(sheet, "utf8");
    if (!text.includes(`er/${slug}.svg`)) withoutEnlace.push(`${slug}.md: sin el SVG`);
    if (!text.includes(`er/${slug}.png`)) withoutEnlace.push(`${slug}.md: sin el PNG`);
  }
  assertEquals(withoutEnlace, [], `hojas sin el enlace al diagrama: ${withoutEnlace.join(", ")}`);
});

Deno.test("diagramas: la herramienta arma la fuente y la copia con el mapa de importación", () => {
  const source = sourceOf("prueba", { erDiagram: { entities: [], relations: [] } });
  assertEquals(source.tag, TAG_ER);
  assertEquals(source.script, SCRIPT_ER);
  assertEquals(source.attrs["diagram-style"], ESTILO);
  assertEquals(source.slug, "prueba");
  const map = importMapLocal("abc123");
  assertEquals(Object.keys(map).length, 1);
  assertEquals(Object.values(map)[0], "/dist/cdn/");
  const key = Object.keys(map)[0] ?? "";
  assertEquals(key.endsWith("/dist/cdn/"), true);
});

Deno.test("diagramas: las fuentes se escriben una por JSON, con el nombre del slug", () => {
  const folder = join(Deno.makeTempDirSync(), "fuentes");
  const escritos = writeSources(folder, [sourceOf("uno", { erDiagram: {} }), sourceOf("dos", { classDiagram: {} })]);
  assertEquals(escritos.length, 2);
  assertEquals(existsSync(join(folder, "uno.json")), true);
  assertEquals(existsSync(join(folder, "dos.json")), true);
  const leido = JSON.parse(readFileSync(join(folder, "uno.json"), "utf8")) as { slug: string };
  assertEquals(leido.slug, "uno");
});
