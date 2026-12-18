/**
 * `tools/docs-frontmatter.ts` — normaliza TODAS las hojas de `docs/` al formato Obsidian:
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

/** La raíz del repo (el script vive en `tools/`). */
const ROOT = new URL("../", import.meta.url);

/** La carpeta de la documentación. */
const DOCS = new URL("docs/", ROOT);

/** Todas las hojas de `docs/` (rutas relativas a `docs/`), en orden. */
export function hojas(): string[] {
  const out: string[] = [];
  const folder = (rel: string): void => {
    for (const e of readdirSync(new URL(rel, DOCS), { withFileTypes: true })) {
      if (e.isDirectory()) folder(`${rel}${e.name}/`);
      else if (e.name.endsWith(".md")) out.push(`${rel}${e.name}`);
    }
  };
  folder("");
  return out.sort();
}

/** El frontmatter de una hoja, como mapa de clave → valor (las listas se guardan como texto). */
export function readFrontmatter(text: string): { meta: Map<string, string>; cuerpo: string } {
  const m = text.replace(/^\uFEFF/, "").match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { meta: new Map(), cuerpo: text };
  const meta = new Map<string, string>();
  for (const line of (m[1] ?? "").split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (kv?.[1] !== undefined) meta.set(kv[1], (kv[2] ?? "").trim());
  }
  return { meta, cuerpo: text.slice(m[0].length) };
}

/** El alias corto de una hoja: el nombre del fichero sin el prefijo numérico, en minúsculas. */
export function aliasOf(route: string): string[] {
  const base = route.split("/").pop() ?? route;
  const withoutNumber = base.replace(/^\d+-/, "").replace(/\.md$/, "");
  const alias = [withoutNumber, withoutNumber.toLowerCase()];
  return [...new Set(alias.filter(Boolean))];
}

/** El frontmatter normalizado (Obsidian): `title`, `tags`, `aliases` (+ `Estado`/`Autor` si estaban). */
export function frontmatterNormalized(meta: Map<string, string>, route: string): string {
  const title = meta.get("Titulo") ?? meta.get("title") ?? aliasOf(route)[0] ?? route;
  const tags = meta.get("tags") ?? "";
  // Los alias: lista sin corchetes (la que había puede venir con ellos).
  const alias = (meta.get("aliases") ?? aliasOf(route).join(", ")).replace(/^\[|\]$/g, "").trim();
  const l = ["---", `title: ${title}`];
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
export function wikilinks(body: string): string {
  return body.replace(/\[([^\]]*)\]\((?!https?:|mailto:)([^)\s]+\.md)(#[^)\s]*)?\)/g, (m: string, text: string, target: string, ancla = "") => {
    // Solo hojas de `docs/`: nada que salga de la carpeta (`../`, `agents/skills/`, etc.).
    if (target.startsWith("../") || target.includes("/agents/skills/") || target.startsWith("agents/skills/")) return m;
    const sheet = target.split("/").pop() ?? target;
    const base = sheet.replace(/\.md$/, "");
    // La etiqueta: el texto del enlace; si era una ruta, el nombre corto de la hoja.
    const clean = text.replace(/`/g, "").trim();
    const label = clean.endsWith(".md") ? base : (clean || base);
    return `[[${base}${ancla}|${label}]]`;
  });
}

/** Normaliza una hoja (devuelve el texto nuevo). */
export function normalize(route: string, text: string): string {
  const { meta, cuerpo: body } = readFrontmatter(text);
  return `${frontmatterNormalized(meta, route)}\n${wikilinks(body).trimStart()}`;
}

/** Normaliza todas las hojas de `docs/`. */
export function normalizeTodo(): string[] {
  const tocados: string[] = [];
  for (const route of hojas()) {
    const url = new URL(route, DOCS);
    const antes = readFileSync(url, "utf-8");
    const despues = normalize(route, antes);
    if (despues !== antes) {
      writeFileSync(url, despues, "utf-8");
      tocados.push(route);
    }
  }
  return tocados;
}

if (import.meta.main) {
  const tocados = normalizeTodo();
  console.log(`Frontmatter normalizado (${tocados.length} hojas de ${hojas().length}).`);
}
