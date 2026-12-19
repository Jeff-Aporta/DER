/**
 * DIAGRAMAS: cada diagrama de DER sale en SVG **y** en PNG, y la hoja lo enlaza.
 *
 * Esto es lo que se comprueba (el QUÉ, no el CÓMO):
 *
 * - Cada fuente de `docs/999-Adjuntos/er/fuentes/` tiene su SVG y su PNG en `docs/999-Adjuntos/er/`.
 * - Cada fuente es del plugin de diagramas del kit (`iswd-*`), con el estilo `paradigm` y su `erDiagram`.
 * - La hoja de cada plugin con entidades enlaza el SVG y el PNG del diagrama.
 * - La herramienta (`agents/scripts/diagramas/diagramas.ts`) arma la fuente, la copia con el mapa de importación y la escribe.
 */
import { assertEquals } from "@std/assert";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { escribirFuentes, fuenteDe, importMapLocal, TAG_ER, SCRIPT_ER, ESTILO } from "@Jeff-Aporta/DER/agents/scripts/diagramas/diagramas.ts";

const RAIZ = new URL("../../", import.meta.url);
const CARPETA_ER = "docs/999-Adjuntos/er";

/** Los slugs de las fuentes de los diagramas (los JSON que se pintan). */
function slugsDeFuentes(): string[] {
  const carpeta = new URL(`${CARPETA_ER}/fuentes/`, RAIZ);
  if (!existsSync(carpeta)) return [];
  return readdirSync(carpeta).filter((f) => f.endsWith(".json") && !f.includes(".cache.")).map((f) => f.replace(/\.json$/, "")).sort();
}

Deno.test("diagramas: cada fuente tiene su SVG y su PNG", () => {
  const faltan: string[] = [];
  for (const slug of slugsDeFuentes()) {
    if (!existsSync(new URL(`${CARPETA_ER}/${slug}.svg`, RAIZ))) faltan.push(`${slug}.svg`);
    if (!existsSync(new URL(`${CARPETA_ER}/${slug}.png`, RAIZ))) faltan.push(`${slug}.png`);
  }
  assertEquals(faltan, [], `faltan diagramas pintados: ${faltan.join(", ")}`);
});

Deno.test("diagramas: las fuentes son del plugin de diagramas del kit, con el payload del ER", () => {
  const malos: string[] = [];
  for (const slug of slugsDeFuentes()) {
    const fuente = JSON.parse(readFileSync(new URL(`${CARPETA_ER}/fuentes/${slug}.json`, RAIZ), "utf8")) as { tag: string; script: string; attrs: Record<string, string>; payload: { erDiagram?: unknown } };
    if (!fuente.tag.startsWith("iswd-")) malos.push(`${slug}: tag ${fuente.tag}`);
    if (!fuente.script.startsWith("js/components/iswd/vistas/")) malos.push(`${slug}: script ${fuente.script}`);
    if (fuente.attrs["diagram-style"] !== "paradigm") malos.push(`${slug}: estilo ${fuente.attrs["diagram-style"]}`);
    if (!fuente.payload?.erDiagram) malos.push(`${slug}: sin erDiagram`);
  }
  assertEquals(malos, [], `fuentes que no son diagramas del kit: ${malos.join(", ")}`);
});

Deno.test("diagramas: la hoja de cada plugin con entidades enlaza el SVG y el PNG", () => {
  const sinEnlace: string[] = [];
  for (const slug of slugsDeFuentes()) {
    if (slug === "der") continue;
    const hoja = new URL(`docs/050-Plugins/${slug}.md`, RAIZ);
    if (!existsSync(hoja)) continue;
    const texto = readFileSync(hoja, "utf8");
    if (!texto.includes(`er/${slug}.svg`)) sinEnlace.push(`${slug}.md: sin el SVG`);
    if (!texto.includes(`er/${slug}.png`)) sinEnlace.push(`${slug}.md: sin el PNG`);
  }
  assertEquals(sinEnlace, [], `hojas sin el enlace al diagrama: ${sinEnlace.join(", ")}`);
});

Deno.test("diagramas: la herramienta arma la fuente y la copia con el mapa de importación", () => {
  const fuente = fuenteDe("prueba", { erDiagram: { entities: [], relations: [] } });
  assertEquals(fuente.tag, TAG_ER);
  assertEquals(fuente.script, SCRIPT_ER);
  assertEquals(fuente.attrs["diagram-style"], ESTILO);
  assertEquals(fuente.slug, "prueba");
  const mapa = importMapLocal("abc123");
  assertEquals(Object.keys(mapa).length, 1);
  assertEquals(Object.values(mapa)[0], "/dist/cdn/");
  const clave = Object.keys(mapa)[0] ?? "";
  assertEquals(clave.endsWith("/dist/cdn/"), true);
});

Deno.test("diagramas: las fuentes se escriben una por JSON, con el nombre del slug", () => {
  const carpeta = join(Deno.makeTempDirSync(), "fuentes");
  const escritos = escribirFuentes(carpeta, [fuenteDe("uno", { erDiagram: {} }), fuenteDe("dos", { classDiagram: {} })]);
  assertEquals(escritos.length, 2);
  assertEquals(existsSync(join(carpeta, "uno.json")), true);
  assertEquals(existsSync(join(carpeta, "dos.json")), true);
  const leido = JSON.parse(readFileSync(join(carpeta, "uno.json"), "utf8")) as { slug: string };
  assertEquals(leido.slug, "uno");
});
