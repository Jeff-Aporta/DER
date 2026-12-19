/**
 * Utilidades compartidas de los detectores de auditoría de DER.
 *
 * Los detectores NO bloquean: solo reportan (modo informe). Cada detector expone `detectar(ctx)` y devuelve
 * `{ hallazgos: [...] }`, donde un hallazgo es `{ regla, fichero, linea, mensaje }`.
 *
 * @module
 */
import { fileURLToPath } from "node:url";
import { readdirSync, readFileSync, statSync } from "node:fs";
import type { Dirent, Stats } from "node:fs";
import { ambitoDe, resuelveEntity } from "../../../src/02-controllers/fns/alias.ts";
import { join, relative } from "node:path";
import type { ColumnDef, PluginDef, PluginEntity } from "../../../src/00-common/schemas.ts";
import type { ColumnaPlana, Ctx, DefAuditado, EntidadPlana, ExportDeclarado, Hallazgo, MiembroUnion, Plugin, PluginCargado, PropOpcional, RutaResuelta } from "./schemas.ts";

/** Extensiones que se auditan. */
export const EXTENSIONES = [".ts", ".tsx", ".mts", ".js", ".mjs", ".jsx"];

/** Carpetas que nunca se auditan (ruido: dependencias, builds, historiales). */
export const CARPETAS_IGNORADAS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "coverage",
  ".deno",
  ".serena",
  "vendor",
  "_wt",
  "_respaldo",
  "WT",
]);

/** Raíz del repo DER (tres niveles arriba de `agents/scripts/auditoria/`). */
export const RAIZ = fileURLToPath(new URL("../../../", import.meta.url)).replace(/\\/g, "/").replace(/\/$/, "");

/** Lista recursivamente los ficheros con extensión admitida bajo `dir`. */
export function listarFicheros(dir: string, exts: string[] = EXTENSIONES): string[] {
  const salida: string[] = [];
  let entradas: Dirent[] = [];
  try {
    entradas = readdirSync(dir, { withFileTypes: true });
  } catch {
    return salida;
  }
  for (const e of entradas) {
    if (e.name.startsWith(".") && e.name !== ".deno.json") continue;
    const ruta = join(dir, e.name);
    if (e.isDirectory()) {
      if (CARPETAS_IGNORADAS.has(e.name)) continue;
      salida.push(...listarFicheros(ruta, exts));
      continue;
    }
    if (!exts.some((x) => e.name.endsWith(x))) continue;
    let st: Stats;
    try {
      st = statSync(ruta);
    } catch {
      continue;
    }
    if (st.size > 2_000_000) continue;
    salida.push(ruta);
  }
  return salida;
}

/** Lee un fichero y devuelve su texto (o "" si no se puede). */
export function leer(ruta: string): string {
  try {
    return readFileSync(ruta, "utf8");
  } catch {
    return "";
  }
}

/** Ruta relativa al repo con separadores "/" (para informes estables). */
export function relativa(raiz: string, ruta: string): string { return relative(raiz, ruta).replace(/\\/g, "/"); }

/** Número de línea (1-based) de la posición `pos` dentro del texto. */
export function lineaDe(texto: string, pos: number): number {
  let n = 1;
  for (let i = 0; i < pos && i < texto.length; i++) if (texto[i] === "\n") n++;
  return n;
}

/** ¿La línea es un comentario (o está dentro de un bloque de comentario)? */
export function esComentario(linea: string): boolean {
  const t = linea.trim();
  return t.startsWith("//") || t.startsWith("*") || t.startsWith("/*") || t.startsWith("*/");
}

/**
 * Escanea el repo DER una vez y devuelve el contexto que comparten los detectores.
 *
 * @param {string} raiz raíz del repo
 * @param {string[]} [carpetas] carpetas a auditar (por defecto `src` y `agents/scripts`)
 */
export function escanearRepo(raiz: string, carpetas: string[] = ["src", "agents/scripts"]): Ctx {
  const ficheros: string[] = [];
  for (const c of carpetas) {
    for (const f of listarFicheros(join(raiz, c))) ficheros.push(f);
  }
  const plugins = descubrirPlugins(raiz);
  return { raiz, ficheros, plugins, textos: new Map(ficheros.map((f) => [f, leer(f)])) };
}

