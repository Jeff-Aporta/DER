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
import { ambitoDe, resuelveEntity } from "../../src/02-controllers/fns/alias.ts";
import { join, relative } from "node:path";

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

/** Raíz del repo DER (dos niveles arriba de `tools/audit-der/`). */
export const RAIZ = fileURLToPath(new URL("../../", import.meta.url)).replace(/\\/g, "/").replace(/\/$/, "");

/** Lista recursivamente los ficheros con extensión admitida bajo `dir`. */
export function listarFicheros(dir, exts = EXTENSIONES) {
  const salida = [];
  let entradas = [];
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
    let st;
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
export function leer(ruta) {
  try {
    return readFileSync(ruta, "utf8");
  } catch {
    return "";
  }
}

/** Ruta relativa al repo con separadores "/" (para informes estables). */
export function relativa(raiz, ruta) { return relative(raiz, ruta).replace(/\\/g, "/"); }

/** Número de línea (1-based) de la posición `pos` dentro del texto. */
export function lineaDe(texto, pos) {
  let n = 1;
  for (let i = 0; i < pos && i < texto.length; i++) if (texto[i] === "\n") n++;
  return n;
}

/** ¿La línea es un comentario (o está dentro de un bloque de comentario)? */
export function esComentario(linea) {
  const t = linea.trim();
  return t.startsWith("//") || t.startsWith("*") || t.startsWith("/*") || t.startsWith("*/");
}

/**
 * Escanea el repo DER una vez y devuelve el contexto que comparten los detectores.
 *
 * @param {string} raiz raíz del repo
 * @param {string[]} [carpetas] carpetas a auditar (por defecto `src` y `tools`)
 */
export function escanearRepo(raiz, carpetas = ["src", "tools"]) {
  const ficheros = [];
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
export function descubrirPlugins(raiz) {
  const base = join(raiz, "src", "03-plugins");
  const salida = [];
  let grupos = [];
  try {
    grupos = readdirSync(base, { withFileTypes: true });
  } catch {
    return salida;
  }
  for (const g of grupos) {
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
        rel: relativa(raiz, dir),
        ficheros: listarFicheros(dir),
      });
    }
  }
  return salida;
}

/** ¿Existe el fichero? */
export function existsFile(ruta) {
  try {
    return statSync(ruta).isFile();
  } catch {
    return false;
  }
}

/** Los `export const` / `export function` / `export class` / `export type` / `export interface` de un texto. */
export function exportsDeclarados(texto) {
  const salida = [];
  const re =
    /^export\s+(?:declare\s+)?(?:async\s+)?(const|let|var|function|class|type|interface|enum)\s+([A-Za-z_$][\w$]*)/gm;
  let m;
  while ((m = re.exec(texto)) !== null) {
    salida.push({ clase: m[1], nombre: m[2], pos: m.index, linea: lineaDe(texto, m.index) });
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
export function esDeprecated(texto, pos) {
  const antes = texto.slice(0, pos).replace(/\s+$/, "");
  if (!antes.endsWith("*/")) return false;
  const inicio = antes.lastIndexOf("/*");
  if (inicio === -1) return false;
  return antes.slice(inicio).includes("@deprecated");
}

/** Los `export { ... } from "..."` (reexportaciones: NO cuentan como export propio). */
export function reexportaciones(texto) {
  const salida = [];
  const re = /^export\s*\{([^}]*)\}\s*from\s*["'][^"']+["']/gm;
  let m;
  while ((m = re.exec(texto)) !== null) {
    for (const parte of m[1].split(",")) {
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
export function miembrosUnion(texto, inicio, fin) {
  const miembros = [];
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
export function lineaDeTexto(texto, pos) {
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
export function propsOpcionales(texto) {
  const salida = [];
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
        prop: m[1],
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
export function finDeTipo(texto, inicio) {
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
        const prev = texto[i - 1];
        const sig = texto[i + 1] ?? "";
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
export async function cargarPlugins(ctx) {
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
export function entidadesDe(def) {
  if (!def || !def.entities) return [];
  const salida = [];
  for (const [clave, ent] of Object.entries(def.entities)) {
    const columnas = [];
    const cols = ent && ent.schema && ent.schema.columns ? ent.schema.columns : {};
    for (const [nombreCol, col] of Object.entries(cols)) {
      columnas.push({ nombre: nombreCol, col: col ?? {} });
    }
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
 * Las rutas de un plugin (su singular y su plural, y los de sus entidades) YA RESUELTAS: los tokens `@…`
 * son texto plano (los alias son herméticos: se resuelven con el ámbito del propio plugin).
 *
 * @param {any} def la `PluginDef` del plugin
 * @returns {{campo: string, valor: string, clave: string}[]}
 */
export function rutasDe(def) {
  if (!def) return [];
  const ambito = ambitoDe(def);
  const salida = [
    { campo: "singular", valor: ambito.singular, clave: "" },
    { campo: "plural", valor: ambito.plural, clave: "" },
  ];
  for (const [clave, ent] of Object.entries(def.entities ?? {})) {
    const r = resuelveEntity(ent, ambito);
    if (r.singular) salida.push({ campo: "singular", valor: r.singular, clave });
    if (r.plural) salida.push({ campo: "plural", valor: r.plural, clave });
  }
  return salida;
}

/** Línea (1-based) de la primera aparición del patrón en el fichero; 0 si no aparece. */
export function lineaDePatron(raiz, ficheroRel, patron) {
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
export function buscarEnPlugin(raiz, plugin, patron) {
  for (const nombre of ["index.ts", "schemas.ts"]) {
    const rel = `${plugin.rel}/${nombre}`;
    const texto = leer(join(raiz, rel));
    const i = texto.search(patron);
    if (i >= 0) return { fichero: rel, linea: lineaDe(texto, i) };
  }
  return { fichero: `${plugin.rel}/index.ts`, linea: 0 };
}

/** Convierte un hallazgo en una línea de texto. */
export function formatear(h) { return `${h.fichero}:${h.linea} · ${h.regla} · ${h.mensaje}`; }
