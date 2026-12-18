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
import { scopeOf, resolvesEntity } from "../../src/02-controllers/fns/alias.ts";
import { join, relative } from "node:path";

/** Extensiones que se auditan. */
export const EXTENSIONS = [".ts", ".tsx", ".mts", ".js", ".mjs", ".jsx"];

/** Carpetas que nunca se auditan (ruido: dependencias, builds, historiales). */
export const FOLDERS_IGNORADAS = new Set([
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

/** Raíz del repo DER (dos niveles arriba de `tools/audit-der/`). */
export const ROOT = fileURLToPath(new URL("../../", import.meta.url)).replace(/\\/g, "/").replace(/\/$/, "");

/** Lista recursivamente los ficheros con extensión admitida bajo `dir`. */
export function listFiles(dir, exts = EXTENSIONS) {
  const salida = [];
  let entradas = [];
  try {
    entradas = readdirSync(dir, { withFileTypes: true });
  } catch {
    return salida;
  }
  for (const e of entradas) {
    if (e.name.startsWith(".") && e.name !== ".deno.json") continue;
    const route = join(dir, e.name);
    if (e.isDirectory()) {
      if (FOLDERS_IGNORADAS.has(e.name)) continue;
      salida.push(...listFiles(route, exts));
      continue;
    }
    if (!exts.some((x) => e.name.endsWith(x))) continue;
    let st;
    try {
      st = statSync(route);
    } catch {
      continue;
    }
    if (st.size > 2_000_000) continue;
    salida.push(route);
  }
  return salida;
}

/** Lee un fichero y devuelve su texto (o "" si no se puede). */
export function read(route) {
  try {
    return readFileSync(route, "utf8");
  } catch {
    return "";
  }
}

/** Ruta relativa al repo con separadores "/" (para informes estables). */
export function relativa(root, route) { return relative(root, route).replace(/\\/g, "/"); }

/** Número de línea (1-based) de la posición `pos` dentro del texto. */
export function lineOf(text, pos) {
  let n = 1;
  for (let i = 0; i < pos && i < text.length; i++) if (text[i] === "\n") n++;
  return n;
}

/** ¿La línea es un comentario (o está dentro de un bloque de comentario)? */
export function esComentario(line) {
  const t = line.trim();
  return t.startsWith("//") || t.startsWith("*") || t.startsWith("/*") || t.startsWith("*/");
}

/**
 * Escanea el repo DER una vez y devuelve el contexto que comparten los detectores.
 *
 * @param {string} raiz raíz del repo
 * @param {string[]} [carpetas] carpetas a auditar (por defecto `src` y `tools`)
 */
export function escanearRepo(root, folders = ["src", "tools"]) {
  const files = [];
  for (const c of folders) {
    for (const f of listFiles(join(root, c))) files.push(f);
  }
  const plugins = descubrirPlugins(root);
  return { raiz: root, ficheros: files, plugins, textos: new Map(files.map((f) => [f, read(f)])) };
}

/**
 * Descubre las carpetas de plugin: `src/03-plugins/<grupo>/<plugin>/` con `index.ts`.
 *
 * @param {string} raiz raíz del repo
 * @returns {{grupo: string, nombre: string, dir: string, rel: string, ficheros: string[]}[]}
 */
export function descubrirPlugins(root) {
  const base = join(root, "src", "03-plugins");
  const salida = [];
  let groups = [];
  try {
    groups = readdirSync(base, { withFileTypes: true });
  } catch {
    return salida;
  }
  for (const g of groups) {
    if (!g.isDirectory()) continue;
    const gdir = join(base, g.name);
    let plugins = [];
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
        rel: relativa(root, dir),
        ficheros: listFiles(dir),
      });
    }
  }
  return salida;
}

/** ¿Existe el fichero? */
export function existsFile(route) {
  try {
    return statSync(route).isFile();
  } catch {
    return false;
  }
}