/**
 * Descubre las carpetas de plugin: `src/03-plugins/<grupo>/<plugin>/` con `index.ts`.
 *
 * @param {string} raiz raíz del repo
 * @returns {{grupo: string, nombre: string, dir: string, rel: string, ficheros: string[]}[]}
 */
export function descubrirPlugins(raiz: string): Plugin[] {
  const base = join(raiz, "src", "03-plugins");
  const salida: Plugin[] = [];
  let grupos: Dirent[] = [];
  try {
    grupos = readdirSync(base, { withFileTypes: true });
  } catch {
    return salida;
  }
  for (const g of grupos) {
    if (!g.isDirectory()) continue;
    const gdir = join(base, g.name);
    let plugins: Dirent[] = [];
    try {
      plugins = readdirSync(gdir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const p of plugins) {
      if (!p.isDirectory()) continue;
      const dir = join(gdir, p.name);
      if (!existsFile(join(dir, "index.ts"))) continue;
      salida.push({
        grupo: g.name,
        nombre: p.name,
        dir,
        rel: relativa(raiz, dir),
        ficheros: listarFicheros(dir),
      });
    }
  }
  return salida;
}

/** ¿Existe el fichero? */
export function existsFile(ruta: string): boolean {
  try {
    return statSync(ruta).isFile();
  } catch {
    return false;
  }
}

/** Los `export const` / `export function` / `export class` / `export type` / `export interface` de un texto. */
export function exportsDeclarados(texto: string): ExportDeclarado[] {
  const salida: ExportDeclarado[] = [];
  const re =
    /^export\s+(?:declare\s+)?(?:async\s+)?(const|let|var|function|class|type|interface|enum)\s+([A-Za-z_$][\w$]*)/gm;
  let m;
  while ((m = re.exec(texto)) !== null) {
    salida.push({ clase: m[1] ?? "", nombre: m[2] ?? "", pos: m.index, linea: lineaDe(texto, m.index) });
  }
  return salida;
}

/** Los `export { ... } from "..."` (reexportaciones: NO cuentan como export propio). */
export function reexportaciones(texto: string): string[] {
  const salida: string[] = [];
  const re = /^export\s*\{([^}]*)\}\s*from\s*["'][^"']+["']/gm;
  let m;
  while ((m = re.exec(texto)) !== null) {
    for (const parte of m[1]!.split(",")) {
      const nom = parte.trim().split(/\s+as\s+/).pop()?.trim();
      if (nom) salida.push(nom);
    }
  }
  return salida;
}

/**
 * Los miembros de la UNION de un tipo: se parte por los `|` que están a nivel superior.
 *
 * Los `<>` de los genéricos no se cuentan como profundidad (los genéricos no llevan unions que nos afecten:
 * `Array<string | undefined>` es un tipo, no dos miembros).
 *
 * @param {string} texto texto completo
 * @param {number} inicio inicio del tipo
 * @param {number} fin fin del tipo
 * @returns {{inicio: number, fin: number, texto: string}[]}
 */
export function miembrosUnion(texto: string, inicio: number, fin: number): MiembroUnion[] {
  const miembros: MiembroUnion[] = [];
  let prof = 0;
  let ini = inicio;
  for (let i = inicio; i < fin; i++) {
    const c = texto[i];
    if (c === "(" || c === "[" || c === "{") {
      prof++;
    } else if (c === ")" || c === "]" || c === "}") {
      prof--;
    } else if (c === "|" && prof === 0) {
      miembros.push({ inicio: ini, fin: i, texto: texto.slice(ini, i) });
      ini = i + 1;
    }
  }
  miembros.push({ inicio: ini, fin, texto: texto.slice(ini, fin) });
  return miembros;
}

/** El texto de la línea que contiene la posición `pos`. */
export function lineaDeTexto(texto: string, pos: number): string {
  const ini = texto.lastIndexOf("\n", pos - 1) + 1;
  let fin = texto.indexOf("\n", pos);
  if (fin < 0) fin = texto.length;
  return texto.slice(ini, fin);
}

