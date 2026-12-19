/**
 * `agents/scripts/docs/docs-frontmatter.ts` — normaliza TODAS las hojas de `docs/` al formato Obsidian:
 * frontmatter YAML con `title`, `tags` y `aliases`, y los enlaces internos como wikilinks (`[[hoja]]`).
 *
 * ```bash
 * deno task docs:frontmatter   # normaliza las hojas (idempotente)
 * ```
 *
 * Qué hace, hoja por hoja:
 *
 * 1. Reescribe el frontmatter: `Titulo:` → `title:` (la clave que leen Obsidian y el visor), conserva
 *    `Estado` y `Autor` si estaban, y añade `aliases` (el nombre del fichero sin el prefijo numérico y su
 *    versión en minúsculas) para que los wikilinks resuelvan por nombre corto.
 * 2. Convierte los enlaces a hojas hermanas (`[texto](060-Modelo-de-datos.md)`) en wikilinks
 *    (`[[060-Modelo-de-datos|texto]]`), que el visor sabe resolver.
 *
 * Los adjuntos (SVG) siguen como enlaces markdown normales: son ficheros, no hojas.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

/** La raíz del repo (el script vive en `agents/scripts/`). */
const RAIZ = new URL("../../../", import.meta.url);

/** La carpeta de la documentación. */
const DOCS = new URL("docs/", RAIZ);

/** Todas las hojas de `docs/` (rutas relativas a `docs/`), en orden. */
export function hojas(): string[] {
  const out: string[] = [];
  const carpeta = (rel: string): void => {
    for (const e of readdirSync(new URL(rel, DOCS), { withFileTypes: true })) {
      if (e.isDirectory()) carpeta(`${rel}${e.name}/`);
      else if (e.name.endsWith(".md")) out.push(`${rel}${e.name}`);
    }
  };
  carpeta("");
  return out.sort();
}

/** El frontmatter de una hoja, como mapa de clave → valor (las listas se guardan como texto). */
export function leerFrontmatter(texto: string): { meta: Map<string, string>; cuerpo: string } {
  const m = texto.replace(/^\uFEFF/, "").match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { meta: new Map(), cuerpo: texto };
  const meta = new Map<string, string>();
  for (const linea of (m[1] ?? "").split(/\r?\n/)) {
    const kv = linea.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (kv?.[1] !== undefined) meta.set(kv[1], (kv[2] ?? "").trim());
  }
  return { meta, cuerpo: texto.slice(m[0].length) };
}

/** El alias corto de una hoja: el nombre del fichero sin el prefijo numérico, en minúsculas. */
export function aliasDe(ruta: string): string[] {
  const base = ruta.split("/").pop() ?? ruta;
  const sinNumero = base.replace(/^\d+-/, "").replace(/\.md$/, "");
  const alias = [sinNumero, sinNumero.toLowerCase()];
  return [...new Set(alias.filter(Boolean))];
}

/** El frontmatter normalizado (Obsidian): `title`, `tags`, `aliases` (+ `Estado`/`Autor` si estaban). */
export function frontmatterNormalizado(meta: Map<string, string>, ruta: string): string {
  const titulo = meta.get("Titulo") ?? meta.get("title") ?? aliasDe(ruta)[0] ?? ruta;
  const tags = meta.get("tags") ?? "";
  // Los alias: lista sin corchetes (la que había puede venir con ellos).
  const alias = (meta.get("aliases") ?? aliasDe(ruta).join(", ")).replace(/^\[|\]$/g, "").trim();
  const l = ["---", `title: ${titulo}`];
  if (meta.has("Estado")) l.push(`Estado: ${meta.get("Estado")}`);
  if (meta.has("Autor")) l.push(`Autor: ${meta.get("Autor")}`);
  l.push(`tags: ${tags}`);
  l.push(`aliases: [${alias}]`);
  l.push("---");
  return `${l.join("\n")}\n`;
}

/**
 * Convierte los enlaces a hojas hermanas en wikilinks (los adjuntos SVG se quedan como enlaces).
 * Solo se convierten los que apuntan a otra hoja de `docs/`; lo que sale de `docs/` (skills, repos) queda igual.
 */
export function wikilinks(cuerpo: string): string {
  return cuerpo.replace(/\[([^\]]*)\]\((?!https?:|mailto:)([^)\s]+\.md)(#[^)\s]*)?\)/g, (m: string, texto: string, destino: string, ancla = "") => {
    // Solo hojas de `docs/`: nada que salga de la carpeta (`../`, `agents/skills/`, etc.).
    if (destino.startsWith("../") || destino.includes("/agents/skills/") || destino.startsWith("agents/skills/")) return m;
    const hoja = destino.split("/").pop() ?? destino;
    const base = hoja.replace(/\.md$/, "");
    // La etiqueta: el texto del enlace; si era una ruta, el nombre corto de la hoja.
    const limpio = texto.replace(/`/g, "").trim();
    const etiqueta = limpio.endsWith(".md") ? base : (limpio || base);
    return `[[${base}${ancla}|${etiqueta}]]`;
  });
}

/** Normaliza una hoja (devuelve el texto nuevo). */
export function normalizar(ruta: string, texto: string): string {
  const { meta, cuerpo } = leerFrontmatter(texto);
  return `${frontmatterNormalizado(meta, ruta)}\n${wikilinks(cuerpo).trimStart()}`;
}

/** Normaliza todas las hojas de `docs/`. */
export function normalizarTodo(): string[] {
  const tocados: string[] = [];
  for (const ruta of hojas()) {
    const url = new URL(ruta, DOCS);
    const antes = readFileSync(url, "utf-8");
    const despues = normalizar(ruta, antes);
    if (despues !== antes) {
      writeFileSync(url, despues, "utf-8");
      tocados.push(ruta);
    }
  }
  return tocados;
}

if (import.meta.main) {
  const tocados = normalizarTodo();
  console.log(`Frontmatter normalizado (${tocados.length} hojas de ${hojas().length}).`);
}