/** Los `export const` / `export function` / `export class` / `export type` / `export interface` de un texto. */
export function exportsDeclarados(text) {
  const salida = [];
  const re =
    /^export\s+(?:declare\s+)?(?:async\s+)?(const|let|var|function|class|type|interface|enum)\s+([A-Za-z_$][\w$]*)/gm;
  let m;
  while ((m = re.exec(text)) !== null) {
    salida.push({ clase: m[1], nombre: m[2], pos: m.index, linea: lineOf(text, m.index) });
  }
  return salida;
}

/**
 * ¿El export está marcado como `@deprecated`?
 *
 * Un alias `@deprecated` es un ALIAS DE COMPATIBILIDAD: existe para los consumidores que aún usan el
 * nombre viejo (migración de idioma, ola 1 del plan). No lo importa nadie del repo porque su
 * consumidor es de FUERA: por eso el detector de exports muertos NO lo cuenta como código muerto.
 *
 * @param {string} texto texto completo del fichero
 * @param {number} pos posición del `export`
 * @returns {boolean}
 */
export function esDeprecated(text, pos) {
  const antes = text.slice(0, pos).replace(/\s+$/, "");
  if (!antes.endsWith("*/")) return false;
  const inicio = antes.lastIndexOf("/*");
  if (inicio === -1) return false;
  return antes.slice(inicio).includes("@deprecated");
}