/**
 * Nombres de los miembros de un tipo objeto (para detectar `?: X | undefined`).
 *
 * Solo cuenta el `undefined` que es MIEMBRO de la union del tipo opcional: `x?: string | undefined` sí es un
 * hallazgo; `x?: Array<string | undefined>` no (el `undefined` es del elemento, no de la opcionalidad). Los
 * COMENTARIOS no cuentan (un `// x?: string | undefined` en un comentario explica la regla, no la incumple).
 *
 * @param {string} texto texto completo
 * @returns {{prop: string, tipo: string, pos: number, linea: number, inicio: number, fin: number,
 *   miembros: {inicio: number, fin: number, texto: string}[], indiceUndefined: number}[]}
 */
export function propsOpcionales(texto: string): PropOpcional[] {
  const salida: PropOpcional[] = [];
  const re = /([A-Za-z_$][\w$]*|'[^']*'|"[^"]*")\?\s*:\s*/g;
  let m;
  while ((m = re.exec(texto)) !== null) {
    if (esComentario(lineaDeTexto(texto, m.index).trim())) continue;
    const inicio = m.index + m[0].length;
    const fin = finDeTipo(texto, inicio);
    const tipo = texto.slice(inicio, fin);
    const miembros = miembrosUnion(texto, inicio, fin);
    const indiceUndefined = miembros.findIndex((mi) => mi.texto.trim() === "undefined");
    if (indiceUndefined >= 0) {
      salida.push({
        prop: m[1] ?? "",
        tipo: tipo.replace(/\s+/g, " ").trim(),
        pos: m.index,
        linea: lineaDe(texto, m.index),
        inicio,
        fin,
        miembros,
        indiceUndefined,
      });
    }
  }
  return salida;
}

/**
 * Fin de un tipo: hasta `;`, `}` o un salto de línea que NO continue el tipo (|, &, ,, =).
 *
 * Las llaves, los corchetes y los paréntesis se cuentan como profundidad: el tipo de un `{ ... }` o de una
 * tupla no termina en su `;` interior.
 *
 * @param {string} texto texto completo
 * @param {number} inicio posición tras el `?:`
 */
export function finDeTipo(texto: string, inicio: number): number {
  let i = inicio;
  let prof = 0;
  const tope = Math.min(texto.length, inicio + 600);
  while (i < tope) {
    const c = texto[i];
    if (c === "(" || c === "[" || c === "{") {
      prof++;
    } else if (c === ")" || c === "]" || c === "}") {
      if (prof === 0) return i;
      prof--;
    } else if (prof === 0) {
      if (c === ";" || c === ",") return i;
      if (c === "=" && texto[i + 1] !== ">") return i;
      if (c === "\n") {
        const prev = texto[i - 1] ?? "";
        const sig = texto[i + 1] ?? "";
        const sigue = "|,&=(<".includes(prev) || "|,&=".includes(sig);
        if (!sigue) return i;
      }
    }
    i++;
  }
  return i;
}

/** ¿El valor exportado por un módulo tiene un `name` de texto (la `PluginDef` de un plugin)? */
function esDefConNombre(valor: unknown): valor is PluginDef {
  if (!valor || typeof valor !== "object") return false;
  return typeof (valor as { name?: unknown }).name === "string";
}

/** ¿El valor exportado por un módulo es la `PluginDef` de un plugin (con sus entidades)? */
function esPluginDef(valor: unknown): valor is PluginDef {
  if (!esDefConNombre(valor)) return false;
  return Boolean(valor.entities);
}

/**
 * Carga en memoria la `PluginDef` de cada plugin (import real del `index.ts`): da entidades, columnas y singular/plural
 * sin adivinar con regex. Si un plugin no se puede importar, se anota el error (no rompe la auditoría).
 *
 * @param {{plugins: {nombre: string, dir: string, rel: string}[]}} ctx
 */
export async function cargarPlugins(ctx: { plugins: Plugin[] }): Promise<PluginCargado[]> {
  const salida: PluginCargado[] = [];
  for (const p of ctx.plugins) {
    const url = new URL(`file://${p.dir}/index.ts`).href;
    try {
      const mod: Record<string, unknown> = await import(url);
      let def: PluginDef | null = null;
      for (const valor of Object.values(mod)) {
        if (esPluginDef(valor)) {
          def = valor;
          break;
        }
      }
      if (!def) {
        for (const valor of Object.values(mod)) {
          if (esDefConNombre(valor)) {
            def = valor;
            break;
          }
        }
      }
      salida.push({ ...p, def, error: def ? null : "no se encontró la PluginDef exportada" });
    } catch (e) {
      const err = e as { message?: unknown } | null | undefined;
      salida.push({ ...p, def: null, error: String(err && err.message ? err.message : e) });
    }
  }
  return salida;
}

/**
 * Las entidades de un plugin en forma plana: `{ clave, name, singular, plural, table, columnas: [...] }`.
 *
 * @param {any} def PluginDef
 */
export function entidadesDe(def: DefAuditado | null): EntidadPlana[] {
  if (!def || !def.entities) return [];
  const salida: EntidadPlana[] = [];
  for (const [clave, ent] of Object.entries(def.entities)) {
    const columnas: ColumnaPlana[] = [];
    const cols: Record<string, Partial<ColumnDef>> = ent && ent.schema && ent.schema.columns ? ent.schema.columns : {};
    for (const [nombreCol, col] of Object.entries(cols)) columnas.push({ nombre: nombreCol, col: col ?? {} });
    salida.push({
      clave,
      name: ent && ent.name ? ent.name : "",
      singular: ent && ent.singular ? ent.singular : "",
      plural: ent && ent.plural ? ent.plural : "",
      table: ent && ent.table ? ent.table : "",
      columnas,
    });
  }
  return salida;
}

/**
 * Las rutas de un plugin (su singular y su plural, y los de sus entidades) YA RESUELTOS: los tokens `@…`
 * son texto plano (los alias son herméticos: se resuelven con el ámbito del propio plugin).
 *
 * @param {any} def la `PluginDef` del plugin
 * @returns {{campo: string, valor: string, clave: string}[]}
 */
export function rutasDe(def: DefAuditado | null): RutaResuelta[] {
  if (!def) return [];
  const ambito = ambitoDe(def as PluginDef);
  const salida: RutaResuelta[] = [
    { campo: "singular", valor: ambito.singular, clave: "" },
    { campo: "plural", valor: ambito.plural, clave: "" },
  ];
  for (const [clave, ent] of Object.entries(def.entities ?? {})) {
    const r = resuelveEntity(ent as PluginEntity, ambito);
    if (r.singular) salida.push({ campo: "singular", valor: r.singular, clave });
    if (r.plural) salida.push({ campo: "plural", valor: r.plural, clave });
  }
  return salida;
}

/** Línea (1-based) de la primera aparición del patrón en el fichero; 0 si no aparece. */
export function lineaDePatron(raiz: string, ficheroRel: string, patron: string | RegExp): number {
  const texto = leer(join(raiz, ficheroRel));
  const i = texto.search(patron);
  if (i < 0) return 0;
  return lineaDe(texto, i);
}

/**
 * Busca un patrón en los ficheros del plugin (`index.ts` primero: ahí suele estar la entidad; si no, `schemas.ts`).
 *
 * @param {string} raiz raíz del repo
 * @param {{dir: string, rel: string}} plugin
 * @param {RegExp} patron
 * @returns {{fichero: string, linea: number}}
 */
export function buscarEnPlugin(raiz: string, plugin: { rel: string }, patron: RegExp): { fichero: string; linea: number } {
  for (const nombre of ["index.ts", "schemas.ts"]) {
    const rel = `${plugin.rel}/${nombre}`;
    const texto = leer(join(raiz, rel));
    const i = texto.search(patron);
    if (i >= 0) return { fichero: rel, linea: lineaDe(texto, i) };
  }
  return { fichero: `${plugin.rel}/index.ts`, linea: 0 };
}

/** Convierte un hallazgo en una línea de texto. */
export function formatear(h: Hallazgo): string { return `${h.fichero}:${h.linea} · ${h.regla} · ${h.mensaje}`; }