/** Los `export { ... } from "..."` (reexportaciones: NO cuentan como export propio). */
export function reexportaciones(text) {
  const salida = [];
  const re = /^export\s*\{([^}]*)\}\s*from\s*["'][^"']+["']/gm;
  let m;
  while ((m = re.exec(text)) !== null) {
    for (const part of m[1].split(",")) {
      const nom = part.trim().split(/\s+as\s+/).pop()?.trim();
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
export function miembrosUnion(text, inicio, end) {
  const miembros = [];
  let prof = 0;
  let ini = inicio;
  for (let i = inicio; i < end; i++) {
    const c = text[i];
    if (c === "(" || c === "[" || c === "{") {
      prof++;
    } else if (c === ")" || c === "]" || c === "}") {
      prof--;
    } else if (c === "|" && prof === 0) {
      miembros.push({ inicio: ini, fin: i, texto: text.slice(ini, i) });
      ini = i + 1;
    }
  }
  miembros.push({ inicio: ini, fin: end, texto: text.slice(ini, end) });
  return miembros;
}

/** El texto de la línea que contiene la posición `pos`. */
export function lineOfText(text, pos) {
  const ini = text.lastIndexOf("\n", pos - 1) + 1;
  let end = text.indexOf("\n", pos);
  if (end < 0) end = text.length;
  return text.slice(ini, end);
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
export function propsOpcionales(text) {
  const salida = [];
  const re = /([A-Za-z_$][\w$]*|'[^']*'|"[^"]*")\?\s*:\s*/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (esComentario(lineOfText(text, m.index).trim())) continue;
    const inicio = m.index + m[0].length;
    const end = endOfTipo(text, inicio);
    const tipo = text.slice(inicio, end);
    const miembros = miembrosUnion(text, inicio, end);
    const indexUndefined = miembros.findIndex((mi) => mi.texto.trim() === "undefined");
    if (indexUndefined >= 0) {
      salida.push({
        prop: m[1],
        tipo: tipo.replace(/\s+/g, " ").trim(),
        pos: m.index,
        linea: lineOf(text, m.index),
        inicio,
        fin: end,
        miembros,
        indiceUndefined: indexUndefined,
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
export function endOfTipo(text, inicio) {
  let i = inicio;
  let prof = 0;
  const tope = Math.min(text.length, inicio + 600);
  while (i < tope) {
    const c = text[i];
    if (c === "(" || c === "[" || c === "{") {
      prof++;
    } else if (c === ")" || c === "]" || c === "}") {
      if (prof === 0) return i;
      prof--;
    } else if (prof === 0) {
      if (c === ";" || c === ",") return i;
      if (c === "=" && text[i + 1] !== ">") return i;
      if (c === "\n") {
        const prev = text[i - 1];
        const sig = text[i + 1] ?? "";
        const sigue = "|,&=(<".includes(prev) || "|,&=".includes(sig);
        if (!sigue) return i;
      }
    }
    i++;
  }
  return i;
}

/**
 * Carga en memoria la `PluginDef` de cada plugin (import real del `index.ts`): da entidades, columnas y singular/plural
 * sin adivinar con regex. Si un plugin no se puede importar, se anota el error (no rompe la auditoría).
 *
 * @param {{plugins: {nombre: string, dir: string, rel: string}[]}} ctx
 */
export async function loadPlugins(ctx) {
  const salida = [];
  for (const p of ctx.plugins) {
    const url = new URL(`file://${p.dir}/index.ts`).href;
    try {
      const mod = await import(url);
      let def = null;
      for (const valor of Object.values(mod)) {
        if (valor && typeof valor === "object" && typeof valor.name === "string" && valor.entities) {
          def = valor;
          break;
        }
      }
      if (!def) {
        for (const valor of Object.values(mod)) {
          if (valor && typeof valor === "object" && typeof valor.name === "string") {
            def = valor;
            break;
          }
        }
      }
      salida.push({ ...p, def, error: def ? null : "no se encontró la PluginDef exportada" });
    } catch (e) {
      salida.push({ ...p, def: null, error: String(e && e.message ? e.message : e) });
    }
  }
  return salida;
}

/**
 * Las entidades de un plugin en forma plana: `{ clave, name, singular, plural, table, columnas: [...] }`.
 *
 * @param {any} def PluginDef
 */
export function entitiesOf(def) {
  if (!def || !def.entities) return [];
  const salida = [];
  for (const [key, ent] of Object.entries(def.entities)) {
    const columns = [];
    const cols = ent && ent.schema && ent.schema.columns ? ent.schema.columns : {};
    for (const [nameCol, col] of Object.entries(cols)) {
      columns.push({ nombre: nameCol, col: col ?? {} });
    }
    salida.push({
      clave: key,
      name: ent && ent.name ? ent.name : "",
      singular: ent && ent.singular ? ent.singular : "",
      plural: ent && ent.plural ? ent.plural : "",
      table: ent && ent.table ? ent.table : "",
      columnas: columns,
    });
  }
  return salida;
}

/**
 * Las rutas de un plugin (su singular y su plural, y los de sus entidades) YA RESUELTAS: los tokens `@…`
 * son texto plano (los alias son herméticos: se resuelven con el ámbito del propio plugin).
 *
 * @param {any} def la `PluginDef` del plugin
 * @returns {{campo: string, valor: string, clave: string}[]}
 */
export function routesOf(def) {
  if (!def) return [];
  const scope = scopeOf(def);
  const salida = [
    { campo: "singular", valor: scope.singular, clave: "" },
    { campo: "plural", valor: scope.plural, clave: "" },
  ];
  for (const [key, ent] of Object.entries(def.entities ?? {})) {
    const r = resolvesEntity(ent, scope);
    if (r.singular) salida.push({ campo: "singular", valor: r.singular, clave: key });
    if (r.plural) salida.push({ campo: "plural", valor: r.plural, clave: key });
  }
  return salida;
}

/** Línea (1-based) de la primera aparición del patrón en el fichero; 0 si no aparece. */
export function lineOfPattern(root, fileRel, pattern) {
  const text = read(join(root, fileRel));
  const i = text.search(pattern);
  if (i < 0) return 0;
  return lineOf(text, i);
}

/**
 * Busca un patrón en los ficheros del plugin (`index.ts` primero: ahí suele estar la entidad; si no, `schemas.ts`).
 *
 * @param {string} raiz raíz del repo
 * @param {{dir: string, rel: string}} plugin
 * @param {RegExp} patron
 * @returns {{fichero: string, linea: number}}
 */
export function searchEnPlugin(root, plugin, pattern) {
  for (const name of ["index.ts", "schemas.ts"]) {
    const rel = `${plugin.rel}/${name}`;
    const text = read(join(root, rel));
    const i = text.search(pattern);
    if (i >= 0) return { fichero: rel, linea: lineOf(text, i) };
  }
  return { fichero: `${plugin.rel}/index.ts`, linea: 0 };
}

/** Convierte un hallazgo en una línea de texto. */
export function formatear(h) { return `${h.fichero}:${h.linea} · ${h.regla} · ${h.mensaje}`; }
